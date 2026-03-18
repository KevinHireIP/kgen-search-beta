/**
 * @kevinsearch/adapter-postgres — PostgresAdapter
 * Phase 2 adapter. Server-backed storage via `pg` (async Pool API).
 *
 * Scale target: 1M – 100M documents (see CTX-02 Scale Mapping).
 * For ≤1M docs use SQLiteAdapter. For vector search add pgvector (Phase 3).
 *
 * ### Storage schema
 * ```sql
 * CREATE TABLE IF NOT EXISTS documents (
 *   id   TEXT PRIMARY KEY,
 *   data JSONB NOT NULL
 * )
 * ```
 *
 * ### Key design decisions
 * - **Async Pool API** — `pg.Pool` manages connection pooling; all operations are async.
 * - **Upsert** — `INSERT ... ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`
 * - **Cursor streaming** — `cursor()` is an `AsyncGenerator` using keyset pagination
 *   (`WHERE id > $1 ORDER BY id ASC LIMIT $2`). NO OFFSET.
 * - **JSONB column** — native JSON operators available for future index-push-down.
 * - **No filter evaluation in search()** — ScanEngine applies IScanner filters;
 *   PostgresAdapter's search() returns raw paginated data.
 */

import type { Pool, PoolConfig, PoolClient } from 'pg'
import {
  SearchError,
  type FilterClause,
  type IDataSource,
  type Pagination,
  type RawResult,
  type SearchQuery,
} from '@kevinsearch/core'

// ─── pg Pool factory ─────────────────────────────────────────────────────────
// We accept a pre-built Pool instance OR a PoolConfig to create one.
// This avoids a hard `import pg from 'pg'` at module level — callers provide
// their own Pool, keeping `pg` as a peer dependency.

export interface PostgresAdapterOptions {
  /** Pre-built pg Pool instance. Takes priority over `poolConfig`. */
  pool?: Pool
  /** pg PoolConfig — used to create a new Pool when `pool` is not provided. */
  poolConfig?: PoolConfig
  /** Property name used as the document's unique key. Default: `'id'`. */
  idField?: string
  /** PostgreSQL table name. Default: `'documents'`. */
  tableName?: string
}

// ─── PostgresAdapter ──────────────────────────────────────────────────────────

/**
 * PostgreSQL-backed storage adapter for `@kevinsearch`.
 *
 * @example
 * ```typescript
 * import { Pool } from 'pg'
 * import { PostgresAdapter } from '@kevinsearch/adapter-postgres'
 *
 * const pool = new Pool({ connectionString: process.env.DATABASE_URL })
 * const adapter = new PostgresAdapter({ pool })
 * await adapter.ensureTable()
 * await adapter.insert([{ id: '1', title: 'Hello', status: 'active' }])
 * ```
 *
 * @example With ScanEngine:
 * ```typescript
 * const adapter = new PostgresAdapter({ pool })
 * await adapter.ensureTable()
 * const engine = new ScanEngine(adapter)
 * const result = await engine.search({
 *   raw: '',
 *   filters: [{ type: 'leaf', field: 'status', operator: 'eq', value: 'active' }],
 *   pagination: { type: 'offset', page: 0, size: 20 },
 * })
 * ```
 */
export class PostgresAdapter<T extends object = Record<string, unknown>>
  implements IDataSource<T>
{
  private readonly pool: Pool
  private readonly idField: string
  private readonly tableName: string

  constructor(options: PostgresAdapterOptions) {
    if (options.pool) {
      this.pool = options.pool
    } else if (options.poolConfig) {
      // Lazy-require pg so it stays a peer dep — never imported at module top level
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { Pool: PgPool } = require('pg') as typeof import('pg')
      this.pool = new PgPool(options.poolConfig)
    } else {
      throw new SearchError(
        'PostgresAdapter: either `pool` or `poolConfig` must be provided.',
        'ADAPTER_ERROR',
      )
    }
    this.idField = options.idField ?? 'id'
    this.tableName = options.tableName ?? 'documents'
    // Guard against SQL injection via a caller-supplied table name.
    // Only allow valid PostgreSQL identifier syntax: starts with letter or _,
    // followed by letters, digits, or _. Rejects spaces, semicolons, quotes, etc.
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(this.tableName)) {
      throw new SearchError(
        `PostgresAdapter: invalid tableName '${this.tableName}'. ` +
        `Only letters, digits, and underscores are allowed (cannot start with a digit).`,
        'ADAPTER_ERROR',
      )
    }
  }

  // ── Schema setup ─────────────────────────────────────────────────────────────

  /**
   * Creates the documents table and index if they don't exist.
   * Call once on application startup.
   */
  async ensureTable(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS ${this.tableName} (
        id   TEXT PRIMARY KEY,
        data JSONB NOT NULL
      )
    `)
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_${this.tableName}_id
      ON ${this.tableName} (id ASC)
    `)
  }

  // ── IDataSource ──────────────────────────────────────────────────────────────

  /**
   * Inserts (or updates) all documents in a single transaction.
   *
   * Uses `INSERT ... ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`
   * (upsert) to handle both new and existing documents atomically.
   */
  async insert(docs: T[]): Promise<void> {
    if (docs.length === 0) return

    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      for (const doc of docs) {
        const id = this.#extractId(doc)
        await client.query(
          `INSERT INTO ${this.tableName} (id, data) VALUES ($1, $2)
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
          [id, JSON.stringify(doc)],
        )
      }
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw new SearchError(
        `PostgresAdapter.insert: transaction failed — ${err instanceof Error ? err.message : String(err)}`,
        'ADAPTER_ERROR',
        { docCount: docs.length },
      )
    } finally {
      client.release()
    }
  }

  /**
   * Deletes documents by their IDs in a single transaction.
   */
  async delete(ids: string[]): Promise<void> {
    if (ids.length === 0) return

    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      for (const id of ids) {
        await client.query(`DELETE FROM ${this.tableName} WHERE id = $1`, [id])
      }
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw new SearchError(
        `PostgresAdapter.delete: transaction failed — ${err instanceof Error ? err.message : String(err)}`,
        'ADAPTER_ERROR',
        { idCount: ids.length },
      )
    } finally {
      client.release()
    }
  }

  /**
   * Returns a page of raw documents using LIMIT/OFFSET pagination.
   *
   * **Filters are NOT evaluated** — this returns raw data only.
   * Use `ScanEngine` + `IScanner` pipeline for filtered search.
   * Use `cursor()` for memory-safe full-collection streaming.
   */
  async search(query: SearchQuery): Promise<RawResult<T>> {
    const { limit, offset } = paginationToSql(query.pagination)
    const { rows } = await this.pool.query<{ id: string; data: unknown }>(
      `SELECT id, data FROM ${this.tableName} ORDER BY id ASC LIMIT $1 OFFSET $2`,
      [limit, offset],
    )
    const docs = rows.map(row => this.#parseRow(row))
    const total = await this.#countAll()
    return { docs, total }
  }

  /**
   * Returns the total document count.
   * Complex JS-level filters are NOT evaluated — use ScanEngine for that.
   */
  async count(filter?: FilterClause): Promise<number> {
    void filter
    return this.#countAll()
  }

  // ── Extension methods (not on IDataSource) ───────────────────────────────────

  /**
   * Deletes ALL documents from the table.
   * Called by `ScanEngine.clear()` when it detects this adapter.
   */
  async clearAll(): Promise<void> {
    await this.pool.query(`DELETE FROM ${this.tableName}`)
  }

  /**
   * Cursor-based async streaming generator — the primary API for memory-safe
   * full-collection iteration used by `ScanEngine`.
   *
   * ### Algorithm: Keyset pagination (NO OFFSET)
   * ```sql
   * SELECT id, data FROM documents
   * WHERE id > $1 ORDER BY id ASC LIMIT $2
   * ```
   *
   * @param batchSize  Number of documents per yielded batch. Default: 500.
   * @param afterId    Resume cursor — start after this document ID. Default: `''`.
   */
  async *cursor(batchSize = 500, afterId = ''): AsyncGenerator<T[], void, unknown> {
    let lastId = afterId
    while (true) {
      const { rows } = await this.pool.query<{ id: string; data: unknown }>(
        `SELECT id, data FROM ${this.tableName} WHERE id > $1 ORDER BY id ASC LIMIT $2`,
        [lastId, batchSize],
      )
      if (rows.length === 0) break
      yield rows.map(row => this.#parseRow(row))
      if (rows.length < batchSize) break
      const lastRow = rows[rows.length - 1]
      lastId = lastRow!.id
    }
  }

  /**
   * Ends the connection pool. Call on application shutdown.
   */
  async close(): Promise<void> {
    await this.pool.end()
  }

  // ── Private ───────────────────────────────────────────────────────────────────

  #extractId(doc: T): string {
    const record = doc as Record<string, unknown>
    const id = record[this.idField]
    if (typeof id === 'string' && id.length > 0) return id
    if (typeof id === 'number') return String(id)
    throw new SearchError(
      `PostgresAdapter: document is missing a valid '${this.idField}' field ` +
      `(expected non-empty string or number). Got: ${typeof id}`,
      'ADAPTER_ERROR',
      { idField: this.idField, actualValue: id as unknown },
    )
  }

  #parseRow(row: { id: string; data: unknown }): T {
    // pg returns JSONB as parsed object already
    if (row.data !== null && typeof row.data === 'object') {
      return row.data as T
    }
    // Fallback: if data comes as string (shouldn't with JSONB, but defensive)
    if (typeof row.data === 'string') {
      try {
        return JSON.parse(row.data) as T
      } catch {
        throw new SearchError(
          `PostgresAdapter: failed to parse stored JSON for id='${row.id}'`,
          'ADAPTER_ERROR',
          { id: row.id },
        )
      }
    }
    throw new SearchError(
      `PostgresAdapter: unexpected data type for id='${row.id}': ${typeof row.data}`,
      'ADAPTER_ERROR',
      { id: row.id },
    )
  }

  async #countAll(): Promise<number> {
    const { rows } = await this.pool.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM ${this.tableName}`,
    )
    return parseInt(rows[0]!.cnt, 10)
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function paginationToSql(pagination: Pagination): { limit: number; offset: number } {
  if (pagination.type === 'offset') {
    return { limit: pagination.size, offset: pagination.page * pagination.size }
  }
  // Cursor pagination via search() falls back to offset-0
  return { limit: pagination.size, offset: 0 }
}
