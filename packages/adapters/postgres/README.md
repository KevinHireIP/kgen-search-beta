# @kevinsearch/adapter-postgres

[![License: BUSL-1.1](https://img.shields.io/badge/license-BUSL--1.1-blue.svg)](../../LICENSE)
[![npm](https://img.shields.io/npm/v/@kevinsearch/adapter-postgres.svg)](https://www.npmjs.com/package/@kevinsearch/adapter-postgres)

PostgreSQL + JSONB adapter for `@kevinsearch` — production-grade storage for 1M–100M documents  
with async cursor streaming, connection pooling, and native JSONB support.

---

## When to use

| Records | Use this adapter | Notes |
|---------|-----------------|-------|
| 0 – 10K | `adapter-memory` | Zero setup, all in RAM |
| 10K – 1M | `adapter-sqlite` | File-backed, no server |
| 1M – 100M | **`adapter-postgres`** ← you are here | pg + JSONB |
| AI vectors | Add `pgvector` | Phase 3 — see roadmap |

---

## Install

```bash
npm install @kevinsearch/core @kevinsearch/scan @kevinsearch/adapter-postgres
# peer dep
npm install pg
npm install --save-dev @types/pg
```

---

## Quick Start

```typescript
import { Pool }            from 'pg'
import { PostgresAdapter } from '@kevinsearch/adapter-postgres'
import { ScanEngine }      from '@kevinsearch/scan'

interface Employee {
  id: string
  department: string
  salary: number
}

// 1. Create adapter
const pool    = new Pool({ connectionString: process.env.DATABASE_URL })
const adapter = new PostgresAdapter<Employee>({ pool })

// 2. Create table + index (call once on startup)
await adapter.ensureTable()

// 3. Connect engine
const engine = new ScanEngine(adapter)
await engine.index([
  { id: 'E-1', department: 'engineering', salary: 95000 },
  { id: 'E-2', department: 'design',      salary: 85000 },
  { id: 'E-3', department: 'engineering', salary: 105000 },
])

// 4. Search with filters
const result = await engine.search({
  raw: '',
  filters: [
    { type: 'leaf', field: 'department', operator: 'eq',  value: 'engineering' },
    { type: 'leaf', field: 'salary',     operator: 'gte', value: 100000 },
  ],
  pagination: { type: 'offset', page: 0, size: 20 },
})

// 5. Shutdown
await adapter.close()
```

---

## `PostgresAdapterOptions`

```typescript
interface PostgresAdapterOptions {
  pool?:       Pool        // Pre-built pg.Pool (preferred)
  poolConfig?: PoolConfig  // pg PoolConfig — used to create a Pool if pool is not provided
  idField?:    string      // Default: 'id'
  tableName?:  string      // Default: 'documents'
}
```

Either `pool` or `poolConfig` must be provided. `pool` takes priority.

> **`tableName` security guard:** Only `[a-zA-Z_][a-zA-Z0-9_]*` is accepted.  
> Any other value throws `SearchError('ADAPTER_ERROR')` to prevent SQL injection.

```typescript
// Single table (default)
const adapter = new PostgresAdapter({ pool })

// Multiple tables (multi-tenant pattern)
const productsAdapter = new PostgresAdapter({ pool, tableName: 'products' })
const ordersAdapter   = new PostgresAdapter({ pool, tableName: 'orders'   })
```

---

## API Reference

### Schema setup

```typescript
await adapter.ensureTable()
```

Creates the table and index if they don't exist. **Must be called once on application startup**  
before any `insert()` or `search()` call.

```sql
CREATE TABLE IF NOT EXISTS documents (
  id   TEXT PRIMARY KEY,
  data JSONB NOT NULL
)
CREATE INDEX IF NOT EXISTS idx_documents_id ON documents (id ASC)
```

### Core methods

```typescript
await adapter.insert(docs: T[])          // Upsert in one transaction (BEGIN/COMMIT)
await adapter.delete(ids: string[])      // Batch delete in one transaction
await adapter.search(query: SearchQuery) // Raw LIMIT/OFFSET page — no filter eval
await adapter.count()                    // Total row count
await adapter.clearAll()                 // DELETE FROM table (used by engine.clear())
await adapter.close()                    // await pool.end() — call on shutdown
```

### `cursor(batchSize?, afterId?)` — async keyset streaming

```typescript
async *cursor(batchSize = 500, afterId = ''): AsyncGenerator<T[], void, unknown>
```

> **Async generator** — note the `for await` syntax (unlike SQLiteAdapter's sync `for...of`).

`ScanEngine` calls `cursor(500)` automatically when the adapter is detected.  
Manual usage:

```typescript
for await (const batch of adapter.cursor(1000)) {
  for (const doc of batch) {
    await process(doc)
  }
}
```

**Algorithm: keyset pagination — O(1) memory, O(log n) per batch**
```sql
SELECT id, data FROM documents
WHERE id > $1
ORDER BY id ASC
LIMIT $2
```

---

## Upgrade Path — Memory → SQLite → Postgres

All three adapters implement the same `IDataSource<T>` interface.  
Switch by changing the constructor — no other code changes required:

```typescript
// Phase 1 — prototype
const adapter = new InMemoryAdapter<MyDoc>()

// Phase 2 — production (file-backed)
const adapter = new SQLiteAdapter<MyDoc>('./data.db')

// Phase 3 — scale-out
const pool    = new Pool({ connectionString: process.env.DATABASE_URL })
const adapter = new PostgresAdapter<MyDoc>({ pool })
await adapter.ensureTable() // ← only Postgres requires this
```

---

## Phase 3 Roadmap — pgvector

A future `pgvector` extension is planned for `@kevinsearch/agent` vector search:  
adding an `embedding VECTOR(1536)` column and `ivfflat` index to the same table.  
The `PostgresAdapter` JSONB column is designed to coexist with the vector column.  
See `PHASE3_ROADMAP.md` for the full plan.

---

## Named Exports

```typescript
export { PostgresAdapter }          from '@kevinsearch/adapter-postgres'
export type { PostgresAdapterOptions } from '@kevinsearch/adapter-postgres'
```

---

## License

Business Source License 1.1 (BUSL-1.1).  
Commercial use becomes Apache 2.0 on **2030-01-01**. See [LICENSE](../../LICENSE).
