/**
 * @kevinsearch/agent — Shared types for the AI Agent Search stream (Stream 3).
 *
 * This file contains ONLY pure TypeScript type definitions — zero runtime code.
 * All consumers (QueryClassifier, AgentRouter, LLMRewriter, etc.) import from here.
 *
 * Design principle P4: these types are the internal "contracts" of the agent package.
 * Changes here require a semver MINOR bump if additive, MAJOR if breaking.
 */

// ─────────────────────────────────────────────────────────────
// Intent Classification
// ─────────────────────────────────────────────────────────────

/**
 * The detected intent of a user's search query.
 *
 * Used by `IntentDetector` and consumed by `QueryClassifier` to produce a `RouteDecision`.
 *
 * - `'keyword'`   — Simple word search. Route to KeywordEngine. Cost: $0.
 * - `'semantic'`  — Meaning-based ("docs about X"). Route to VectorStore. Cost: $0 (local).
 * - `'scan'`      — Structural/pattern search ("files matching *.ts"). Route to ScanEngine. Cost: $0.
 * - `'filter'`    — Field-based condition ("price > 100"). Route to ScanEngine filters. Cost: $0.
 * - `'temporal'`  — Time-based ("created yesterday"). Route to RangeScanner. Cost: $0.
 * - `'aggregate'` — Counting/grouping ("how many users"). May require LLM to decompose. Cost: cheap.
 * - `'unclear'`   — Low-confidence detection. Triggers LLMRewriter before routing. Cost: cheap.
 */
export type IntentType =
  | 'keyword'
  | 'semantic'
  | 'scan'
  | 'filter'
  | 'temporal'
  | 'aggregate'
  | 'unclear'

// ─────────────────────────────────────────────────────────────
// Entity Extraction
// ─────────────────────────────────────────────────────────────

/**
 * A structured entity extracted from the raw query string by `EntityExtractor`.
 *
 * Examples:
 * - `{ type: 'date', value: new Date('2024-01-01'), field: 'createdAt' }`
 * - `{ type: 'number_range', value: 500, field: 'price' }`
 * - `{ type: 'field_ref', value: 'title' }`
 */
export interface ExtractedEntity {
  /** The kind of entity extracted (e.g. `'date'`, `'number_range'`, `'field_ref'`, `'keyword_term'`). */
  type: string

  /** The normalized value of the extracted entity. */
  value: string | number | Date

  /**
   * The schema field this entity maps to, if detectable from `ISchemaMap`.
   * `undefined` when the field cannot be determined from context.
   */
  field?: string
}

// ─────────────────────────────────────────────────────────────
// Route Decision
// ─────────────────────────────────────────────────────────────

/**
 * The output of `QueryClassifier.classify()`.
 *
 * Describes where to route the query, what tools to invoke, and
 * what the estimated cost will be. Consumed by `AgentRouter`.
 *
 * Cost routing (CTX-07):
 * - `'free'`      — No API calls. Keyword, Scan, or brute-force vector only.
 * - `'cheap'`     — Local Ollama or small cloud model (Haiku/Flash). < $0.001.
 * - `'expensive'` — Cloud LLM required (Opus/Pro/GPT-4). Use sparingly.
 */
export interface RouteDecision {
  /**
   * The primary search route to take.
   *
   * - `'keyword'` — KeywordEngine only.
   * - `'scan'`    — ScanEngine only.
   * - `'vector'`  — VectorStore cosine search only.
   * - `'hybrid'`  — KeywordEngine + VectorStore, merged via RRF (HybridScorer).
   * - `'agent'`   — Full pipeline including TaskDecomposer and optional LLM calls.
   */
  primaryRoute: 'keyword' | 'scan' | 'vector' | 'hybrid' | 'agent'

  /**
   * Classifier confidence in the `primaryRoute` decision. Range: 0.0–1.0.
   * Values below 0.5 should trigger `LLMRewriter` before routing.
   */
  confidence: number

  /** Structured entities extracted from the raw query by `EntityExtractor`. */
  entities: ExtractedEntity[]

  /**
   * ISO 639-1 language code detected by `LanguageDetector` (e.g. `'en'`, `'vi'`, `'fr'`).
   * Falls back to `'en'` if detection confidence is too low.
   */
  language: string

  /** The intent of the query as classified by `IntentDetector`. */
  intent: IntentType

  /**
   * Whether to generate and use vector embeddings for this query.
   * `false` for pure keyword/filter intents — saves embedding cost.
   */
  shouldUseEmbedding: boolean

  /**
   * Whether to call an `ILLMProvider` for query rewriting or task decomposition.
   * `false` for high-confidence keyword/scan intents — P1 cost-zero guarantee.
   */
  shouldUseLLM: boolean

  /**
   * Estimated cost tier for this route.
   * Used by `AgentRouter` to enforce budget limits and select provider tier.
   */
  estimatedCost: 'free' | 'cheap' | 'expensive'
}

// ─────────────────────────────────────────────────────────────
// Agent Engine Options
// ─────────────────────────────────────────────────────────────

/**
 * Constructor options for `AgentEngine`.
 * All fields are optional — sensible defaults are applied internally.
 */
export interface AgentEngineOptions {
  /**
   * Minimum confidence threshold below which `LLMRewriter` is triggered.
   * Default: `0.5`. Set higher to rewrite more queries, lower to save LLM calls.
   */
  rewriteThreshold?: number

  /**
   * Maximum number of conversation turns `ContextAccumulator` retains.
   * Default: `5`. Older turns are evicted FIFO.
   */
  maxContextTurns?: number

  /**
   * Maximum number of documents `VectorStore` may hold before search degrades.
   * Above this threshold, callers should upgrade to pgvector.
   * Default: `10_000`.
   */
  vectorStoreMaxDocs?: number

  /**
   * Whether to enable result summarization via LLM.
   * Default: `false` (P1 — zero cost by default).
   */
  enableSummarizer?: boolean

  /**
   * Whether to enable "why this result?" explanation generation via LLM.
   * Default: `false` (P1 — zero cost by default).
   */
  enableExplanations?: boolean
}
