/**
 * KeywordEngine<T> — Stream 1 entry point.
 *
 * Wires together the full keyword-search subsystem: text pipeline, inverted
 * index, BM25 scoring, ranking, post-processing, and a pluggable storage
 * adapter. Implements `ISearchEngine<T>` from `@kevinsearch/core` so it is
 * interchangeable with any other stream engine.
 *
 * ### Architecture
 * ```
 * index(docs)
 *   adapter.insert → local docStore cache
 *   for each doc × searchable field:
 *     Tokenizer → Normalizer → StopWordFilter → Stemmer
 *     → InvertedIndex.add | NGramIndex.add | BM25Scorer.addDocLength
 *
 * search(req)
 *   QueryParser.parse → AST
 *   evaluateNode(AST) → Set<candidateDocId>
 *   scoreAndRank(candidates) → Hit<T>[] sorted desc
 *   FacetAggregator (full set) | Paginator | Highlighter (page only)
 *   → IResult<T>
 * ```
 *
 * ### Idempotent re-indexing (C-10)
 * Calling `index(docs)` with docs that share IDs with already-indexed documents
 * replaces them in-place: stale InvertedIndex / NGramIndex / BM25 entries are
 * removed before the new tokens are inserted.
 *
 * @example
 * ```typescript
 * const engine = new KeywordEngine(
 *   { title: { type: 'text', searchable: true, boost: 2 } },
 *   new InMemoryAdapter(),
 * )
 * await engine.index([{ id: '1', title: 'React Developer' }])
 * const result = await engine.search('react')
 * console.log(result.hits[0]?.doc)
 * ```
 */

import type {
  ISearchEngine,
  IDataSource,
  ISchemaMap,
  SearchRequest,
  IQuery,
  IResult,
  Hit,
  Pagination,
} from '@kevinsearch/core'
import { SearchError } from '@kevinsearch/core'
import { Tokenizer } from './pipeline/Tokenizer.js'
import { Normalizer } from './pipeline/Normalizer.js'
import { StopWordFilter } from './pipeline/StopWordFilter.js'
import { Stemmer } from './pipeline/Stemmer.js'
import type { KeywordContext } from './pipeline/types.js'
import { InvertedIndex } from './index/InvertedIndex.js'
import { BM25Scorer } from './index/BM25Scorer.js'
import { NGramIndex } from './index/NGramIndex.js'
import { QueryParser } from './query/QueryParser.js'
import type { QueryASTNode } from './query/QueryParser.js'
import { FieldBooster } from './ranking/FieldBooster.js'
import { RecencyBooster } from './ranking/RecencyBooster.js'
import {
  Ranker,
  FieldBoosterAdapter,
  RecencyBoosterAdapter,
} from './ranking/Ranker.js'
import type { IBooster } from './ranking/Ranker.js'
import { Highlighter } from './post/Highlighter.js'
import { FacetAggregator } from './post/FacetAggregator.js'
import { Paginator } from './post/Paginator.js'

// ─────────────────────────────────────────────────────────────
// Options
// ─────────────────────────────────────────────────────────────

export interface KeywordEngineOptions {
  /** Document ID field name. Default: `'id'`. */
  idField?: string
  /** BCP-47 locale for tokenization. Default: `'en'`. */
  locale?: string
  /** Stop words to filter during indexing and querying. Default: empty Set. */
  stopWords?: Set<string>
  /**
   * Custom booster chain applied after BM25 scoring.
   * Default: `[FieldBoosterAdapter, RecencyBoosterAdapter]`.
   */
  boosters?: IBooster[]
  /**
   * Date field for the default `RecencyBooster` (only used when `boosters` is not provided).
   * Default: `'createdAt'`.
   */
  recencyField?: string
  /**
   * Decay rate λ for the default `RecencyBooster` (only used when `boosters` is not provided).
   * Default: `0.05`.
   */
  recencyLambda?: number
  /** Context window (chars before/after each match) for Highlighter. Default: `20`. */
  contextWindow?: number
  /**
   * Fields to aggregate facet counts for in every search response.
   * Default: `[]` (no facets).
   */
  facetFields?: string[]
}

// ─────────────────────────────────────────────────────────────
// Internal set helpers (no external deps)
// ─────────────────────────────────────────────────────────────

function setIntersection(a: Set<string>, b: Set<string>): Set<string> {
  const result = new Set<string>()
  for (const id of a) {
    if (b.has(id)) result.add(id)
  }
  return result
}

function setUnion(a: Set<string>, b: Set<string>): Set<string> {
  const result = new Set(a)
  for (const id of b) result.add(id)
  return result
}

function setDifference(a: Set<string>, b: Set<string>): Set<string> {
  const result = new Set<string>()
  for (const id of a) {
    if (!b.has(id)) result.add(id)
  }
  return result
}

// ─────────────────────────────────────────────────────────────
// Snapshot
// ─────────────────────────────────────────────────────────────

/**
 * Increment this constant whenever the snapshot binary layout changes
 * (e.g. new pipeline stages, schema changes) to force a re-index.
 */
const SNAPSHOT_VERSION = 1

// ─────────────────────────────────────────────────────────────
// KeywordEngine
// ─────────────────────────────────────────────────────────────

export class KeywordEngine<T extends object = Record<string, unknown>> implements ISearchEngine<T> {
  private readonly idField: string
  private readonly locale: string
  private readonly facetFields: string[]

  // ── pipeline ─────────────────────────────────────────────
  private readonly tokenizer = new Tokenizer()
  private readonly normalizer = new Normalizer()
  private readonly stopWordFilter: StopWordFilter
  private readonly stemmer = new Stemmer()

  // ── index layer ───────────────────────────────────────────
  private readonly invertedIndex = new InvertedIndex()
  private readonly bm25 = new BM25Scorer()
  private readonly ngramIndex = new NGramIndex()

  // ── query + ranking ───────────────────────────────────────
  private readonly queryParser = new QueryParser()
  private readonly ranker: Ranker

  // ── post-processing ───────────────────────────────────────
  private readonly highlighter: Highlighter
  private readonly facetAggregator = new FacetAggregator()
  private readonly paginator = new Paginator()

  // ── local doc store (O(1) ID-based access at query time) ──
  // Mirrors adapter content so evaluation never needs an adapter round-trip.
  private readonly docStore = new Map<string, T>()

  // docId → (term → field): tracks which (highest-boost) field each term was indexed from.
  // Used to pass the correct `matchField` to FieldBoosterAdapter during scoring.
  private readonly termFieldMap = new Map<string, Map<string, string>>()

  constructor(
    private readonly schema: ISchemaMap,
    private readonly adapter: IDataSource<T>,
    options: KeywordEngineOptions = {},
  ) {
    this.idField = options.idField ?? 'id'
    this.locale = options.locale ?? 'en'
    this.facetFields = options.facetFields ?? []
    this.stopWordFilter = new StopWordFilter(options.stopWords ?? new Set())

    const defaultBoosters: IBooster[] = [
      new FieldBoosterAdapter(new FieldBooster()),
      new RecencyBoosterAdapter(
        new RecencyBooster({
          dateField: options.recencyField ?? 'createdAt',
          ...(options.recencyLambda !== undefined ? { lambda: options.recencyLambda } : {}),
        }),
      ),
    ]
    this.ranker = new Ranker(options.boosters ?? defaultBoosters)
    this.highlighter = new Highlighter(options.contextWindow ?? 20)
  }

  // ─── ISearchEngine ────────────────────────────────────────────────────────

  /**
   * Indexes a batch of documents.
   * Calls `adapter.insert(docs)` then processes each document through the text
   * pipeline to build InvertedIndex, NGramIndex, and BM25 statistics.
   *
   * Idempotent: re-indexing a document (same ID) replaces the previous entry.
   */
  async index(docs: T[]): Promise<void> {
    await this.adapter.insert(docs)

    for (const doc of docs) {
      const docId = this.extractId(doc)

      // Idempotency: remove stale index entries before re-indexing
      this.invertedIndex.remove(docId)
      this.ngramIndex.remove(docId)
      this.bm25.removeDocLength(docId)
      this.termFieldMap.delete(docId)
      this.docStore.set(docId, doc)

      let totalTokens = 0
      const docTermFields = new Map<string, string>()

      for (const [field, fieldSchema] of Object.entries(this.schema)) {
        // P1: skip vector fields (Stream 3 only)
        if (fieldSchema.type === 'vector') continue
        // Text fields default to searchable; other types require explicit `searchable: true`
        const isSearchable =
          fieldSchema.searchable !== false &&
          (fieldSchema.type === 'text' || fieldSchema.searchable === true)
        if (!isSearchable) continue

        const text = (doc as Record<string, unknown>)[field]
        if (typeof text !== 'string' || text.length === 0) continue

        // Run field text through the processing pipeline
        let ctx: KeywordContext = { raw: text, tokens: [], locale: this.locale }
        ctx = await this.tokenizer.execute(ctx)
        ctx = await this.normalizer.execute(ctx)
        ctx = await this.stopWordFilter.execute(ctx)
        ctx = await this.stemmer.execute(ctx)

        totalTokens += ctx.tokens.length
        const fieldBoost = fieldSchema.boost ?? 1

        for (const token of ctx.tokens) {
          this.invertedIndex.add(token.term, docId, token.position)
          this.ngramIndex.add(token.term, docId)

          // Track the highest-boost field this term appeared in
          const prevField = docTermFields.get(token.term)
          if (prevField === undefined) {
            docTermFields.set(token.term, field)
          } else {
            const prevBoost = this.schema[prevField]?.boost ?? 1
            if (fieldBoost > prevBoost) {
              docTermFields.set(token.term, field)
            }
          }
        }
      }

      this.bm25.addDocLength(docId, totalTokens)
      this.termFieldMap.set(docId, docTermFields)
    }
  }

  /**
   * Searches the index.
   * Accepts a plain string or a structured `SearchRequest` (subset of `IQuery`).
   * When `pagination` is omitted, defaults to `{ type: 'offset', page: 0, size: 20 }`.
   */
  async search(req: SearchRequest): Promise<IResult<T>> {
    const t0 = Date.now()
    const query = this.normalizeRequest(req)

    if (query.raw.trim().length === 0) {
      return this.buildEmptyResult(query, t0)
    }

    // Parse query string → AST
    const parsed = this.queryParser.parse(query.raw)
    if (parsed.ast === undefined) {
      return this.buildEmptyResult(query, t0)
    }

    // Evaluate AST → candidate docId set
    const candidateIds = await this.evaluateNode(
      parsed.ast as unknown as QueryASTNode,
    )

    if (candidateIds.size === 0) {
      return this.buildEmptyResult(query, t0)
    }

    // Score + rank all candidates
    const queryTerms = parsed.terms ?? []
    const ranked = await this.scoreAndRank(candidateIds, queryTerms)

    // Build full Hit<T>[] (pre-pagination) for facets
    const allHits: Hit<T>[] = []
    const candidateDocs: Record<string, unknown>[] = []
    for (const { docId, score } of ranked) {
      const doc = this.docStore.get(docId)
      if (doc !== undefined) {
        allHits.push({ doc, score })
        candidateDocs.push(doc as Record<string, unknown>)
      }
    }

    // Facets on full candidate set (before pagination, per P3 design)
    const facets =
      this.facetFields.length > 0
        ? this.facetAggregator.aggregate(candidateDocs, this.facetFields)
        : undefined

    // Paginate the ranked hits
    const pageHits = this.paginator.paginate(allHits, query.pagination)

    // Highlight only the paginated slice (preserve CPU on large result sets)
    const shouldHighlight = query.options?.highlight === true
    const finalHits: Hit<T>[] = shouldHighlight
      ? pageHits.map((hit) => ({
          ...hit,
          highlights: this.buildHighlights(hit.doc, queryTerms),
        }))
      : pageHits

    return {
      hits: finalHits,
      total: allHits.length,
      ...(facets !== undefined ? { facets } : {}),
      pagination: query.pagination,
      metadata: {
        stream: 1,
        took: Math.max(0, Date.now() - t0),
        indexSize: this.invertedIndex.size,
      },
    }
  }

  /**
   * Clears all indexed data from the engine and the underlying adapter.
   * After `clear()`, `search()` returns an empty result set (C-03 contract).
   */
  async clear(): Promise<void> {
    const allIds = Array.from(this.docStore.keys())
    if (allIds.length > 0) {
      await this.adapter.delete(allIds)
    }
    this.invertedIndex.clear()
    this.ngramIndex.clear()
    this.bm25.clear()
    this.docStore.clear()
    this.termFieldMap.clear()
  }

  // ─── AST evaluation ───────────────────────────────────────────────────────

  /**
   * Recursively evaluates a `QueryASTNode` and returns the set of matching docIds.
   *
   * | Node type | Strategy |
   * |-----------|----------|
   * | `term`    | Normalise → InvertedIndex lookup |
   * | `phrase`  | AND of terms + verbatim substring verification |
   * | `wildcard`| NGramIndex fuzzy candidate lookup |
   * | `and`     | Set intersection |
   * | `or`      | Set union |
   * | `not`     | Set difference |
   */
  private async evaluateNode(node: QueryASTNode, depth = 0): Promise<Set<string>> {
    if (depth > 50) {
      throw new SearchError('Query too complex', 'INVALID_QUERY')
    }
    switch (node.type) {
      case 'term': {
        const terms = await this.normaliseQueryTerms(node.value)
        if (terms.length === 0) return new Set()
        // Single term → direct InvertedIndex lookup (fast path, same as before)
        if (terms.length === 1) {
          const postings = this.invertedIndex.get(terms[0]!)
          return postings === undefined ? new Set() : new Set(postings.keys())
        }
        // Multiple terms produced by Tokenizer (e.g. "react-developer" → ["react", "developer"]):
        // AND-intersect so BOTH parts must appear in the same doc.
        // This mirrors index-time symmetry — the same Tokenizer split happened at index time.
        let result = new Set(this.docStore.keys())
        for (const term of terms) {
          const postings = this.invertedIndex.get(term)
          const termDocs = postings !== undefined ? new Set(postings.keys()) : new Set<string>()
          result = setIntersection(result, termDocs)
        }
        return result
      }

      case 'phrase': {
        // Step 1: get candidates via AND of all phrase terms (fast path)
        const phraseTerms = await this.normaliseQueryPhrase(node.value)
        if (phraseTerms.length === 0) return new Set()

        let candidates = new Set(this.docStore.keys())
        for (const term of phraseTerms) {
          const postings = this.invertedIndex.get(term)
          const termDocs = postings !== undefined ? new Set(postings.keys()) : new Set<string>()
          candidates = setIntersection(candidates, termDocs)
        }

        // Step 2: verify verbatim phrase appears in at least one searchable field
        // (safe for Phase 1 — offline in-memory corpus)
        const phraseLower = node.value.toLowerCase()
        const verified = new Set<string>()
        for (const docId of candidates) {
          const doc = this.docStore.get(docId)
          if (doc !== undefined && this.docContainsPhrase(doc as Record<string, unknown>, phraseLower)) {
            verified.add(docId)
          }
        }
        return verified
      }

      case 'wildcard': {
        const normalised = await this.normaliseQueryTerm(node.prefix)
        if (normalised === null) return new Set()
        return this.ngramIndex.search(normalised)
      }

      case 'and':
        return setIntersection(
          await this.evaluateNode(node.left, depth + 1),
          await this.evaluateNode(node.right, depth + 1),
        )

      case 'or':
        return setUnion(
          await this.evaluateNode(node.left, depth + 1),
          await this.evaluateNode(node.right, depth + 1),
        )

      case 'not':
        return setDifference(
          await this.evaluateNode(node.include, depth + 1),
          await this.evaluateNode(node.exclude, depth + 1),
        )
    }
  }

  // ─── Scoring ──────────────────────────────────────────────────────────────

  /**
   * Scores each candidate doc against the query terms and returns a
   * score-descending array. Zero-score candidates are included (they
   * can arise from wildcard NGram candidates with no exact term overlap).
   */
  private async scoreAndRank(
    candidateIds: Set<string>,
    queryTerms: string[],
  ): Promise<Array<{ docId: string; score: number }>> {
    // Pre-normalise query terms once.
    // normaliseQueryTerms() runs the full Tokenizer pipeline so hyphenated query
    // terms (e.g. "react-developer") expand to ["react", "developer"] matching
    // exactly how they were tokenised at index time.
    const normalisedTerms: string[] = []
    for (const raw of queryTerms) {
      const terms = await this.normaliseQueryTerms(raw)
      normalisedTerms.push(...terms)
    }

    const scored: Array<{ docId: string; score: number }> = []

    for (const docId of candidateIds) {
      const doc = this.docStore.get(docId)
      if (doc === undefined) continue

      const docRecord = doc as Record<string, unknown>
      let total = 0

      for (const term of normalisedTerms) {
        // ── Exact term match ──────────────────────────────────────────
        const postings = this.invertedIndex.get(term)
        if (postings !== undefined && postings.has(docId)) {
          const tf = postings.get(docId)!.length
          const df = postings.size
          const bm25 = this.bm25.score(tf, df, docId)
          const field = this.termFieldMap.get(docId)?.get(term) ?? ''
          total += this.ranker.computeFinalScore(bm25, docRecord, field, this.schema)
          continue
        }

        // ── Prefix match (wildcard candidates) ───────────────────────
        // For docs that reached us via NGramIndex but have no exact term match,
        // look for indexed terms starting with this prefix and sum their scores.
        const docTerms = this.termFieldMap.get(docId)
        if (docTerms === undefined) continue
        for (const [docTerm, field] of docTerms) {
          if (!docTerm.startsWith(term)) continue
          const pfxPostings = this.invertedIndex.get(docTerm)
          if (pfxPostings === undefined) continue
          const pos = pfxPostings.get(docId)
          if (pos === undefined) continue
          const tf = pos.length
          const df = pfxPostings.size
          const bm25 = this.bm25.score(tf, df, docId)
          total += this.ranker.computeFinalScore(bm25, docRecord, field, this.schema)
        }
      }

      scored.push({ docId, score: total })
    }

    scored.sort((a, b) => b.score - a.score)
    return scored
  }

  // ─── Highlighting ─────────────────────────────────────────────────────────

  /**
   * Produces field-level highlight snippets for a single document.
   * Uses case-insensitive `indexOf` to locate match positions in the original
   * text (valid since both Tokenizer and String.indexOf use UTF-16 offsets).
   */
  private buildHighlights(doc: T, queryTerms: string[]): Record<string, string[]> {
    const highlights: Record<string, string[]> = {}
    const docRecord = doc as Record<string, unknown>

    for (const [field, fieldSchema] of Object.entries(this.schema)) {
      if (fieldSchema.type === 'vector') continue
      if (
        fieldSchema.searchable === false ||
        (fieldSchema.type !== 'text' && fieldSchema.searchable !== true)
      )
        continue

      const text = docRecord[field]
      if (typeof text !== 'string') continue

      const positions: number[] = []
      const lengths: number[] = []
      const textLower = text.toLowerCase()

      for (const term of queryTerms) {
        const termLower = term.toLowerCase()
        if (termLower.length === 0) continue
        let idx = 0
        while ((idx = textLower.indexOf(termLower, idx)) !== -1) {
          positions.push(idx)
          lengths.push(termLower.length)
          idx += termLower.length
        }
      }

      if (positions.length > 0) {
        highlights[field] = this.highlighter.highlight(text, positions, lengths)
      }
    }

    return highlights
  }

  // ─── Private helpers ──────────────────────────────────────────────────────

  /**
   * Runs a raw string through the FULL index-time pipeline
   * (Tokenizer → Normalizer → StopWordFilter → Stemmer) and returns all resulting
   * normalised terms.
   *
   * This is the symmetric counterpart to why index-time processing splits
   * "react-developer" into ["react", "developer"] via Intl.Segmenter (U+002D
   * hyphen is a UAX #29 word boundary between letters), while a period in
   * "Node.js" is a MidNumLet and keeps the token intact.  Running the same
   * Tokenizer here ensures query and index always agree.
   *
   * Used by: `evaluateNode case 'term'` and `scoreAndRank`.
   * NOT used by: `case 'wildcard'` or `normaliseQueryPhrase` — those paths
   * process already-split tokens and must keep the old single-term behaviour.
   */
  private async normaliseQueryTerms(raw: string): Promise<string[]> {
    let ctx: KeywordContext = { raw, tokens: [], locale: this.locale }
    ctx = await this.tokenizer.execute(ctx)
    ctx = await this.normalizer.execute(ctx)
    ctx = await this.stopWordFilter.execute(ctx)
    ctx = await this.stemmer.execute(ctx)
    return ctx.tokens.map((t) => t.term).filter((t) => t.length > 0)
  }

  /**
   * Normalises a single raw query term through Normalizer → StopWordFilter → Stemmer
   * WITHOUT running the Tokenizer. The input is treated as one pre-split token.
   *
   * Used by: `evaluateNode case 'wildcard'` and `normaliseQueryPhrase` — both paths
   * have already split the input by whitespace and need single-term semantics.
   */
  private async normaliseQueryTerm(raw: string): Promise<string | null> {
    let ctx: KeywordContext = { raw, tokens: [{ term: raw, position: 0 }] }
    ctx = await this.normalizer.execute(ctx)
    ctx = await this.stopWordFilter.execute(ctx)
    ctx = await this.stemmer.execute(ctx)
    if (ctx.tokens.length === 0) return null
    return ctx.tokens[0]?.term ?? null
  }

  /** Splits a phrase string into individual terms, normalises each, and returns non-null results. */
  private async normaliseQueryPhrase(phrase: string): Promise<string[]> {
    const tokens = phrase
      .trim()
      .split(/\s+/)
      .filter((t) => t.length > 0)
    const results: string[] = []
    for (const token of tokens) {
      const n = await this.normaliseQueryTerm(token)
      if (n !== null) results.push(n)
    }
    return results
  }

  /** Returns true if any searchable text field in `doc` contains `phraseLower`. */
  private docContainsPhrase(doc: Record<string, unknown>, phraseLower: string): boolean {
    for (const [field, fieldSchema] of Object.entries(this.schema)) {
      if (fieldSchema.type === 'vector') continue
      if (
        fieldSchema.searchable === false ||
        (fieldSchema.type !== 'text' && fieldSchema.searchable !== true)
      )
        continue
      const text = doc[field]
      if (typeof text === 'string' && text.toLowerCase().includes(phraseLower)) {
        return true
      }
    }
    return false
  }

  /** Normalises a `SearchRequest` into a fully-typed `IQuery`. */
  private normalizeRequest(req: SearchRequest): IQuery {
    const defaultPagination: IQuery['pagination'] = { type: 'offset', page: 0, size: 20 }
    if (typeof req === 'string') {
      return { raw: req, pagination: defaultPagination }
    }
    return {
      ...req,
      pagination: req.pagination ?? defaultPagination,
    }
  }

  /** Extracts the document ID string from a doc record. */
  private extractId(doc: T): string {
    const record = doc as Record<string, unknown>
    const id = record[this.idField]
    if (typeof id === 'string') return id
    if (typeof id === 'number') return String(id)
    throw new SearchError(
      `Document is missing a valid '${this.idField}' field (expected string | number, got ${typeof id}).`,
      'INVALID_QUERY',
      { field: this.idField, received: typeof id },
    )
  }

  /** Builds a canonical empty `IResult<T>` for queries that match nothing. */
  private buildEmptyResult(query: IQuery, t0: number): IResult<T> {
    return {
      hits: [],
      total: 0,
      pagination: query.pagination,
      metadata: {
        stream: 1,
        took: Math.max(0, Date.now() - t0),
        indexSize: this.invertedIndex.size,
      },
    }
  }

  // ─── Snapshot ─────────────────────────────────────────────────────────────

  /**
   * Serializes the current index state to an NDJSON file at `path`.
   *
   * **Node.js only** — uses `node:fs` write streams. Will throw in browser environments.
   *
   * Each entry is written as one JSON line. Backpressure is respected via the
   * `drain` event so the event loop is never blocked, even for multi-GB indexes.
   * `NGramIndex` is omitted from the file — it is reconstructed from `InvertedIndex`
   * data on `loadSnapshot()` (derived structure, no loss).
   *
   * @param path  Destination file path. Created or overwritten.
   * @throws If the write stream encounters a filesystem error.
   */
  async saveSnapshot(path: string): Promise<void> {
    const { createWriteStream } = await import('node:fs')
    const { finished } = await import('node:stream/promises')

    const ws = createWriteStream(path, { encoding: 'utf8' })

    const write = (obj: unknown): Promise<void> => {
      const line = `${JSON.stringify(obj)}\n`
      if (ws.write(line)) return Promise.resolve()
      return new Promise<void>(resolve => { ws.once('drain', resolve) })
    }

    try {
      // Header record — must be first line
      await write({ t: 'h', v: SNAPSHOT_VERSION })

      // Per-document records: raw doc + termFieldMap + BM25 length
      for (const [docId, doc] of this.docStore) {
        const tfl = Object.fromEntries(
          this.termFieldMap.get(docId) ?? new Map<string, string>(),
        )
        const blen = this.bm25.getDocLength(docId) ?? 0
        await write({ t: 'd', id: docId, data: doc, tfl, blen })
      }

      // InvertedIndex records: one line per term
      for (const [term, postings] of this.invertedIndex.entries()) {
        const post: Array<[string, number[]]> = []
        for (const [docId, positions] of postings) {
          post.push([docId, positions])
        }
        await write({ t: 'i', term, post })
      }

      ws.end()
      await finished(ws)
    } catch (err) {
      ws.destroy(err instanceof Error ? err : new Error(String(err)))
      throw err
    }
  }

  /**
   * Replaces the current index state by loading a snapshot file produced by
   * `saveSnapshot()`. All existing state is cleared before loading begins.
   *
   * **Node.js only** — uses `node:fs` read streams.
   *
   * `NGramIndex` is reconstructed from the InvertedIndex data in the file;
   * it does not need to be stored separately.
   *
   * @param path  Path to the NDJSON snapshot file.
   * @throws {SearchError} On version mismatch, corrupt file, or missing header.
   */
  async loadSnapshot(path: string): Promise<void> {
    const { createReadStream } = await import('node:fs')
    const { createInterface } = await import('node:readline')

    // Clear all existing state before loading
    this.invertedIndex.clear()
    this.ngramIndex.clear()
    this.bm25.clear()
    this.docStore.clear()
    this.termFieldMap.clear()

    const rl = createInterface({
      input: createReadStream(path, { encoding: 'utf8' }),
      crlfDelay: Infinity,
    })

    let headerSeen = false

    try {
      for await (const line of rl) {
        const trimmed = line.trim()
        if (!trimmed) continue

        const parsed: unknown = JSON.parse(trimmed)
        if (typeof parsed !== 'object' || parsed === null) continue
        const rec = parsed as Record<string, unknown>
        const t = rec['t']
        if (typeof t !== 'string') continue

        if (t === 'h') {
          if (rec['v'] !== SNAPSHOT_VERSION) {
            throw new SearchError(
              `Snapshot version mismatch: file is v${rec['v']}, engine requires v${SNAPSHOT_VERSION}. Re-index from source data.`,
              'INVALID_QUERY',
              { fileVersion: rec['v'], engineVersion: SNAPSHOT_VERSION },
            )
          }
          headerSeen = true
        } else if (t === 'd') {
          if (!headerSeen) throw new SearchError('Corrupt snapshot: data record before header', 'INVALID_QUERY')
          const docId = rec['id']
          if (typeof docId !== 'string') continue
          this.docStore.set(docId, rec['data'] as T)
          const rawTfl = rec['tfl']
          const tfl =
            typeof rawTfl === 'object' && rawTfl !== null
              ? new Map(Object.entries(rawTfl as Record<string, string>))
              : new Map<string, string>()
          this.termFieldMap.set(docId, tfl)
          const blen = typeof rec['blen'] === 'number' ? rec['blen'] : 0
          this.bm25.addDocLength(docId, blen)
        } else if (t === 'i') {
          if (!headerSeen) throw new SearchError('Corrupt snapshot: index record before header', 'INVALID_QUERY')
          const term = rec['term']
          if (typeof term !== 'string') continue
          const post = rec['post']
          if (!Array.isArray(post)) continue
          for (const entry of post) {
            if (!Array.isArray(entry) || entry.length < 2) continue
            const [docId, positions] = entry as [unknown, unknown]
            if (typeof docId !== 'string' || !Array.isArray(positions)) continue
            for (const pos of positions) {
              if (typeof pos === 'number') {
                this.invertedIndex.add(term, docId, pos)
              }
            }
            // Reconstruct NGramIndex from InvertedIndex terms (derived structure)
            this.ngramIndex.add(term, docId)
          }
        }
      }
    } finally {
      rl.close()
    }

    if (!headerSeen) {
      throw new SearchError(
        'Snapshot file is empty or corrupt: no header record found',
        'INVALID_QUERY',
      )
    }
  }
}
