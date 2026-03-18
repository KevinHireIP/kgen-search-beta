/**
 * @kevinsearch/core — Pure TypeScript contracts. ZERO runtime dependencies.
 *
 * G1 — SearchOptions + ResultMetadata: typed core fields + open escape hatch
 * G2 — FilterClause: AST-based (FilterLeaf | FilterGroup), 11 operators
 * G3 — Pagination: discriminated union — adapters switch on `type`, never duck-type
 * G4 — ISchemaMap: FieldType includes 'vector' for Phase 3 (ignored by S1/S2)
 */

// ─────────────────────────────────────────────────────────────
// G3 — Pagination (discriminated union)
// ─────────────────────────────────────────────────────────────

/** Offset-based pagination — InMemoryAdapter / small SQLite (<10K docs). */
export type OffsetPagination = { type: 'offset'; page: number; size: number }

/** Cursor-based pagination — PostgresAdapter / large or real-time datasets. */
export type CursorPagination = { type: 'cursor'; cursor: string; size: number }

/** Discriminated union — adapters switch on `type`, never duck-type. */
export type Pagination = OffsetPagination | CursorPagination

// ─────────────────────────────────────────────────────────────
// G2 — FilterClause (AST)
// ─────────────────────────────────────────────────────────────

/**
 * Operators covering all three streams:
 * eq/neq/in/nin        → Stream 1 (keyword)
 * gt/gte/lt/lte        → RangeScanner (Stream 2)
 * exists/notExists     → ExistenceScanner (Stream 2)
 * regex                → RegexMatcher (Stream 2) ⚠️ ReDoS guard MANDATORY in implementations
 * jsonpath             → JSONPathScanner (Stream 2)
 * contains/startsWith/endsWith → pattern matchers (Stream 1 + 2)
 */
export type FilterOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'nin'
  | 'exists'
  | 'notExists'
  | 'contains'
  | 'startsWith'
  | 'endsWith'
  | 'regex'
  | 'jsonpath'

/** Leaf node — a single field comparison. `value` is omitted for exists/notExists. */
export interface FilterLeaf {
  type: 'leaf'
  field: string
  operator: FilterOperator
  value?: unknown
}

/** Group node — boolean combinator. Supports arbitrary nesting. */
export interface FilterGroup {
  type: 'and' | 'or' | 'not'
  children: FilterClause[]
}

/** Discriminated union — the full filter AST. */
export type FilterClause = FilterLeaf | FilterGroup

// ─────────────────────────────────────────────────────────────
// G1 — SearchOptions (typed core + open escape hatch)
// ─────────────────────────────────────────────────────────────

/**
 * Intersection with Record<string, unknown> is intentional:
 * - All typed props are assignable to `unknown` (top type) — no TS strict conflict.
 * - New stream-specific options can be passed without modifying this type (P4: interface stability).
 * - S1/S2 implementations MUST silently ignore unknown keys — no runtime errors.
 */
export type SearchOptions = {
  // Stream 1 — Keyword
  fuzzy?: boolean
  stemming?: boolean
  /** Field-level boost multipliers, e.g. { title: 3, body: 1 } */
  boost?: Record<string, number>
  highlight?: boolean

  // Stream 2 — Scan
  scanMode?: 'strict' | 'fuzzy' | 'regex'
  maxScanDepth?: number

  // Stream 3 — Agent (P1: costs nothing in S1/S2 — fields silently ignored at runtime)
  llmConfig?: {
    model?: string
    temperature?: number
    maxTokens?: number
    systemPrompt?: string
  }
  embeddingConfig?: {
    model?: string
    dimensions?: number
    similarity?: 'cosine' | 'euclidean' | 'dot_product'
  }
} & Record<string, unknown>

// ─────────────────────────────────────────────────────────────
// G4 — ISchemaMap (extensible field types + vector)
// ─────────────────────────────────────────────────────────────

/**
 * 'vector' is reserved for Phase 3 (AI stream).
 * S1/S2 implementations MUST silently skip fields with type: 'vector'.
 */
export type FieldType =
  | 'text'
  | 'keyword'
  | 'number'
  | 'date'
  | 'boolean'
  | 'json'
  | 'vector'

export interface FieldSchema {
  type: FieldType
  /** Default: true for 'text', false for all others. */
  searchable?: boolean
  /** Can this field appear in a FilterClause.field? */
  filterable?: boolean
  sortable?: boolean
  /** Stream 1 BM25 ranking weight multiplier. */
  boost?: number
  /** 'vector' type only — silently ignored by S1/S2. */
  dimensions?: number
  similarity?: 'cosine' | 'euclidean' | 'dot_product'
}

export type ISchemaMap = Record<string, FieldSchema>

// ─────────────────────────────────────────────────────────────
// Pipeline
// ─────────────────────────────────────────────────────────────

export interface IPipelineStep<Ctx> {
  name: string
  execute(ctx: Ctx): Promise<Ctx>
}

// ─────────────────────────────────────────────────────────────
// Query + Result (core engine contract)
// ─────────────────────────────────────────────────────────────

/** Internal parsed representation — each stream defines its own concrete type. */
export interface ParsedQuery {
  terms?: string[]
  ast?: Record<string, unknown>
}

/**
 * Full structured query object. `pagination` is always required here;
 * use `SearchRequest` at the engine boundary if you want pagination to be optional.
 *
 * @example
 * ```typescript
 * const query: IQuery = {
 *   raw: 'react developer',
 *   pagination: { type: 'offset', page: 0, size: 20 },
 *   filters: [{ type: 'leaf', field: 'status', operator: 'eq', value: 'active' }],
 *   options: { fuzzy: true, highlight: true },
 * };
 * ```
 */
export interface IQuery {
  /** Exactly what the user typed — preserved verbatim. */
  raw: string
  parsed?: ParsedQuery
  /** G2: Full AST filter tree. S1 supports leaf eq/in; S2/S3 support all operators. */
  filters?: FilterClause[]
  /** G3: Discriminated union — InMemory/SQLite use 'offset', Postgres uses 'cursor'. */
  pagination: Pagination
  /** G4: Field type map — tells the engine which fields to search/filter/vector-search. */
  schema?: ISchemaMap
  /** G1: Typed core options + open escape hatch for stream-specific parameters. */
  options?: SearchOptions
}

/** A single search result with its relevance score and optional highlight snippets. */
export interface Hit<T> {
  doc: T
  /** Always >= 0. */
  score: number
  /** field → array of matched snippets with <mark> tags. */
  highlights?: Record<string, string[]>
}

export interface FacetBucket {
  value: string | number
  count: number
}

export type FacetMap = Record<string, FacetBucket[]>

/**
 * G1: Intersection type — typed core metadata + open escape hatch.
 * S3-specific fields (llmExplanation, embeddingModel) are undefined in S1/S2.
 */
export type ResultMetadata = {
  stream: 1 | 2 | 3
  /** Wall-clock ms from query receipt to result return. Always >= 0. */
  took: number
  indexSize?: number
  /** Stream 3 only — LLM-generated explanation of why these results match. */
  llmExplanation?: string
  /** Stream 3 only — embedding model used for vector search. */
  embeddingModel?: string
} & Record<string, unknown>

/**
 * Search result returned by all stream engines.
 *
 * @example
 * ```typescript
 * const result: IResult<MyDoc> = {
 *   hits: [{ doc: myDoc, score: 1.5, highlights: { title: ['<mark>React</mark> Developer'] } }],
 *   total: 42,
 *   pagination: { type: 'offset', page: 0, size: 20 },
 *   metadata: { stream: 1, took: 12 },
 * };
 * ```
 */
export interface IResult<T> {
  hits: Hit<T>[]
  total: number
  facets?: FacetMap
  /** Echoes back the pagination strategy actually used. */
  pagination: Pagination
  metadata: ResultMetadata
}

// ─────────────────────────────────────────────────────────────
// ISearchEngine — primary public interface
// ─────────────────────────────────────────────────────────────

/**
 * Developer-friendly search input — accepted by `ISearchEngine.search()`.
 * A plain string is normalized to `{ raw: theString }` by the engine.
 * When `pagination` is omitted the engine applies a default (typically offset page 0, size 20).
 *
 * @example
 * ```typescript
 * // Simple string search
 * await engine.search('hello world');
 *
 * // Structured query without pagination (engine uses default)
 * await engine.search({ raw: 'hello', options: { fuzzy: true } });
 *
 * // Full IQuery with explicit pagination
 * await engine.search({ raw: 'hello', pagination: { type: 'offset', page: 0, size: 10 } });
 * ```
 */
export type SearchRequest =
  | string
  | (Omit<IQuery, 'pagination'> & { pagination?: Pagination })

/**
 * Primary search engine interface — implemented by KeywordEngine, ScanEngine, AgentEngine.
 *
 * @example
 * ```typescript
 * const engine: ISearchEngine<MyDoc> = createSearchEngine();
 * await engine.index(documents);
 * const results = await engine.search('hello world');
 * console.log(results.hits);
 * ```
 */
export interface ISearchEngine<T> {
  index(docs: T[]): Promise<void>
  search(req: SearchRequest): Promise<IResult<T>>
  clear(): Promise<void>
}

// ─────────────────────────────────────────────────────────────
// IDataSource — adapter contract (core defines, adapters implement)
// ─────────────────────────────────────────────────────────────

export interface SearchQuery {
  filters?: FilterClause[]
  pagination: Pagination
  schema?: ISchemaMap
}

export interface RawResult<T> {
  docs: T[]
  total: number
}

/**
 * Storage adapter contract — implemented by InMemoryAdapter, SQLiteAdapter, PostgresAdapter.
 * Core defines this interface; each adapter package provides the implementation.
 *
 * @example
 * ```typescript
 * const adapter: IDataSource<MyDoc> = new InMemoryAdapter();
 * await adapter.insert([{ id: '1', title: 'Hello' }]);
 * const raw = await adapter.search({ pagination: { type: 'offset', page: 0, size: 10 } });
 * console.log(raw.docs);
 * ```
 */
export interface IDataSource<T> {
  insert(docs: T[]): Promise<void>
  delete(ids: string[]): Promise<void>
  search(query: SearchQuery): Promise<RawResult<T>>
  count(filter?: FilterClause): Promise<number>
}

// ─────────────────────────────────────────────────────────────
// LLM + Embedding provider interfaces
// Defined in core — implemented in @kevinsearch/agent (P3: ZERO cost in core)
// ─────────────────────────────────────────────────────────────

export interface Tool {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface FunctionCallResult {
  tool: string
  arguments: Record<string, unknown>
}

export interface LLMOptions {
  temperature?: number
  maxTokens?: number
  topP?: number
}

export type LLMRole = 'system' | 'user' | 'assistant'

export interface LLMMessage {
  role: LLMRole
  content: string
}

export interface ILLMProvider {
  complete(messages: LLMMessage[], options?: LLMOptions): Promise<string>
  stream(messages: LLMMessage[], options?: LLMOptions): AsyncIterable<string>
  functionCall(
    messages: LLMMessage[],
    tools: Tool[],
    opts?: LLMOptions,
  ): Promise<FunctionCallResult>
  readonly modelName: string
  readonly provider: 'claude' | 'gemini' | 'openai' | 'ollama' | 'custom'
}

export interface IEmbeddingProvider {
  embed(text: string): Promise<number[]>
  embedBatch(texts: string[]): Promise<number[][]>
  readonly dimensions: number
  readonly provider: string
}
