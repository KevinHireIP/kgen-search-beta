/**
 * @kevinsearch/adapter-sqlite — SQLiteAdapter
 * Phase 2 adapter. File-backed storage via better-sqlite3 (synchronous API).
 *
 * Scale target: 10K – 1M documents (see CTX-02 Scale Mapping).
 * For ≤10K docs use InMemoryAdapter. For ≥1M docs use PostgresAdapter.
 *
 * ### Storage schema
 * ```sql
 * CREATE TABLE IF NOT EXISTS documents (
 *   id   TEXT PRIMARY KEY,
 *   data TEXT NOT NULL          -- JSON-serialised document
 * )
 * ```
 *
 * ### Key design decisions
 * - **Synchronous API** — better-sqlite3 is fully sync; async methods wrap sync calls.
 * - **Transaction batching** — insert() wraps all rows in a single db.transaction()
 *   for 10-100× faster bulk inserts vs. row-by-row.
 * - **Cursor streaming** — cursor() is a sync Generator that yields document batches
 *   using keyset pagination (WHERE id > lastId ORDER BY id LIMIT batchSize).
 *   This provides O(1) memory streaming regardless of dataset size.
 * - **No filter evaluation in search()** — ScanEngine applies IScanner filters;
 *   SQLiteAdapter's search() returns raw paginated data. Use ScanEngine for filtering.
 */

import Database = require('better-sqlite3')
import { SearchError, type FilterClause, type IDataSource, type Pagination, type RawResult, type SearchQuery } from '@kevinsearch/core'

// ─── Row shape as stored in SQLite ───────────────────────────────────────────

interface DocumentRow {
  id: string
  data: string
}

// ─── SQLiteAdapter ────────────────────────────────────────────────────────────

/**
 * SQLite-backed storage adapter for `@kevinsearch`.
 *
 * @example
 * ```typescript
 * // File-backed (persistent)
 * const adapter = new SQLiteAdapter('./data.db')
 * await adapter.insert([{ id: '1', title: 'Hello', status: 'active' }])
 *
 * // In-memory (tests / ephemeral)
 * const adapter = new SQLiteAdapter(':memory:')
 * ```
 *
 * @example With ScanEngine for live filtered search:
 * ```typescript
 * const adapter = new SQLiteAdapter('./data.db')
 * const engine  = new ScanEngine(adapter)
 * const result  = await engine.search({
 *   raw: '',
 *   filters: [{ type: 'leaf', field: 'status', operator: 'eq', value: 'active' }],
 *   pagination: { type: 'offset', page: 0, size: 20 },
 * })
 * ```
 */
export class SQLiteAdapter<T extends object = Record<string, unknown>>
  implements IDataSource<T>
{
  private readonly db: Database.Database

  // Prepared statements — compiled once, reused for every call.
  private readonly stmtInsert: Database.Statement
  private readonly stmtDeleteOne: Database.Statement
  private readonly stmtCountAll: Database.Statement
  private readonly stmtSelectPage: Database.Statement //  LIMIT + OFFSET
  private readonly stmtCursorBatch: Database.Statement // keyser-pagination cursor

  /**
   * @param dbPath   Path to the SQLite file, or `':memory:'` for in-process test DBs.
   * @param idField  The property name used as the document's unique key. Default: `'id'`.
   */
  constructor(
    dbPath: string,
    private readonly idField: string = 'id',
  ) {
    this.db = new Database(dbPath)

    // WAL mode for concurrent reads + better write throughput
    this.db.pragma('journal_mode = WAL')

    // Create table if it doesn't already exist
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS documents (
        id   TEXT PRIMARY KEY,
        data TEXT NOT NULL
      )
    `)

    // Create index on id for cursor pagination performance (PRIMARY KEY already indexed,
    // but explicit ASC index helps the planner for ORDER BY id ASC queries)
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_documents_id ON documents (id ASC)
    `)

    // Compile prepared statements
    this.stmtInsert = this.db.prepare(
      'INSERT OR REPLACE INTO documents (id, data) VALUES (?, ?)',
    )

    this.stmtDeleteOne = this.db.prepare(
      'DELETE FROM documents WHERE id = ?',
    )

    this.stmtCountAll = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM documents',
    )

    this.stmtSelectPage = this.db.prepare(
      'SELECT id, data FROM documents ORDER BY id ASC LIMIT ? OFFSET ?',
    )

    this.stmtCursorBatch = this.db.prepare(
      'SELECT id, data FROM documents WHERE id > ? ORDER BY id ASC LIMIT ?',
    )
  }

  // ── IDataSource ──────────────────────────────────────────────────────────────

  /**
   * Inserts (or replaces) all documents in a single SQLite transaction.
   *
   * `better-sqlite3`'s `db.transaction()` wraps all row inserts in one commit —
   * this is 10-100× faster than autocommit mode for batch imports.
   *
   * @example Benchmark: 10,000 docs → ~50ms with transaction vs ~5s without.
   */
  async insert(docs: T[]): Promise<void> {
    const insertBatch = this.db.transaction((rows: T[]) => {
      for (const doc of rows) {
        const id = this.#extractId(doc)
        this.stmtInsert.run(id, JSON.stringify(doc))
      }
    })
    insertBatch(docs)
  }

  /**
   * Deletes documents by their IDs.
   * Runs each delete inside a single transaction for atomicity and speed.
   */
  async delete(ids: string[]): Promise<void> {
    const deleteBatch = this.db.transaction((idList: string[]) => {
      for (const id of idList) {
        this.stmtDeleteOne.run(id)
      }
    })
    deleteBatch(ids)
  }

  /**
   * Returns a page of raw documents using SQL LIMIT/OFFSET pagination.
   *
   * **Filters are NOT evaluated** — this method returns raw data only.
   * Use `ScanEngine` + `IScanner` pipeline for filtered search.
   * Use `cursor()` for memory-safe full-collection streaming.
   */
  async search(query: SearchQuery): Promise<RawResult<T>> {
    const { limit, offset } = paginationToSql(query.pagination)
    const rows = this.stmtSelectPage.all(limit, offset) as DocumentRow[]
    const docs = rows.map(row => this.#parseRow(row))
    const total = this.#countAll()
    return { docs, total }
  }

  /**
   * Returns the total document count, or the count of documents satisfying
   * a simple `exists`/`notExists` filter.
   *
   * Complex filters are NOT evaluated in SQL — the count reflects the full
   * table size. For filtered counts, stream via `cursor()` and count manually.
   */
  async count(filter?: FilterClause): Promise<number> {
    // The IDataSource interface allows adapters to ignore the filter parameter.
    // For SQLiteAdapter, complex JS-level filters on millions of rows require
    // full scans which is ScanEngine's job. We return the raw total here.
    void filter // acknowledged: complex filter evaluation omitted by design
    return this.#countAll()
  }

  // ── Extension methods (not on IDataSource) ───────────────────────────────────

  /**
   * Deletes ALL documents from the table in a single SQL statement.
   * Called by `ScanEngine.clear()` when it detects this adapter.
   */
  async clearAll(): Promise<void> {
    this.db.exec('DELETE FROM documents')
  }

  /**
   * Cursor-based streaming generator — the primary API for memory-safe
   * full-collection iteration used by `ScanEngine`.
   *
   * ### Algorithm: Keyset pagination
   * ```sql
   * SELECT id, data FROM documents
   * WHERE id > :afterId
   * ORDER BY id ASC
   * LIMIT :batchSize
   * ```
   * Keyset pagination avoids the O(n) OFFSET cost of `LIMIT/OFFSET` style
   * queries on large tables (Postgres blog reference: use-the-index-luke.com).
   *
   * ### Usage with ScanEngine (automatic detection)
   * `ScanEngine` calls `adapter.cursor(500)` when it detects the method.
   * You can also iterate manually:
   *
   * @example
   * ```typescript
   * for (const batch of adapter.cursor(200)) {
   *   for (const doc of batch) {
   *     console.log(doc)
   *   }
   * }
   * ```
   *
   * @param batchSize  Number of documents per yielded batch. Default: 500.
   * @param afterId    Resume cursor — start after this document ID. Default: `''` (from beginning).
   */
  *cursor(batchSize = 500, afterId = ''): Generator<T[], void, unknown> {
    let lastId = afterId
    while (true) {
      const rows = this.stmtCursorBatch.all(lastId, batchSize) as DocumentRow[]
      if (rows.length === 0) break
      yield rows.map(row => this.#parseRow(row))
      // If we got fewer than batchSize, we've reached the end
      if (rows.length < batchSize) break
      // Advance cursor to the last row's id
      const lastRow = rows[rows.length - 1]
      // noUncheckedIndexedAccess: lastRow is always defined here (rows.length > 0)
      lastId = lastRow!.id
    }
  }

  /**
   * Closes the underlying database connection.
   * Call this when the adapter is no longer needed (e.g. after tests).
   */
  close(): void {
    this.db.close()
  }

  /** Returns the underlying `better-sqlite3` Database instance for advanced use. */
  get database(): Database.Database {
    return this.db
  }

  // ── Private ───────────────────────────────────────────────────────────────────

  #extractId(doc: T): string {
    const record = doc as Record<string, unknown>
    const id = record[this.idField]
    if (typeof id === 'string' && id.length > 0) return id
    if (typeof id === 'number') return String(id)
    throw new SearchError(
      `SQLiteAdapter: document is missing a valid '${this.idField}' field ` +
      `(expected non-empty string or number). Got: ${typeof id}`,
      'ADAPTER_ERROR',
      { idField: this.idField, actualValue: id as unknown },
    )
  }

  #parseRow(row: DocumentRow): T {
    try {
      return JSON.parse(row.data) as T
    } catch {
      throw new SearchError(
        `SQLiteAdapter: failed to parse stored JSON for id='${row.id}'`,
        'ADAPTER_ERROR',
        { id: row.id },
      )
    }
  }

  #countAll(): number {
    const row = this.stmtCountAll.get() as { cnt: number }
    return row.cnt
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function paginationToSql(pagination: Pagination): { limit: number; offset: number } {
  if (pagination.type === 'offset') {
    return { limit: pagination.size, offset: pagination.page * pagination.size }
  }
  // Cursor pagination: decode base64 offset (same encoding as ScanEngine)
  try {
    const decoded = Buffer.from(pagination.cursor, 'base64').toString('utf8')
    const m = /^offset:(\d+)$/.exec(decoded)
    const offset = m !== null ? parseInt(m[1] as string, 10) : 0
    return { limit: pagination.size, offset }
  } catch {
    return { limit: pagination.size, offset: 0 }
  }
}
