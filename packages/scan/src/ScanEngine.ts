/**
 * @kevinsearch/scan — ScanEngine
 * Stream 2: Live Scan. No pre-index. Filters applied in-process via IScanner pipeline.
 *
 * Architecture notes:
 * - index()  → delegate entirely to adapter.insert(). No inverted index, no BM25.
 * - search() → stream all docs from adapter (via cursor if available, else offset batches),
 *              apply IScanner pipeline, paginate matched results.
 * - clear()  → delegates to adapter.clearAll() when available; no-op otherwise
 *              (IDataSource does not mandate clearAll — use a adapter-aware wrapper if needed).
 */

import {
  SearchError,
  type FilterClause,
  type FilterLeaf,
  type IDataSource,
  type IQuery,
  type IResult,
  type ISearchEngine,
  type Pagination,
  type SearchRequest,
} from '@kevinsearch/core'

import { ExistenceScanner } from './scanners/ExistenceScanner.js'
import { JSONPathScanner } from './scanners/JSONPathScanner.js'
import { RangeScanner } from './scanners/RangeScanner.js'
import { resolvePathValue } from './scanners/RangeScanner.js'
import { RegexMatcher } from './matchers/RegexMatcher.js'
import type { IScanner } from './scanners/IScanner.js'
import type { IMatcher } from './matchers/IMatcher.js'

// ─── Internal sentinel — default pagination when caller omits it ──────────────

const DEFAULT_PAGINATION: Pagination = { type: 'offset', page: 0, size: 20 }

/** Batch size used when streaming all documents from the adapter. */
const STREAM_BATCH_SIZE = 500

/** Default safety cap — prevents matches[] from growing unbounded and causing OOM. */
const DEFAULT_MAX_MATCHES = 10_000

// ─── ScanEngineOptions ───────────────────────────────────────────────────────

/**
 * Configuration options for `ScanEngine`.
 *
 * @example
 * ```typescript
 * // Default: cap at 10,000 matches
 * const engine = new ScanEngine(adapter)
 *
 * // High-RAM server: cap at 100,000 matches
 * const engine = new ScanEngine(adapter, { maxMatches: 100_000 })
 *
 * // Unlimited (⚠️ OOM risk on large datasets — only use when total corpus is known to be small)
 * const engine = new ScanEngine(adapter, { maxMatches: Infinity })
 * ```
 */
export interface ScanEngineOptions {
  /**
   * Maximum number of documents accumulated in `matches[]` before the scan
   * loop is stopped. Protects the server from OOM on high-cardinality result sets.
   *
   * When the cap is hit, `result.metadata.matchesCapped` is set to `true` and
   * `result.total` reflects the capped count — NOT the true total.
   *
   * Default: `10_000`.
   * Set to `Infinity` to disable (only safe when the total corpus is bounded).
   */
  maxMatches?: number
}

// ─── Internal scanner implementations (not exported) ─────────────────────────

/**
 * Negates the result of any IScanner. Powers `notExists`, `neq`, `nin`.
 */
class NegateScanner implements IScanner {
  constructor(private readonly inner: IScanner) {}
  scan(doc: Record<string, unknown>): boolean {
    return !this.inner.scan(doc)
  }
}

/**
 * AND / OR / NOT group over a list of IScanner children.
 * Powers `FilterGroup` nodes in the filter AST.
 */
class GroupScanner implements IScanner {
  constructor(
    private readonly children: readonly IScanner[],
    private readonly mode: 'and' | 'or' | 'not',
  ) {}

  scan(doc: Record<string, unknown>): boolean {
    switch (this.mode) {
      case 'and': return this.children.every(s => s.scan(doc))
      case 'or':  return this.children.some(s => s.scan(doc))
      case 'not': return this.children.length > 0 ? !this.children[0]!.scan(doc) : true
    }
  }
}

/**
 * Direct value equality at a dot-notation path.
 * Powers `eq` for all value types (string, number, boolean, null, …).
 * Array fan-out: returns true if ANY element equals the expected value.
 */
class ValueScanner implements IScanner {
  private readonly segments: readonly string[]
  constructor(path: string, private readonly expected: unknown) {
    this.segments = path.split('.')
  }
  scan(doc: Record<string, unknown>): boolean {
    const v = resolvePathValue(doc as unknown, this.segments, 0)
    return this.#check(v)
  }
  #check(v: unknown): boolean {
    if (Array.isArray(v)) return v.some(el => this.#check(el))
    return v === this.expected
  }
}

/**
 * Array-membership check at a dot-notation path.
 * Powers `in` / `nin` (via NegateScanner).
 */
class InScanner implements IScanner {
  private readonly segments: readonly string[]
  constructor(path: string, private readonly values: readonly unknown[]) {
    this.segments = path.split('.')
  }
  scan(doc: Record<string, unknown>): boolean {
    const v = resolvePathValue(doc as unknown, this.segments, 0)
    return this.#check(v)
  }
  #check(v: unknown): boolean {
    if (Array.isArray(v)) return v.some(el => this.#check(el))
    return this.values.includes(v)
  }
}

/**
 * Numeric / Date range comparison with exclusive operator semantics.
 * Powers `gt`, `gte`, `lt`, `lte` — unlike RangeScanner which is always inclusive [min, max].
 * Array fan-out: returns true if ANY element satisfies the condition.
 */
class RangeOpScanner implements IScanner {
  private readonly segments: readonly string[]
  constructor(
    path: string,
    private readonly op: 'gt' | 'gte' | 'lt' | 'lte',
    private readonly threshold: number,
  ) {
    this.segments = path.split('.')
  }

  scan(doc: Record<string, unknown>): boolean {
    const v = resolvePathValue(doc as unknown, this.segments, 0)
    return this.#check(v)
  }

  #check(v: unknown): boolean {
    if (Array.isArray(v)) return v.some(el => this.#check(el))
    let num: number
    if (typeof v === 'number') {
      num = v
    } else if (v instanceof Date) {
      num = v.getTime()
    } else {
      return false
    }
    switch (this.op) {
      case 'gt':  return num > this.threshold
      case 'gte': return num >= this.threshold
      case 'lt':  return num < this.threshold
      case 'lte': return num <= this.threshold
    }
  }
}

// ─── FilterClause → IScanner compiler ────────────────────────────────────────

/**
 * Compiles a `FilterClause` AST node into an `IScanner` instance.
 * Supports all 15 FilterOperators defined in core:
 * eq neq gt gte lt lte in nin exists notExists contains startsWith endsWith regex jsonpath
 */
function buildScanner(clause: FilterClause): IScanner {
  if (clause.type !== 'leaf') {
    // FilterGroup
    const children = clause.children.map(buildScanner)
    return new GroupScanner(children, clause.type)
  }
  return buildLeafScanner(clause)
}

function buildLeafScanner(leaf: FilterLeaf): IScanner {
  const { field, operator, value } = leaf

  switch (operator) {
    // ── Existence ────────────────────────────────────────────
    case 'exists':
      return new ExistenceScanner(field)

    case 'notExists':
      return new NegateScanner(new ExistenceScanner(field))

    // ── Equality ─────────────────────────────────────────────
    case 'eq':
      return new ValueScanner(field, value)

    case 'neq':
      return new NegateScanner(new ValueScanner(field, value))

    // ── Membership ────────────────────────────────────────────
    case 'in': {
      const vals = Array.isArray(value) ? value : [value]
      return new InScanner(field, vals)
    }

    case 'nin': {
      const vals = Array.isArray(value) ? value : [value]
      return new NegateScanner(new InScanner(field, vals))
    }

    // ── Numeric / Date range ──────────────────────────────────
    case 'gt':
      return new RangeOpScanner(field, 'gt', coerceThreshold(value, field, operator))

    case 'gte':
      return new RangeOpScanner(field, 'gte', coerceThreshold(value, field, operator))

    case 'lt':
      return new RangeOpScanner(field, 'lt', coerceThreshold(value, field, operator))

    case 'lte':
      return new RangeOpScanner(field, 'lte', coerceThreshold(value, field, operator))

    // ── String pattern matching ───────────────────────────────
    case 'contains': {
      const needle = String(value ?? '')
      const m: IMatcher = { match: (text: string) => text.includes(needle) }
      return new JSONPathScanner(field, m)
    }

    case 'startsWith': {
      const prefix = String(value ?? '')
      const m: IMatcher = { match: (text: string) => text.startsWith(prefix) }
      return new JSONPathScanner(field, m)
    }

    case 'endsWith': {
      const suffix = String(value ?? '')
      const m: IMatcher = { match: (text: string) => text.endsWith(suffix) }
      return new JSONPathScanner(field, m)
    }

    case 'regex':
      return new JSONPathScanner(field, new RegexMatcher(String(value ?? '')))

    // ── JSONPath: value must be a pre-built IMatcher instance ─
    case 'jsonpath':
      if (isIMatcher(value)) return new JSONPathScanner(field, value)
      throw new SearchError(
        `FilterLeaf 'jsonpath' operator: 'value' must be an IMatcher instance. ` +
        `Got: ${typeof value}. Use JSONPathScanner directly or pass an IMatcher.`,
        'INVALID_FILTER',
        { field, value },
      )

    default: {
      // Exhaustiveness guard — TypeScript will error here if a new operator is added
      // to FilterOperator without updating this switch.
      const _never: never = operator
      throw new SearchError(
        `Unsupported FilterOperator: '${String(_never)}'`,
        'INVALID_FILTER',
        { field, operator },
      )
    }
  }
}

function coerceThreshold(value: unknown, field: string, op: string): number {
  if (typeof value === 'number') return value
  if (value instanceof Date) return value.getTime()
  throw new SearchError(
    `FilterLeaf '${op}' on field '${field}': value must be a number or Date. Got: ${typeof value}`,
    'INVALID_FILTER',
    { field, op, value },
  )
}

function isIMatcher(v: unknown): v is IMatcher {
  return (
    v !== null &&
    typeof v === 'object' &&
    'match' in v &&
    typeof (v as Record<string, unknown>)['match'] === 'function'
  )
}

// ─── Cursor detection ─────────────────────────────────────────────────────────

/**
 * Adapter augmentation — adapters can optionally expose a `cursor()` generator
 * that yields document batches efficiently (e.g. SQLiteAdapter).
 * ScanEngine detects this at runtime and prefers it over offset batching.
 *
 * The generator signature matches SQLiteAdapter's and PostgresAdapter's implementation:
 *   cursor(batchSize: number, afterId?: string): AsyncGenerator<T[], void, unknown>
 */
interface ICursorAdapter<T> {
  cursor(batchSize: number, afterId?: string): AsyncIterable<T[]> | Iterable<T[]>
}

function hasCursor<T>(adapter: IDataSource<T>): adapter is IDataSource<T> & ICursorAdapter<T> {
  return typeof (adapter as Partial<ICursorAdapter<T>>).cursor === 'function'
}

// ─── Cursor pagination helpers ────────────────────────────────────────────────

function encodeCursor(offset: number): string {
  return `offset_${offset}`
}

function decodeCursor(cursor: string): number {
  try {
    const m = /^offset_(\d+)$/.exec(cursor)
    return m !== null ? parseInt(m[1] as string, 10) : 0
  } catch {
    return 0
  }
}

// ─── SearchRequest normalizer ─────────────────────────────────────────────────

function normalizeRequest(req: SearchRequest): IQuery {
  if (typeof req === 'string') {
    return { raw: req, pagination: DEFAULT_PAGINATION }
  }
  return {
    ...req,
    pagination: req.pagination ?? DEFAULT_PAGINATION,
  }
}

// ─── ScanEngine ───────────────────────────────────────────────────────────────

/**
 * Stream 2 — Live Scan Engine.
 *
 * ### How it works
 * 1. `index()` delegates to `adapter.insert()` — no pre-built index.
 * 2. `search()` streams all documents from the adapter in batches,
 *    applies an `IScanner` pipeline compiled from `query.filters`,
 *    then paginates the accumulated matches.
 *
 * ### Memory safety
 * When the adapter exposes a `cursor()` generator (e.g. SQLiteAdapter),
 * documents are streamed in configurable batches (`STREAM_BATCH_SIZE = 500`)
 * and never fully loaded into memory. The only in-memory allocation is the
 * final matched-result set, which is bounded by the number of docs that
 * pass the scanner filters.
 *
 * For worst-case (all docs match), consider using cursor pagination with
 * a tight `size` and processing results page-by-page.
 *
 * ### OOM Safety Cap
 * `maxMatches` (default `10_000`) bounds the size of the in-memory match buffer.
 * When the cap is reached the scan loop stops immediately and
 * `metadata.matchesCapped` is set to `true`. Raise the cap via
 * `new ScanEngine(adapter, { maxMatches: 100_000 })` if your server has
 * sufficient RAM and you need broader result sets.
 *
 * ### Pagination
 * - **Offset**: `{ type: 'offset', page: N, size: K }` — skip `N*K` matches, return next `K`.
 * - **Cursor**: `{ type: 'cursor', cursor: <opaque>, size: K }` — opaque cursor encodes
 *   an index into the matched result set. Produce the next cursor from `result.pagination`.
 *
 * @example
 * ```typescript
 * const adapter = new SQLiteAdapter('./data.db')
 * const engine = new ScanEngine(adapter)
 * await engine.index(myDocs)
 * const result = await engine.search({
 *   raw: '',
 *   filters: [{ type: 'leaf', field: 'status', operator: 'eq', value: 'active' }],
 *   pagination: { type: 'offset', page: 0, size: 20 },
 * })
 * ```
 */
export class ScanEngine<T extends object = Record<string, unknown>>
  implements ISearchEngine<T>
{
  private readonly maxMatches: number

  constructor(
    private readonly adapter: IDataSource<T>,
    options?: ScanEngineOptions,
  ) {
    this.maxMatches = options?.maxMatches ?? DEFAULT_MAX_MATCHES
  }

  // ── ISearchEngine ────────────────────────────────────────────────────────────

  async index(docs: T[]): Promise<void> {
    await this.adapter.insert(docs)
  }

  async search(req: SearchRequest): Promise<IResult<T>> {
    const start = Date.now()
    const query = normalizeRequest(req)

    // Build root IScanner from filter tree (AND over all root filters)
    const rootScanner: IScanner | null =
      query.filters && query.filters.length > 0
        ? buildScanner({ type: 'and', children: query.filters })
        : null

    // Stream all documents, apply scanner, collect matches
    // Safety cap: stop accumulating when matches.length reaches maxMatches to prevent OOM.
    let matchesCapped = false
    const matches: T[] = []
    for await (const doc of this.#streamAllDocs()) {
      if (rootScanner === null || rootScanner.scan(doc as Record<string, unknown>)) {
        matches.push(doc)
        if (matches.length >= this.maxMatches) {
          matchesCapped = true
          break // Stop the conveyor belt — protect server RAM
        }
      }
    }

    const total = matches.length

    // Apply client-requested pagination on the matched result set
    const { page: pagedHits, nextCursor } = this.#slicePage(matches, query.pagination)

    const resultPagination: Pagination =
      nextCursor !== undefined
        ? { type: 'cursor', cursor: nextCursor, size: query.pagination.size }
        : query.pagination

    return {
      hits: pagedHits.map(doc => ({ doc, score: 1 })),
      total,
      pagination: resultPagination,
      metadata: { stream: 2, took: Date.now() - start, matchesCapped },
    }
  }

  /**
   * Clears all documents from the adapter.
   *
   * Delegates to `adapter.clearAll()` when the adapter exposes it
   * (e.g. SQLiteAdapter). If the adapter does not implement `clearAll`,
   * this is a documented no-op — consumers should recreate the adapter
   * or use `adapter.delete(ids)` directly.
   */
  async clear(): Promise<void> {
    const extended = this.adapter as { clearAll?: () => Promise<void> }
    if (typeof extended.clearAll === 'function') {
      await extended.clearAll()
    }
  }

  // ── Private helpers ───────────────────────────────────────────────────────────

  /**
   * Streams every document from the adapter without loading all into RAM.
   *
   * Prefers adapter's built-in `cursor()` generator when present
   * (SQLiteAdapter / PostgresAdapter in future). Falls back to offset batching
   * for adapters that only implement the base `IDataSource.search()`.
   */
  async *#streamAllDocs(): AsyncGenerator<T> {
    if (hasCursor(this.adapter)) {
      // Cursor-based streaming — zero full-load, O(1) memory per batch
      // Uses `for await` to support both sync (SQLite) and async (Postgres) generators.
      for await (const batch of this.adapter.cursor(STREAM_BATCH_SIZE)) {
        for (const doc of batch) yield doc
      }
    } else {
      // Offset-based fallback — load one page at a time
      let page = 0
      while (true) {
        const { docs } = await this.adapter.search({
          pagination: { type: 'offset', page, size: STREAM_BATCH_SIZE },
        })
        for (const doc of docs) yield doc
        if (docs.length < STREAM_BATCH_SIZE) break
        page++
      }
    }
  }

  /**
   * Slices the matched result array for the requested pagination window.
   *
   * For cursor pagination, the cursor is a base64-encoded offset into
   * the matched set — opaque to callers, stable only within a single query
   * execution (dataset changes will shift results).
   */
  #slicePage(
    matches: T[],
    pagination: Pagination,
  ): { page: T[]; nextCursor?: string } {
    let start: number

    if (pagination.type === 'offset') {
      start = pagination.page * pagination.size
    } else {
      start = decodeCursor(pagination.cursor)
    }

    const end = start + pagination.size
    const page = matches.slice(start, end)

    // Produce next cursor only if there are more results beyond this page
    if (pagination.type === 'cursor' && end < matches.length) {
      return { page, nextCursor: encodeCursor(end) }
    }

    return { page }
  }
}
