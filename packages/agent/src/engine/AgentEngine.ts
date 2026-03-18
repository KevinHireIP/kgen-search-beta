/**
 * AgentEngine — Orchestrator for the AI Agent Search stream (Stream 3).
 *
 * Implements `ISearchEngine<T>` so it is a drop-in replacement for any engine.
 *
 * Core responsibilities:
 *   1. Classify query intent via an optional `QueryClassifier`.
 *   2. Route to the correct sub-engine combination via switch-case.
 *   3. Merge results (deduplication, RRF hybrid scoring) where applicable.
 *   4. Always return `metadata.stream = 3` and a measured `metadata.took`.
 *
 * Design principles honoured:
 *   P1 — All AI components (vectorStore, rewriter, decomposer, classifier) are OPTIONAL.
 *        Absent components degrade gracefully to keyword search — zero cost.
 *   P3 — Dependencies are typed as `ISearchEngine<T>` (core interface), NOT as
 *        KeywordEngine / ScanEngine concrete classes. No cross-package imports.
 *   P4 — `ISearchEngine<T>` contract preserved exactly; no overload tricks.
 *
 * @module @kevinsearch/agent
 */

import type {
  FilterClause,
  Hit,
  IResult,
  ISchemaMap,
  ISearchEngine,
  Pagination,
  ResultMetadata,
  SearchOptions,
  SearchRequest,
} from '@kevinsearch/core'
import type { IntentType } from '../interfaces/types.js'
import type { QueryClassifier } from '../understanding/QueryClassifier.js'
import type { LLMRewriter } from '../understanding/LLMRewriter.js'
import type { TaskDecomposer } from '../understanding/TaskDecomposer.js'
import type { EmbeddingGenerator } from '../vector/EmbeddingGenerator.js'
import type { VectorStore } from '../vector/VectorStore.js'
import type { HybridScorer } from '../vector/HybridScorer.js'

// ─────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────

const DEFAULT_SIZE = 20

// ─────────────────────────────────────────────────────────────
// Options
// ─────────────────────────────────────────────────────────────

/**
 * Dependency-injection bag for `AgentEngine`.
 *
 * All optional fields degrade gracefully:
 *   - No `classifier`        → intent defaults to `'keyword'`
 *   - No `rewriter`          → keyword search runs on the raw query directly
 *   - No vector triple       → `'semantic'` falls back to keyword
 *   - No `decomposer`        → `'aggregate'` falls back to keyword
 *
 * @typeParam T - Document type stored in the search engine.
 *
 * @example
 * ```typescript
 * const engine = new AgentEngine<MyDoc>({
 *   keywordEngine: new KeywordEngine({ idField: 'id', fields: ['title'] }),
 *   scanEngine: new ScanEngine({ idField: 'id' }),
 *   idExtractor: (doc) => doc.id,
 *   classifier: new QueryClassifier(),
 *   rewriter: new LLMRewriter(ollamaProvider, { systemPrompt: 'You are a HR assistant.' }),
 *   systemPrompt: 'You are a HR assistant.',
 * })
 * ```
 */
export interface AgentEngineOptions<T> {
  /**
   * Stream 1 keyword search engine.
   * Used for keyword routing, rewriter expansion, and vector fallback.
   * Typed as `ISearchEngine<T>` — accepts KeywordEngine, InMemoryAdapter, or any compliant impl.
   */
  keywordEngine: ISearchEngine<T>

  /**
   * Stream 2 scan/filter/temporal search engine.
   * Used for `'scan'`, `'filter'`, and `'temporal'` intent routing.
   * Typed as `ISearchEngine<T>` — accepts ScanEngine or any compliant impl.
   */
  scanEngine: ISearchEngine<T>

  /**
   * Pure function that extracts a stable unique string ID from a document.
   * Required for: internal `_docMap` (vector hit → doc reconstruction),
   * and deduplication of keyword results when rewriter expands to multiple variants.
   *
   * @example `(doc: MyDoc) => doc.id`
   */
  idExtractor: (doc: T) => string

  /** Optional — in-memory brute-force vector store for cosine similarity search. */
  vectorStore?: VectorStore

  /** Optional — wraps an IEmbeddingProvider with L2 normalisation and caching. */
  embeddingGenerator?: EmbeddingGenerator

  /**
   * Optional — merges keyword and vector `IResult<T>` lists via RRF (k=60).
   * Must be pre-constructed with the same `idExtractor` as this options object.
   */
  hybridScorer?: HybridScorer<T>

  /**
   * Optional — classifies raw query → `IntentType` for routing.
   * When absent, all queries are treated as `'keyword'`.
   */
  classifier?: QueryClassifier

  /**
   * Optional — expands a keyword query into synonyms/corrections via an LLM.
   * Used on `'keyword'` and `'unclear'` intents only.
   */
  rewriter?: LLMRewriter

  /**
   * Optional — decomposes a complex query into atomic `SubTask[]` via an LLM.
   * Used on `'aggregate'` intent only.
   */
  decomposer?: TaskDecomposer

  /**
   * Optional — customer's domain system prompt (mega-prompt).
   * Injected as a second `system` message after the library's format instructions.
   * Example: "You are a HR recruitment assistant. Prioritize English job titles."
   */
  systemPrompt?: string
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

function extractRaw(req: SearchRequest): string {
  return typeof req === 'string' ? req : req.raw
}

function extractPagination(req: SearchRequest): Pagination {
  if (typeof req === 'string') {
    return { type: 'offset', page: 0, size: DEFAULT_SIZE }
  }
  return req.pagination ?? { type: 'offset', page: 0, size: DEFAULT_SIZE }
}

function extractFilters(req: SearchRequest): FilterClause[] | undefined {
  return typeof req === 'string' ? undefined : req.filters
}

function extractSchema(req: SearchRequest): ISchemaMap | undefined {
  return typeof req === 'string' ? undefined : req.schema
}

function extractOptions(req: SearchRequest): SearchOptions | undefined {
  return typeof req === 'string' ? undefined : req.options
}

function emptyResult<T>(pagination: Pagination): IResult<T> {
  return { hits: [], total: 0, pagination, metadata: { stream: 3, took: 0 } }
}

/**
 * Build a forwarded `SearchRequest` from decomposed parts.
 *
 * Only includes optional fields (`filters`, `schema`, `options`) when they are
 * defined — required by `exactOptionalPropertyTypes` in tsconfig.base.json.
 */
function buildSubQuery(
  raw: string,
  pagination: Pagination,
  filters: FilterClause[] | undefined,
  schema: ISchemaMap | undefined,
  options: SearchOptions | undefined,
): SearchRequest {
  return {
    raw,
    pagination,
    ...(filters !== undefined && { filters }),
    ...(schema !== undefined && { schema }),
    ...(options !== undefined && { options }),
  }
}

// ─────────────────────────────────────────────────────────────
// AgentEngine
// ─────────────────────────────────────────────────────────────

/**
 * AgentEngine — the orchestrating `ISearchEngine<T>` for Stream 3.
 *
 * Routing logic:
 * ┌─────────────────┬──────────────────────────────────────────────────────┐
 * │ Intent          │ Action                                               │
 * ├─────────────────┼──────────────────────────────────────────────────────┤
 * │ keyword/unclear │ KeywordEngine (+ LLMRewriter expansion if present)   │
 * │ semantic        │ VectorStore + KeywordEngine → HybridScorer (RRF)     │
 * │                 │ Fallback to keyword on vector error                  │
 * │ scan/filter/    │ ScanEngine                                           │
 * │ temporal        │                                                      │
 * │ aggregate       │ TaskDecomposer → sub-query keyword search → RRF      │
 * │                 │ Fallback to keyword when no decomposer               │
 * └─────────────────┴──────────────────────────────────────────────────────┘
 *
 * @typeParam T - Document type stored in the search engine.
 */
export class AgentEngine<T> implements ISearchEngine<T> {
  private readonly _opts: AgentEngineOptions<T>

  /**
   * id → doc — built during `index()`.
   * Enables VectorSearchResult (just `{ id, score }`) → `Hit<T>` (full doc) reconstruction.
   */
  private readonly _docMap: Map<string, T> = new Map()

  constructor(opts: AgentEngineOptions<T>) {
    this._opts = opts

    // Wire the engine-level systemPrompt into LLM-consuming components.
    if (opts.systemPrompt !== undefined) {
      if (opts.rewriter !== undefined) {
        opts.rewriter.setSystemPrompt(opts.systemPrompt)
      }
      if (opts.decomposer !== undefined) {
        opts.decomposer.setSystemPrompt(opts.systemPrompt)
      }
    }
  }

  // ─────────────────────────────────────────────────────────
  // ISearchEngine — index
  // ─────────────────────────────────────────────────────────

  /**
   * Index documents in both keyword and scan engines, and populate the internal
   * `_docMap` used for vector hit reconstruction.
   *
   * Indexing is parallelised across keywordEngine and scanEngine.
   * The internal docMap is updated synchronously after both index calls resolve.
   */
  async index(docs: T[]): Promise<void> {
    await Promise.all([
      this._opts.keywordEngine.index(docs),
      this._opts.scanEngine.index(docs),
    ])
    for (const doc of docs) {
      this._docMap.set(this._opts.idExtractor(doc), doc)
    }
  }

  // ─────────────────────────────────────────────────────────
  // ISearchEngine — clear
  // ─────────────────────────────────────────────────────────

  /** Clear all engines, the vector store, and the internal docMap. */
  async clear(): Promise<void> {
    await Promise.all([
      this._opts.keywordEngine.clear(),
      this._opts.scanEngine.clear(),
    ])
    this._opts.vectorStore?.clear()
    this._docMap.clear()
  }

  // ─────────────────────────────────────────────────────────
  // ISearchEngine — search
  // ─────────────────────────────────────────────────────────

  /**
   * Route the query to the appropriate sub-engine combination based on intent.
   *
   * Accepts any `SearchRequest` value:
   *   - Plain string: `engine.search('react developer')`
   *   - Full IQuery:  `engine.search({ raw: 'react', pagination: { type: 'offset', page: 0, size: 10 } })`
   *
   * Always returns `metadata.stream = 3` and `metadata.took` (wall-clock ms).
   */
  async search(req: SearchRequest): Promise<IResult<T>> {
    const raw = extractRaw(req)
    const pagination = extractPagination(req)
    const filters = extractFilters(req)
    const schema = extractSchema(req)
    const options = extractOptions(req)
    const start = Date.now()

    // Step 1 — Classify intent.
    let intent: IntentType = 'keyword'
    if (this._opts.classifier !== undefined) {
      const decision = await this._opts.classifier.classify(raw)
      intent = decision.intent
    }

    // Step 2 — Route.
    let result: IResult<T>
    switch (intent) {
      case 'keyword':
      case 'unclear': {
        result = await this._routeKeyword(raw, pagination, filters, schema, options)
        break
      }
      case 'semantic': {
        result = await this._routeSemantic(raw, pagination, filters, schema, options)
        break
      }
      case 'scan':
      case 'filter':
      case 'temporal': {
        result = await this._opts.scanEngine.search(buildSubQuery(raw, pagination, filters, schema, options))
        break
      }
      case 'aggregate': {
        result = await this._routeAggregate(raw, pagination, filters, schema, options)
        break
      }
      default: {
        // Exhaustive safety net — all IntentType values handled above.
        result = await this._routeKeyword(raw, pagination, filters, schema, options)
        break
      }
    }

    const took = Date.now() - start
    const meta: ResultMetadata = { ...result.metadata, stream: 3, took }
    return { ...result, metadata: meta }
  }

  // ─────────────────────────────────────────────────────────
  // Private routing helpers
  // ─────────────────────────────────────────────────────────

  /**
   * Keyword routing:
   *   - Without rewriter: delegates directly to keywordEngine.
   *   - With rewriter: expands query → runs one search per variant →
   *     deduplicates hits by id, keeping the highest-score entry per document.
   */
  private async _routeKeyword(
    raw: string,
    pagination: Pagination,
    filters?: FilterClause[],
    schema?: ISchemaMap,
    options?: SearchOptions,
  ): Promise<IResult<T>> {
    if (this._opts.rewriter === undefined) {
      return this._opts.keywordEngine.search(buildSubQuery(raw, pagination, filters, schema, options))
    }

    const variants = await this._opts.rewriter.rewrite(raw)
    const results = await Promise.all(
      variants.map((v) => this._opts.keywordEngine.search(buildSubQuery(v, pagination, filters, schema, options))),
    )

    // Deduplicate by id — keep highest-score entry per document.
    const seen = new Map<string, Hit<T>>()
    for (const r of results) {
      for (const hit of r.hits) {
        const id = this._opts.idExtractor(hit.doc)
        const prev = seen.get(id)
        if (prev === undefined || hit.score > prev.score) {
          seen.set(id, hit)
        }
      }
    }

    const hits = Array.from(seen.values()).sort((a, b) => b.score - a.score)
    const first = results[0]
    const baseMeta: ResultMetadata = first?.metadata ?? { stream: 3, took: 0 }
    return {
      hits,
      total: hits.length,
      pagination: first?.pagination ?? pagination,
      metadata: baseMeta,
    }
  }

  /**
   * Semantic routing (vector + keyword hybrid via RRF):
   *   1. Generate query embedding via EmbeddingGenerator.
   *   2. Retrieve nearest-neighbour document IDs from VectorStore.
   *   3. Reconstruct Hit<T> from ids using the internal docMap.
   *   4. Also run keyword search on the same query.
   *   5. Merge both result sets via HybridScorer (RRF k=60).
   *
   * Fallback path (triggered on ANY exception from the vector stack):
   *   - Logs a console.warn and returns a plain keyword result.
   *   - Guarantees the caller always receives a valid `IResult<T>`.
   *
   * Prerequisite components: vectorStore + embeddingGenerator + hybridScorer.
   * If any of the three is absent, falls back to keyword immediately (no exception).
   */
  private async _routeSemantic(
    raw: string,
    pagination: Pagination,
    filters?: FilterClause[],
    schema?: ISchemaMap,
    options?: SearchOptions,
  ): Promise<IResult<T>> {
    const { vectorStore, embeddingGenerator, hybridScorer } = this._opts

    // Incomplete vector stack — degrade gracefully.
    if (
      vectorStore === undefined ||
      embeddingGenerator === undefined ||
      hybridScorer === undefined
    ) {
      return this._opts.keywordEngine.search(buildSubQuery(raw, pagination, filters, schema, options))
    }

    try {
      const size =
        pagination.type === 'offset' ? pagination.size : DEFAULT_SIZE

      // Embed the raw query (L2-normalised — EmbeddingGenerator invariant).
      const queryVec = await embeddingGenerator.embed(raw)

      // Brute-force nearest-neighbour: O(n×d).
      const vecResults = vectorStore.search(queryVec, size)

      // Convert VectorSearchResult[] → Hit<T>[] via docMap.
      const vectorHits: Hit<T>[] = vecResults.flatMap(
        ({ id, score }): Hit<T>[] => {
          const doc = this._docMap.get(id)
          if (doc === undefined) return []
          return [{ doc, score }]
        },
      )

      const vectorResult: IResult<T> = {
        hits: vectorHits,
        total: vectorHits.length,
        pagination,
        metadata: { stream: 3, took: 0 },
      }

      const keywordResult = await this._opts.keywordEngine.search(
        buildSubQuery(raw, pagination, filters, schema, options),
      )

      return hybridScorer.mergeAndRank([keywordResult], [vectorResult])
    } catch (err) {
      // Vector stack threw — log and degrade to keyword (P1: never break the caller).
      console.warn(
        '[AgentEngine] Vector search failed — degrading to keyword:',
        err,
      )
      return this._opts.keywordEngine.search(buildSubQuery(raw, pagination, filters, schema, options))
    }
  }

  /**
   * Aggregate routing (multi-hop task decomposition):
   *   1. Decompose query into atomic SubTask[] via TaskDecomposer.
   *   2. Run keyword search for each sub-task's query string in parallel.
   *   3. If hybridScorer is available and there are multiple results, merge via RRF.
   *   4. Otherwise, return the first sub-task result (or empty result if none).
   *
   * v1 simplification: all sub-tasks are resolved via keywordEngine.
   * Future: route each sub-task through the full intent classifier.
   */
  private async _routeAggregate(
    raw: string,
    pagination: Pagination,
    filters?: FilterClause[],
    schema?: ISchemaMap,
    options?: SearchOptions,
  ): Promise<IResult<T>> {
    if (this._opts.decomposer === undefined) {
      return this._opts.keywordEngine.search(buildSubQuery(raw, pagination, filters, schema, options))
    }

    const subTasks = await this._opts.decomposer.decompose(raw)
    const subResults = await Promise.all(
      subTasks.map((t) =>
        this._opts.keywordEngine.search(buildSubQuery(t.query, pagination, filters, schema, options)),
      ),
    )

    if (this._opts.hybridScorer !== undefined && subResults.length > 1) {
      return this._opts.hybridScorer.mergeAndRank(subResults, [])
    }

    return subResults[0] ?? emptyResult<T>(pagination)
  }
}
