# @kevinsearch/adapter-sqlite

[![License: BUSL-1.1](https://img.shields.io/badge/license-BUSL--1.1-blue.svg)](../../LICENSE)
[![npm](https://img.shields.io/npm/v/@kevinsearch/adapter-sqlite.svg)](https://www.npmjs.com/package/@kevinsearch/adapter-sqlite)

File-backed SQLite adapter for `@kevinsearch` — persistent storage for 10K–1M documents  
with O(1) cursor streaming. Zero server required. Powered by `better-sqlite3`.

---

## When to use

| Records | Use this adapter | Notes |
|---------|-----------------|-------|
| 0 – 10K | `adapter-memory` | Zero setup, all in RAM |
| 10K – 1M | **`adapter-sqlite`** ← you are here | File-backed, no server |
| 1M – 100M | `adapter-postgres` | pg + JSONB |

---

## Install

```bash
npm install @kevinsearch/core @kevinsearch/scan @kevinsearch/adapter-sqlite
# peer dep — better-sqlite3 is a native addon
npm install better-sqlite3
```

---

## Quick Start

### File-backed (persistent)

```typescript
import { SQLiteAdapter } from '@kevinsearch/adapter-sqlite'
import { ScanEngine }    from '@kevinsearch/scan'

interface Order {
  id: string
  status: string
  total: number
}

const adapter = new SQLiteAdapter<Order>('./orders.db')
const engine  = new ScanEngine(adapter)

await engine.index([
  { id: 'O-1', status: 'shipped',  total: 49.99 },
  { id: 'O-2', status: 'pending',  total: 120.00 },
  { id: 'O-3', status: 'shipped',  total: 89.50 },
])

const result = await engine.search({
  raw: '',
  filters: [{ type: 'leaf', field: 'status', operator: 'eq', value: 'shipped' }],
  pagination: { type: 'offset', page: 0, size: 20 },
})
console.log(result.hits.length) // 2
```

### In-memory SQLite (tests / ephemeral)

```typescript
const adapter = new SQLiteAdapter<Order>(':memory:')
// Same API — data discarded on gc/close()
```

---

## API Reference

### `new SQLiteAdapter<T>(dbPath, idField?)`

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `dbPath` | `string` | — | Path to `.db` file, or `':memory:'` |
| `idField` | `string` | `'id'` | Property used as the document's unique key |

**Storage schema (auto-created):**
```sql
CREATE TABLE IF NOT EXISTS documents (
  id   TEXT PRIMARY KEY,
  data TEXT NOT NULL    -- JSON-serialised document
)
```
WAL journal mode is enabled on open for better concurrent read performance.

### Core methods

```typescript
await adapter.insert(docs: T[])          // Batch upsert in one transaction (10–100× faster)
await adapter.delete(ids: string[])      // Batch delete in one transaction
await adapter.search(query: SearchQuery) // Raw LIMIT/OFFSET page — no filter eval
await adapter.count()                    // Total row count
adapter.clearAll()                       // DELETE FROM documents (used by engine.clear())
adapter.close()                          // Close the db connection (call in afterAll)
```

### `cursor(batchSize?, afterId?)` — keyset streaming

```typescript
*cursor(batchSize = 500, afterId = ''): Generator<T[], void, unknown>
```

`ScanEngine` calls `cursor(500)` automatically when the adapter is detected.  
You can also iterate manually:

```typescript
for (const batch of adapter.cursor(200)) {
  for (const doc of batch) {
    process(doc)
  }
}
```

**Resume from a known ID** (checkpoint restart):

```typescript
// Resume after the last processed document
for (const batch of adapter.cursor(500, lastProcessedId)) {
  for (const doc of batch) { /* ... */ }
}
```

**Algorithm: keyset pagination (O(1) per batch)**
```sql
SELECT id, data FROM documents
WHERE id > :afterId
ORDER BY id ASC
LIMIT :batchSize
```
No OFFSET — memory cost stays constant regardless of dataset size.

---

## Use with KeywordEngine + saveSnapshot

SQLiteAdapter stores the raw documents. `KeywordEngine`'s snapshot is an **index snapshot**  
stored separately — not on the adapter itself.

```typescript
const adapter = new SQLiteAdapter('./data.db')
const engine  = new KeywordEngine(adapter)

// On startup: try snapshot → fallback to full reindex
try {
  await engine.loadSnapshot('./index.snap')
} catch {
  await engine.index(await loadAllDocs())
}

// On shutdown:
process.on('SIGTERM', async () => {
  await engine.saveSnapshot('./index.snap')
  adapter.close()
})
```

---

## Named Exports

```typescript
export { SQLiteAdapter } from '@kevinsearch/adapter-sqlite'
```

---

## License

Business Source License 1.1 (BUSL-1.1).  
Commercial use becomes Apache 2.0 on **2030-01-01**. See [LICENSE](../../LICENSE).
