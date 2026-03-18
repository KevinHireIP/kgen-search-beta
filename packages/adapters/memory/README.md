# @kevinsearch/adapter-memory

[![License: BUSL-1.1](https://img.shields.io/badge/license-BUSL--1.1-blue.svg)](../../LICENSE)
[![npm](https://img.shields.io/npm/v/@kevinsearch/adapter-memory.svg)](https://www.npmjs.com/package/@kevinsearch/adapter-memory)

Zero-config, zero-dependency in-memory data adapter for `@kevinsearch`.  
All documents live in a `Map` — ideal for prototypes, unit tests, and small datasets.

---

## When to use

| Records | Use this adapter | Notes |
|---------|-----------------|-------|
| 0 – 10K | **`adapter-memory`** ← you are here | Zero setup, all in RAM |
| 10K – 1M | `adapter-sqlite` | File-backed, no server |
| 1M – 100M | `adapter-postgres` | pg + JSONB |

---

## Install

```bash
# Minimal keyword search (zero deps)
npm install @kevinsearch/core @kevinsearch/keyword @kevinsearch/adapter-memory
```

---

## Quick Start

```typescript
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'
import { KeywordEngine }   from '@kevinsearch/keyword'

interface Product {
  id: string
  name: string
  category: string
}

// 1. Create adapter — idField defaults to 'id'
const adapter = new InMemoryAdapter<Product>()

// 2. Connect engine to adapter
const engine = new KeywordEngine(adapter)
await engine.index([
  { id: '1', name: 'Wireless Mouse',    category: 'peripherals' },
  { id: '2', name: 'Mechanical Keyboard', category: 'peripherals' },
  { id: '3', name: 'USB-C Hub',          category: 'accessories' },
])

// 3. Search
const result = await engine.search({
  raw: 'wireless',
  pagination: { type: 'offset', page: 0, size: 10 },
})
console.log(result.hits[0]?.doc.name) // 'Wireless Mouse'
```

---

## API Reference

### `new InMemoryAdapter<T>(idField?: string)`

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `idField` | `string` | `'id'` | Property name used as the unique document key |

```typescript
// Default: reads doc.id
const adapter = new InMemoryAdapter()

// Custom ID field
const adapter = new InMemoryAdapter<User>('userId')
```

### Methods

```typescript
await adapter.insert(docs: T[])          // Add or replace documents
await adapter.delete(ids: string[])      // Remove by ID
await adapter.search(query: SearchQuery) // Raw paginated fetch (no filter eval)
await adapter.count(filter?: FilterClause) // Total count (filter is best-effort)

adapter.size                             // Getter: current doc count
```

> **`search()` does not evaluate filters.** Pass this adapter to a `ScanEngine` or
> `KeywordEngine` — the engine applies all filter logic in the pipeline above the adapter.

---

## Use in tests

`InMemoryAdapter` is the default adapter for unit tests across the entire monorepo.
You can `await adapter.insert([...])` before each test and call it inside a
`beforeEach` / `afterEach` pair without any teardown file.

```typescript
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'

let adapter: InMemoryAdapter<MyDoc>

beforeEach(async () => {
  adapter = new InMemoryAdapter()
  await adapter.insert(fixtures)
})

// adapter.size === fixtures.length between tests
```

---

## Honest Limitations

| Limitation | Detail |
|------------|--------|
| **No cursor streaming** | `cursor()` is not implemented. `ScanEngine` falls back to `OffsetPagination`. For cursor-based streaming upgrade to `adapter-sqlite` or `adapter-postgres`. |
| **JSONPath operator** | `FilterLeaf` with `operator: 'jsonpath'` always returns `false`. Use `adapter-postgres` (JSONB) for JSONPath queries. |
| **RAM bound** | All documents live in RAM. At ~1KB/doc average, 10K docs ≈ 10 MB. Beyond 50K docs, switch adapters. |
| **No persistence** | Data is lost on process restart. For persistence use `adapter-sqlite`. |

---

## Named Exports

```typescript
export { InMemoryAdapter } from '@kevinsearch/adapter-memory'
```

---

## License

Business Source License 1.1 (BUSL-1.1).  
Commercial use becomes Apache 2.0 on **2030-01-01**. See [LICENSE](../../LICENSE).
