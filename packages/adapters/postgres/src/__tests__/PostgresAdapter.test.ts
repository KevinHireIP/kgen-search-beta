/**
 * PostgresAdapter — unit tests with mocked pg.Pool
 *
 * Since we can't run a real PostgreSQL server in unit tests, we mock
 * the `pg` Pool and Client interfaces to verify:
 * - SQL query correctness (CREATE TABLE, INSERT ... ON CONFLICT, etc.)
 * - Transaction behaviour (BEGIN / COMMIT / ROLLBACK)
 * - Cursor streaming (keyset pagination, batch yielding, termination)
 * - Error handling (SearchError propagation)
 * - IDataSource contract compliance
 */

import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest'
import type { Pool } from 'pg'
import { PostgresAdapter, type PostgresAdapterOptions } from '../PostgresAdapter.js'
import { SearchError } from '@kevinsearch/core'

// ─── Test document type ───────────────────────────────────────────────────────

interface Product {
  id: string
  name: string
  price: number
}

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const PRODUCTS: Product[] = [
  { id: 'p1', name: 'Laptop',   price: 1200 },
  { id: 'p2', name: 'Keyboard', price: 80   },
  { id: 'p3', name: 'Monitor',  price: 450  },
]

// ─── Mock pg Pool + Client ────────────────────────────────────────────────────

interface MockClient {
  query: Mock
  release: Mock
}

interface MockPool {
  query: Mock
  connect: Mock
  end: Mock
}

function createMockClient(): MockClient {
  return {
    query: vi.fn().mockResolvedValue({ rows: [] }),
    release: vi.fn(),
  }
}

function createMockPool(): { pool: MockPool; client: MockClient } {
  const mockClient = createMockClient()
  const pool: MockPool = {
    query: vi.fn().mockResolvedValue({ rows: [] }),
    connect: vi.fn().mockResolvedValue(mockClient),
    end: vi.fn().mockResolvedValue(undefined),
  }
  return { pool, client: mockClient }
}

function makeAdapter(mockPool?: MockPool, mockClient?: MockClient): {
  adapter: PostgresAdapter<Product>
  pool: MockPool
  client: MockClient
} {
  if (mockPool && mockClient) {
    const adapter = new PostgresAdapter<Product>({
      pool: mockPool as unknown as Pool,
    })
    return { adapter, pool: mockPool, client: mockClient }
  }
  const { pool, client } = createMockPool()
  const adapter = new PostgresAdapter<Product>({
    pool: pool as unknown as Pool,
  })
  return { adapter, pool, client }
}

// ─── Constructor ──────────────────────────────────────────────────────────────

describe('PostgresAdapter — constructor', () => {
  it('creates adapter with pool', () => {
    const { adapter } = makeAdapter()
    expect(adapter).toBeDefined()
  })

  it('throws SearchError when neither pool nor poolConfig is provided', () => {
    expect(() => new PostgresAdapter({} as PostgresAdapterOptions)).toThrow(SearchError)
  })
})

// ─── ensureTable() ────────────────────────────────────────────────────────────

describe('PostgresAdapter — ensureTable()', () => {
  it('executes CREATE TABLE and CREATE INDEX queries', async () => {
    const { adapter, pool } = makeAdapter()
    await adapter.ensureTable()
    expect(pool.query).toHaveBeenCalledTimes(2)

    const firstCall = pool.query.mock.calls[0]![0] as string
    const secondCall = pool.query.mock.calls[1]![0] as string
    expect(firstCall).toContain('CREATE TABLE IF NOT EXISTS')
    expect(firstCall).toContain('JSONB')
    expect(secondCall).toContain('CREATE INDEX IF NOT EXISTS')
  })
})

// ─── insert() — upsert + transaction ─────────────────────────────────────────

describe('PostgresAdapter — insert()', () => {
  let adapter: PostgresAdapter<Product>
  let pool: MockPool
  let client: MockClient

  beforeEach(() => {
    const result = makeAdapter()
    adapter = result.adapter
    pool = result.pool
    client = result.client
  })

  it('executes BEGIN, one INSERT per doc, COMMIT', async () => {
    await adapter.insert(PRODUCTS)

    const calls = (client.query as Mock).mock.calls
    const sqlStatements = calls.map((c: unknown[]) => c[0] as string)

    expect(sqlStatements[0]).toBe('BEGIN')
    // 3 INSERT calls
    for (let i = 1; i <= 3; i++) {
      expect(sqlStatements[i]).toContain('INSERT INTO')
      expect(sqlStatements[i]).toContain('ON CONFLICT')
      expect(sqlStatements[i]).toContain('DO UPDATE SET data = EXCLUDED.data')
    }
    expect(sqlStatements[4]).toBe('COMMIT')
  })

  it('sends document ID and JSON-stringified data as params', async () => {
    await adapter.insert([PRODUCTS[0]!])

    const insertCall = (client.query as Mock).mock.calls[1] as unknown[]
    const params = insertCall[1] as unknown[]
    expect(params[0]).toBe('p1')
    expect(params[1]).toBe(JSON.stringify(PRODUCTS[0]))
  })

  it('does nothing for empty array', async () => {
    await adapter.insert([])
    expect(pool.connect).not.toHaveBeenCalled()
  })

  it('executes ROLLBACK on error and throws SearchError', async () => {
    const failClient = createMockClient()
    const errorPool: MockPool = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
      connect: vi.fn().mockResolvedValue(failClient),
      end: vi.fn().mockResolvedValue(undefined),
    }

    // BEGIN succeeds, first INSERT fails
    failClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockRejectedValueOnce(new Error('pg connection failed'))

    const { adapter: errAdapter } = makeAdapter(errorPool, failClient)

    await expect(errAdapter.insert(PRODUCTS)).rejects.toBeInstanceOf(SearchError)

    const calls = failClient.query.mock.calls
    const lastCall = calls[calls.length - 1]![0] as string
    expect(lastCall).toBe('ROLLBACK')
    expect(failClient.release).toHaveBeenCalled()
  })

  it('throws SearchError for missing id field', async () => {
    const bad = { name: 'No ID' } as unknown as Product
    await expect(adapter.insert([bad])).rejects.toBeInstanceOf(SearchError)
  })
})

// ─── delete() ─────────────────────────────────────────────────────────────────

describe('PostgresAdapter — delete()', () => {
  it('executes BEGIN, one DELETE per id, COMMIT', async () => {
    const { adapter, client } = makeAdapter()
    await adapter.delete(['p1', 'p2'])

    const calls = (client.query as Mock).mock.calls
    const sqlStatements = calls.map((c: unknown[]) => c[0] as string)

    expect(sqlStatements[0]).toBe('BEGIN')
    expect(sqlStatements[1]).toContain('DELETE FROM')
    expect(sqlStatements[2]).toContain('DELETE FROM')
    expect(sqlStatements[3]).toBe('COMMIT')
  })

  it('does nothing for empty array', async () => {
    const { adapter, pool } = makeAdapter()
    await adapter.delete([])
    expect(pool.connect).not.toHaveBeenCalled()
  })

  it('executes ROLLBACK on error', async () => {
    const failClient = createMockClient()
    const errorPool: MockPool = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
      connect: vi.fn().mockResolvedValue(failClient),
      end: vi.fn().mockResolvedValue(undefined),
    }

    failClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockRejectedValueOnce(new Error('delete failed'))

    const { adapter: errAdapter } = makeAdapter(errorPool, failClient)
    await expect(errAdapter.delete(['p1'])).rejects.toBeInstanceOf(SearchError)

    const calls = failClient.query.mock.calls
    const lastCall = calls[calls.length - 1]![0] as string
    expect(lastCall).toBe('ROLLBACK')
  })
})

// ─── search() — offset pagination ────────────────────────────────────────────

describe('PostgresAdapter — search()', () => {
  it('returns docs and total using LIMIT/OFFSET', async () => {
    const { adapter, pool } = makeAdapter()

    pool.query
      .mockResolvedValueOnce({ rows: [{ id: 'p1', data: PRODUCTS[0] }] }) // SELECT
      .mockResolvedValueOnce({ rows: [{ cnt: '5' }] })                    // COUNT

    const result = await adapter.search({
      pagination: { type: 'offset', page: 0, size: 10 },
    })

    expect(result.docs).toEqual([PRODUCTS[0]])
    expect(result.total).toBe(5)

    const selectCall = pool.query.mock.calls[0]!
    const sql = selectCall[0] as string
    const params = selectCall[1] as number[]
    expect(sql).toContain('LIMIT $1 OFFSET $2')
    expect(params[0]).toBe(10) // limit
    expect(params[1]).toBe(0)  // offset = page * size
  })

  it('calculates offset from page * size', async () => {
    const { adapter, pool } = makeAdapter()

    pool.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ cnt: '50' }] })

    await adapter.search({
      pagination: { type: 'offset', page: 3, size: 10 },
    })

    const params = pool.query.mock.calls[0]![1] as number[]
    expect(params[0]).toBe(10) // limit
    expect(params[1]).toBe(30) // offset = 3 * 10
  })

  it('parses JSONB data column (already parsed object)', async () => {
    const { adapter, pool } = makeAdapter()

    pool.query
      .mockResolvedValueOnce({ rows: [{ id: 'p1', data: { id: 'p1', name: 'Test', price: 99 } }] })
      .mockResolvedValueOnce({ rows: [{ cnt: '1' }] })

    const result = await adapter.search({
      pagination: { type: 'offset', page: 0, size: 10 },
    })
    expect(result.docs[0]).toEqual({ id: 'p1', name: 'Test', price: 99 })
  })
})

// ─── count() ──────────────────────────────────────────────────────────────────

describe('PostgresAdapter — count()', () => {
  it('returns total count', async () => {
    const { adapter, pool } = makeAdapter()
    pool.query.mockResolvedValueOnce({ rows: [{ cnt: '42' }] })

    const count = await adapter.count()
    expect(count).toBe(42)
  })

  it('returns 0 for empty table', async () => {
    const { adapter, pool } = makeAdapter()
    pool.query.mockResolvedValueOnce({ rows: [{ cnt: '0' }] })

    expect(await adapter.count()).toBe(0)
  })
})

// ─── cursor() — keyset pagination streaming ──────────────────────────────────

describe('PostgresAdapter — cursor()', () => {
  it('yields batches of documents using keyset pagination', async () => {
    const { adapter, pool } = makeAdapter()

    pool.query
      .mockResolvedValueOnce({ rows: [
        { id: 'p1', data: PRODUCTS[0] },
        { id: 'p2', data: PRODUCTS[1] },
      ]})
      .mockResolvedValueOnce({ rows: [
        { id: 'p3', data: PRODUCTS[2] },
      ]})
      .mockResolvedValueOnce({ rows: [] }) // empty → stop

    const batches: Product[][] = []
    for await (const batch of adapter.cursor(2)) {
      batches.push(batch)
    }

    expect(batches).toHaveLength(2)
    expect(batches[0]).toEqual([PRODUCTS[0], PRODUCTS[1]])
    expect(batches[1]).toEqual([PRODUCTS[2]])
  })

  it('uses WHERE id > $1 ORDER BY id ASC LIMIT $2 (NO OFFSET)', async () => {
    const { adapter, pool } = makeAdapter()

    pool.query
      .mockResolvedValueOnce({ rows: [{ id: 'a1', data: { id: 'a1' } }] })
      .mockResolvedValueOnce({ rows: [] })

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    for await (const _ of adapter.cursor(10, 'start')) {
      // consume
    }

    const firstCall = pool.query.mock.calls[0]!
    const sql = firstCall[0] as string
    const params = firstCall[1] as unknown[]
    expect(sql).toContain('WHERE id > $1')
    expect(sql).toContain('ORDER BY id ASC')
    expect(sql).toContain('LIMIT $2')
    expect(sql).not.toContain('OFFSET')
    expect(params[0]).toBe('start') // afterId
    expect(params[1]).toBe(10)      // batchSize
  })

  it('terminates when empty result is returned', async () => {
    const { adapter, pool } = makeAdapter()
    pool.query.mockResolvedValueOnce({ rows: [] })

    const batches: Product[][] = []
    for await (const batch of adapter.cursor(100)) {
      batches.push(batch)
    }

    expect(batches).toHaveLength(0)
  })

  it('terminates when batch size < batchSize (last page)', async () => {
    const { adapter, pool } = makeAdapter()

    // Returns 1 doc when batchSize=5 → last page → no further queries
    pool.query.mockResolvedValueOnce({ rows: [{ id: 'p1', data: PRODUCTS[0] }] })

    const batches: Product[][] = []
    for await (const batch of adapter.cursor(5)) {
      batches.push(batch)
    }

    expect(batches).toHaveLength(1)
    expect(pool.query).toHaveBeenCalledTimes(1) // no second query
  })

  it('advances cursor by last id in each batch', async () => {
    const { adapter, pool } = makeAdapter()

    pool.query
      .mockResolvedValueOnce({ rows: [
        { id: 'a', data: { id: 'a' } },
        { id: 'b', data: { id: 'b' } },
      ]})
      .mockResolvedValueOnce({ rows: [
        { id: 'c', data: { id: 'c' } },
      ]})

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    for await (const _ of adapter.cursor(2)) {
      // consume
    }

    // Second query should use 'b' as afterId (last id from first batch)
    const secondCall = pool.query.mock.calls[1]!
    const params = secondCall[1] as unknown[]
    expect(params[0]).toBe('b')
  })

  it('default batchSize is 500, default afterId is empty string', async () => {
    const { adapter, pool } = makeAdapter()
    pool.query.mockResolvedValueOnce({ rows: [] })

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    for await (const _ of adapter.cursor()) {
      // won't enter
    }

    const params = pool.query.mock.calls[0]![1] as unknown[]
    expect(params[0]).toBe('')  // default afterId
    expect(params[1]).toBe(500) // default batchSize
  })
})

// ─── clearAll() ───────────────────────────────────────────────────────────────

describe('PostgresAdapter — clearAll()', () => {
  it('executes DELETE FROM documents', async () => {
    const { adapter, pool } = makeAdapter()
    await adapter.clearAll()

    const sql = pool.query.mock.calls[0]![0] as string
    expect(sql).toContain('DELETE FROM')
    expect(sql).toContain('documents')
  })
})

// ─── close() ──────────────────────────────────────────────────────────────────

describe('PostgresAdapter — close()', () => {
  it('calls pool.end()', async () => {
    const { adapter, pool } = makeAdapter()
    await adapter.close()
    expect(pool.end).toHaveBeenCalledTimes(1)
  })
})

// ─── Custom options ───────────────────────────────────────────────────────────

describe('PostgresAdapter — custom options', () => {
  it('respects custom tableName', async () => {
    const { pool } = createMockPool()
    const adapter = new PostgresAdapter<Product>({
      pool: pool as unknown as Pool,
      tableName: 'my_products',
    })

    await adapter.ensureTable()
    const sql = pool.query.mock.calls[0]![0] as string
    expect(sql).toContain('my_products')
  })

  it('respects custom idField', async () => {
    const { pool, client } = createMockPool()
    const adapter = new PostgresAdapter<{ sku: string; name: string }>({
      pool: pool as unknown as Pool,
      idField: 'sku',
    })

    await adapter.insert([{ sku: 'ABC', name: 'Widget' }])
    // The INSERT call should use 'ABC' as the id parameter
    const insertCall = (client.query as Mock).mock.calls[1]!
    const params = insertCall[1] as unknown[]
    expect(params[0]).toBe('ABC')
  })
})
