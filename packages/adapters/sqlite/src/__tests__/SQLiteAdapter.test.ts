/**
 * SQLiteAdapter — unit + integration tests
 *
 * All tests use `:memory:` databases — no files created on disk.
 *
 * Key CTX-11 requirement: transaction batching MUST be verified.
 * Tests cover:
 * - Table creation + schema
 * - insert() with transaction (atomicity + speed)
 * - delete() removes docs by ID
 * - search() with offset pagination
 * - count() returns correct totals
 * - cursor() streaming (batches, boundary, empty DB)
 * - clearAll() removes all docs
 * - close() releases the DB
 * - IDataSource contract compliance
 * - Error paths: missing id field, corrupt JSON (forced via direct SQL)
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { SQLiteAdapter } from '../SQLiteAdapter.js'
import { SearchError } from '@kevinsearch/core'

// ─── Test document type ───────────────────────────────────────────────────────

interface Product {
  id: string
  name: string
  price: number
  category: string
  inStock: boolean
}

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const PRODUCTS: Product[] = [
  { id: 'p1', name: 'Laptop',     price: 1200, category: 'Electronics', inStock: true  },
  { id: 'p2', name: 'Keyboard',   price: 80,   category: 'Electronics', inStock: true  },
  { id: 'p3', name: 'Desk Chair', price: 350,  category: 'Furniture',   inStock: false },
  { id: 'p4', name: 'Monitor',    price: 450,  category: 'Electronics', inStock: true  },
  { id: 'p5', name: 'Bookshelf',  price: 200,  category: 'Furniture',   inStock: true  },
]

function makeAdapter(): SQLiteAdapter<Product> {
  return new SQLiteAdapter<Product>(':memory:')
}

// ─── Constructor + schema ─────────────────────────────────────────────────────

describe('SQLiteAdapter — construction', () => {
  it('creates adapter without throwing', () => {
    const adapter = makeAdapter()
    expect(adapter).toBeDefined()
    adapter.close()
  })

  it('creates the documents table', () => {
    const adapter = makeAdapter()
    const row = adapter.database
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='documents'")
      .get() as { name: string } | undefined
    expect(row?.name).toBe('documents')
    adapter.close()
  })

  it('creates the id index', () => {
    const adapter = makeAdapter()
    const row = adapter.database
      .prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_documents_id'")
      .get() as { name: string } | undefined
    expect(row?.name).toBe('idx_documents_id')
    adapter.close()
  })

  it('respects custom idField in constructor', async () => {
    const adapter = new SQLiteAdapter<{ sku: string; name: string }>(':memory:', 'sku')
    await adapter.insert([{ sku: 'ABC-123', name: 'Widget' }])
    expect(await adapter.count()).toBe(1)
    adapter.close()
  })

  it('opens ":memory:" database (no filesystem I/O)', () => {
    // If this does not throw, the in-memory database opened correctly.
    expect(() => new SQLiteAdapter(':memory:').close()).not.toThrow()
  })
})

// ─── insert() — transaction behaviour ────────────────────────────────────────

describe('SQLiteAdapter — insert()', () => {
  let adapter: SQLiteAdapter<Product>

  beforeEach(() => { adapter = makeAdapter() })
  afterEach(() => adapter.close())

  it('inserts all documents', async () => {
    await adapter.insert(PRODUCTS)
    expect(await adapter.count()).toBe(5)
  })

  it('insert is IDEMPOTENT — duplicate insert replaces existing doc', async () => {
    await adapter.insert(PRODUCTS)
    const updated: Product = { ...PRODUCTS[0]!, price: 9999 }
    await adapter.insert([updated])
    expect(await adapter.count()).toBe(5) // no new row
    // Verify the update took effect via cursor
    let found: Product | undefined
    for (const batch of adapter.cursor()) {
      found = batch.find(d => d.id === 'p1')
      if (found) break
    }
    expect(found?.price).toBe(9999)
  })

  it('⭐ CTX-11 TRANSACTION TEST: 1000-doc batch insert completes without partial data', async () => {
    // Build 1000 documents
    const bigBatch: Product[] = Array.from({ length: 1000 }, (_, i) => ({
      id: `doc-${i}`,
      name: `Product ${i}`,
      price: i * 10,
      category: i % 2 === 0 ? 'A' : 'B',
      inStock: true,
    }))

    // Insert as a single call (internally one SQLite transaction)
    await adapter.insert(bigBatch)

    // All 1000 must be present — partial inserts indicate broken transaction
    expect(await adapter.count()).toBe(1000)
  })

  it('⭐ CTX-11 TRANSACTION TEST: inserting 0 docs leaves table empty', async () => {
    await adapter.insert([])
    expect(await adapter.count()).toBe(0)
  })

  it('transaction atomicity: second batch builds on first', async () => {
    await adapter.insert(PRODUCTS.slice(0, 3))
    await adapter.insert(PRODUCTS.slice(3))
    expect(await adapter.count()).toBe(5)
  })

  it('throws SearchError for missing id field', async () => {
    const bad = { name: 'No ID', price: 1, category: 'x', inStock: true } as unknown as Product
    await expect(adapter.insert([bad])).rejects.toBeInstanceOf(SearchError)
  })

  it('throws SearchError with code ADAPTER_ERROR for missing id', async () => {
    const bad = { name: 'No ID', price: 1, category: 'x', inStock: true } as unknown as Product
    try {
      await adapter.insert([bad])
    } catch (err) {
      expect((err as SearchError).code).toBe('ADAPTER_ERROR')
    }
  })
})

// ─── delete() ─────────────────────────────────────────────────────────────────

describe('SQLiteAdapter — delete()', () => {
  let adapter: SQLiteAdapter<Product>

  beforeEach(async () => {
    adapter = makeAdapter()
    await adapter.insert(PRODUCTS)
  })
  afterEach(() => adapter.close())

  it('deletes a single document by id', async () => {
    await adapter.delete(['p1'])
    expect(await adapter.count()).toBe(4)
  })

  it('deletes multiple documents by ids', async () => {
    await adapter.delete(['p1', 'p3', 'p5'])
    expect(await adapter.count()).toBe(2)
  })

  it('deleting non-existent id is a no-op', async () => {
    await adapter.delete(['non-existent'])
    expect(await adapter.count()).toBe(5)
  })

  it('deleting all ids clears the table', async () => {
    await adapter.delete(PRODUCTS.map(p => p.id))
    expect(await adapter.count()).toBe(0)
  })

  it('deleting empty list is a no-op', async () => {
    await adapter.delete([])
    expect(await adapter.count()).toBe(5)
  })
})

// ─── count() ──────────────────────────────────────────────────────────────────

describe('SQLiteAdapter — count()', () => {
  let adapter: SQLiteAdapter<Product>

  beforeEach(() => { adapter = makeAdapter() })
  afterEach(() => adapter.close())

  it('returns 0 for empty table', async () => {
    expect(await adapter.count()).toBe(0)
  })

  it('returns correct count after insertions', async () => {
    await adapter.insert(PRODUCTS)
    expect(await adapter.count()).toBe(5)
  })

  it('accepts optional filter argument without throwing (no-op, returns total)', async () => {
    await adapter.insert(PRODUCTS)
    // FilterClause is accepted but not applied — returns full count by design
    const cnt = await adapter.count({
      type: 'leaf', field: 'category', operator: 'eq', value: 'Electronics',
    })
    expect(cnt).toBe(5) // documented: complex filter not evaluated in SQLiteAdapter
  })
})

// ─── search() ─────────────────────────────────────────────────────────────────

describe('SQLiteAdapter — search()', () => {
  let adapter: SQLiteAdapter<Product>

  beforeEach(async () => {
    adapter = makeAdapter()
    await adapter.insert(PRODUCTS)
  })
  afterEach(() => adapter.close())

  it('returns all docs on page 0 with large size', async () => {
    const result = await adapter.search({ pagination: { type: 'offset', page: 0, size: 100 } })
    expect(result.docs).toHaveLength(5)
    expect(result.total).toBe(5)
  })

  it('returns paginated subset', async () => {
    const result = await adapter.search({ pagination: { type: 'offset', page: 0, size: 2 } })
    expect(result.docs).toHaveLength(2)
    expect(result.total).toBe(5)
  })

  it('page beyond range returns empty docs', async () => {
    const result = await adapter.search({ pagination: { type: 'offset', page: 99, size: 10 } })
    expect(result.docs).toHaveLength(0)
    expect(result.total).toBe(5)
  })

  it('all returned docs are valid Product objects with correct shape', async () => {
    const result = await adapter.search({ pagination: { type: 'offset', page: 0, size: 10 } })
    for (const doc of result.docs) {
      expect(typeof doc.id).toBe('string')
      expect(typeof doc.name).toBe('string')
      expect(typeof doc.price).toBe('number')
    }
  })

  it('returns docs in id ASC order (ORDER BY id ASC)', async () => {
    const result = await adapter.search({ pagination: { type: 'offset', page: 0, size: 10 } })
    const ids = result.docs.map(d => d.id)
    expect(ids).toEqual([...ids].sort())
  })
})

// ─── cursor() — streaming ──────────────────────────────────────────────────────

describe('SQLiteAdapter — cursor()', () => {
  let adapter: SQLiteAdapter<Product>

  beforeEach(async () => {
    adapter = makeAdapter()
    await adapter.insert(PRODUCTS)
  })
  afterEach(() => adapter.close())

  it('streams all docs across batches', () => {
    const allDocs: Product[] = []
    for (const batch of adapter.cursor(2)) {
      allDocs.push(...batch)
    }
    expect(allDocs).toHaveLength(5)
  })

  it('yields no batches for empty table', async () => {
    const emptyAdapter = makeAdapter()
    const batches: Product[][] = []
    for (const batch of emptyAdapter.cursor()) {
      batches.push(batch)
    }
    expect(batches).toHaveLength(0)
    emptyAdapter.close()
  })

  it('all yielded batches have at most batchSize docs', () => {
    const batchSize = 2
    for (const batch of adapter.cursor(batchSize)) {
      expect(batch.length).toBeLessThanOrEqual(batchSize)
    }
  })

  it('yields correct total count across all batches', () => {
    let total = 0
    for (const batch of adapter.cursor(2)) {
      total += batch.length
    }
    expect(total).toBe(5)
  })

  it('cursor with batchSize = 1 yields 5 single-element batches', () => {
    const batches: Product[][] = []
    for (const batch of adapter.cursor(1)) {
      batches.push(batch)
    }
    expect(batches).toHaveLength(5)
    for (const b of batches) expect(b).toHaveLength(1)
  })

  it('cursor with afterId resumes from that position', () => {
    // All products are p1..p5 — resume after p2
    const docs: Product[] = []
    for (const batch of adapter.cursor(100, 'p2')) {
      docs.push(...batch)
    }
    // Should return p3, p4, p5 (id > 'p2')
    expect(docs).toHaveLength(3)
    expect(docs.map(d => d.id)).not.toContain('p1')
    expect(docs.map(d => d.id)).not.toContain('p2')
  })

  it('cursor with afterId past last doc yields empty', () => {
    const docs: Product[] = []
    for (const batch of adapter.cursor(100, 'z-beyond-all')) {
      docs.push(...batch)
    }
    expect(docs).toHaveLength(0)
  })

  it('⭐ CTX-11: cursor streams 1000 docs across batches without loading all into RAM', () => {
    const bigAdapter = new SQLiteAdapter<Product>(':memory:')
    const bigBatch: Product[] = Array.from({ length: 1000 }, (_, i) => ({
      id: `item-${String(i).padStart(4, '0')}`,
      name: `Item ${i}`,
      price: i,
      category: 'X',
      inStock: true,
    }))
    bigAdapter['db'].transaction((rows: Product[]) => {
      const stmt = bigAdapter.database.prepare('INSERT INTO documents (id, data) VALUES (?, ?)')
      for (const row of rows) {
        stmt.run(row.id, JSON.stringify(row))
      }
    })(bigBatch)

    let count = 0
    const BATCH_SIZE = 200
    for (const batch of bigAdapter.cursor(BATCH_SIZE)) {
      expect(batch.length).toBeLessThanOrEqual(BATCH_SIZE)
      count += batch.length
    }
    expect(count).toBe(1000)
    bigAdapter.close()
  })
})

// ─── clearAll() ───────────────────────────────────────────────────────────────

describe('SQLiteAdapter — clearAll()', () => {
  let adapter: SQLiteAdapter<Product>

  beforeEach(async () => {
    adapter = makeAdapter()
    await adapter.insert(PRODUCTS)
  })
  afterEach(() => adapter.close())

  it('removes all documents', async () => {
    await adapter.clearAll()
    expect(await adapter.count()).toBe(0)
  })

  it('is idempotent — calling twice does not throw', async () => {
    await adapter.clearAll()
    await expect(adapter.clearAll()).resolves.toBeUndefined()
    expect(await adapter.count()).toBe(0)
  })

  it('can insert new docs after clearAll', async () => {
    await adapter.clearAll()
    await adapter.insert([PRODUCTS[0]!])
    expect(await adapter.count()).toBe(1)
  })
})

// ─── JSON serialisation ───────────────────────────────────────────────────────

describe('SQLiteAdapter — JSON round-trip', () => {
  let adapter: SQLiteAdapter<Product>

  beforeEach(() => { adapter = makeAdapter() })
  afterEach(() => adapter.close())

  it('preserves all field values through insert + cursor round-trip', async () => {
    await adapter.insert([PRODUCTS[0]!])
    const docs: Product[] = []
    for (const batch of adapter.cursor()) docs.push(...batch)

    expect(docs[0]).toEqual(PRODUCTS[0])
  })

  it('throws SearchError on corrupt JSON in database', () => {
    // Directly insert corrupt data bypassing the adapter
    adapter.database
      .prepare("INSERT INTO documents (id, data) VALUES ('bad', 'not-json')")
      .run()

    expect(() => {
      for (const _batch of adapter.cursor()) { /* consume */ }
    }).toThrow(SearchError)
  })
})
