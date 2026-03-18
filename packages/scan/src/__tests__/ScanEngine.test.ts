/**
 * ScanEngine — integration tests
 *
 * Uses InMemoryAdapter as the underlying adapter to keep these tests
 * free of I/O. SQLiteAdapter-specific behaviour is tested in SQLiteAdapter.test.ts.
 *
 * Test matrix:
 * - index() / clear() delegation
 * - search() with: no filters, all 15 FilterOperators, FilterGroups (AND/OR/NOT)
 * - Offset pagination
 * - Cursor pagination (encode/decode round-trip)
 * - Memory-safe streaming via offset-batch fallback (InMemoryAdapter has no cursor())
 * - ScanEngine with a cursor-capable adapter (mock)
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { ScanEngine } from '../ScanEngine.js'
import { SearchError } from '@kevinsearch/core'
import type { IDataSource, IResult, SearchQuery } from '@kevinsearch/core'
import { ExactMatcher } from '../matchers/ExactMatcher.js'

// ─── Minimal in-process mock adapter (avoids cross-package dependency) ────────
// P3 — @kevinsearch/scan MUST NOT import @kevinsearch/adapter-memory.

class MockAdapter<T extends object> implements IDataSource<T> {
  private readonly store = new Map<string, T>()

  async insert(docs: T[]): Promise<void> {
    for (const doc of docs) {
      const record = doc as Record<string, unknown>
      const id = String(record['id'] ?? record['sku'])
      this.store.set(id, doc)
    }
  }

  async delete(ids: string[]): Promise<void> {
    for (const id of ids) this.store.delete(id)
  }

  async search(query: SearchQuery): Promise<{ docs: T[]; total: number }> {
    const all = Array.from(this.store.values())
    const total = all.length
    if (query.pagination.type === 'offset') {
      const { page, size } = query.pagination
      return { docs: all.slice(page * size, (page + 1) * size), total }
    }
    return { docs: all, total }
  }

  async count(): Promise<number> {
    return this.store.size
  }

  get size(): number {
    return this.store.size
  }

  async clearAll(): Promise<void> {
    this.store.clear()
  }
}


// ─── Test document type ───────────────────────────────────────────────────────

interface Employee {
  id: string
  name: string
  department: string
  salary: number
  active: boolean
  skills: string[]
  joinedAt?: Date
  meta?: { level: number } | null
}

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const EMPLOYEES: Employee[] = [
  { id: '1', name: 'Alice', department: 'Engineering', salary: 90000, active: true,  skills: ['typescript', 'react']   },
  { id: '2', name: 'Bob',   department: 'Engineering', salary: 75000, active: true,  skills: ['python', 'ml']          },
  { id: '3', name: 'Carol', department: 'Design',      salary: 80000, active: false, skills: ['figma', 'css']          },
  { id: '4', name: 'Dave',  department: 'Engineering', salary: 95000, active: true,  skills: ['typescript', 'go']      },
  { id: '5', name: 'Eve',   department: 'Design',      salary: 70000, active: true,  skills: ['figma', 'illustrator']  },
]

function makeEngine(): { engine: ScanEngine<Employee>; adapter: MockAdapter<Employee> } {
  const adapter = new MockAdapter<Employee>()
  const engine  = new ScanEngine<Employee>(adapter)
  return { engine, adapter }
}

// ─── index() / clear() ────────────────────────────────────────────────────────

describe('ScanEngine — index() and clear()', () => {
  it('index() inserts docs into the adapter', async () => {
    const { engine, adapter } = makeEngine()
    await engine.index(EMPLOYEES)
    expect(adapter.size).toBe(5)
  })

  it('clear() removes all docs when adapter supports clearAll', async () => {
    const { engine, adapter } = makeEngine()
    await engine.index(EMPLOYEES)
    // MockAdapter has clearAll — verify clear() actually delegates
    await engine.clear()
    expect(adapter.size).toBe(0)
  })

  it('clear() calls clearAll() on adapters that expose it', async () => {
    const adapter = new MockAdapter<Employee>()
    const engine = new ScanEngine<Employee>(adapter)
    await engine.index(EMPLOYEES)
    await engine.clear()
    expect(adapter.size).toBe(0)
  })
})

// ─── search() — no filters ────────────────────────────────────────────────────

describe('ScanEngine — search() with no filters', () => {
  let engine: ScanEngine<Employee>

  beforeEach(async () => {
    const e = makeEngine()
    engine = e.engine
    await engine.index(EMPLOYEES)
  })

  it('returns all docs when no filters (default page 0 size 20)', async () => {
    const result = await engine.search({ raw: '', pagination: { type: 'offset', page: 0, size: 20 } })
    expect(result.total).toBe(5)
    expect(result.hits).toHaveLength(5)
  })

  it('normalises plain string request', async () => {
    const result = await engine.search('anything')
    expect(result.total).toBe(5)
    expect(result.metadata.stream).toBe(2)
  })

  it('always sets stream: 2 in metadata', async () => {
    const result = await engine.search({ raw: '', pagination: { type: 'offset', page: 0, size: 5 } })
    expect(result.metadata.stream).toBe(2)
  })

  it('metadata.took is a non-negative number', async () => {
    const result = await engine.search({ raw: '', pagination: { type: 'offset', page: 0, size: 5 } })
    expect(result.metadata.took).toBeGreaterThanOrEqual(0)
  })

  it('every hit has score: 1', async () => {
    const result = await engine.search({ raw: '', pagination: { type: 'offset', page: 0, size: 20 } })
    for (const hit of result.hits) {
      expect(hit.score).toBe(1)
    }
  })
})

// ─── FilterOperator: eq / neq ─────────────────────────────────────────────────

describe('ScanEngine — eq / neq', () => {
  let engine: ScanEngine<Employee>

  beforeEach(async () => {
    const e = makeEngine()
    engine = e.engine
    await engine.index(EMPLOYEES)
  })

  it('eq filters by string field', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'department', operator: 'eq', value: 'Design' }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    expect(r.total).toBe(2)
    expect(r.hits.map(h => h.doc.name).sort()).toEqual(['Carol', 'Eve'])
  })

  it('neq excludes matching docs', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'department', operator: 'neq', value: 'Design' }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    expect(r.total).toBe(3)
    expect(r.hits.every(h => h.doc.department === 'Engineering')).toBe(true)
  })
})

// ─── FilterOperator: gt / gte / lt / lte ─────────────────────────────────────

describe('ScanEngine — range operators', () => {
  let engine: ScanEngine<Employee>

  beforeEach(async () => {
    const e = makeEngine()
    engine = e.engine
    await engine.index(EMPLOYEES)
  })

  it('gt returns docs with salary > 85000', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'salary', operator: 'gt', value: 85000 }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // Alice (90k) + Dave (95k) = 2
    expect(r.total).toBe(2)
  })

  it('gte includes boundary value', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'salary', operator: 'gte', value: 90000 }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // Alice (90k) + Dave (95k) = 2
    expect(r.total).toBe(2)
  })

  it('lt returns docs with salary < 80000', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'salary', operator: 'lt', value: 80000 }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // Bob (75k) + Eve (70k) = 2
    expect(r.total).toBe(2)
  })

  it('lte includes boundary value', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'salary', operator: 'lte', value: 75000 }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // Bob (75k) + Eve (70k) = 2
    expect(r.total).toBe(2)
  })

  it('throws SearchError for non-numeric threshold', async () => {
    await expect(
      engine.search({
        raw: '',
        filters: [{ type: 'leaf', field: 'salary', operator: 'gt', value: 'high' }],
        pagination: { type: 'offset', page: 0, size: 20 },
      }),
    ).rejects.toThrow(SearchError)
  })
})

// ─── FilterOperator: in / nin ─────────────────────────────────────────────────

describe('ScanEngine — in / nin', () => {
  let engine: ScanEngine<Employee>

  beforeEach(async () => {
    const e = makeEngine()
    engine = e.engine
    await engine.index(EMPLOYEES)
  })

  it('in returns only matching docs', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'name', operator: 'in', value: ['Alice', 'Dave'] }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    expect(r.total).toBe(2)
    expect(r.hits.map(h => h.doc.name).sort()).toEqual(['Alice', 'Dave'])
  })

  it('nin excludes matching docs', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'department', operator: 'nin', value: ['Design'] }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    expect(r.total).toBe(3)
    expect(r.hits.every(h => h.doc.department === 'Engineering')).toBe(true)
  })

  it('in with array field — returns doc when any array element matches', async () => {
    // skills is an array field — 'in' on 'skills' should match docs where skills contains 'typescript'
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'skills', operator: 'in', value: ['typescript'] }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // Alice + Dave have 'typescript'
    expect(r.total).toBe(2)
  })
})

// ─── FilterOperator: exists / notExists ───────────────────────────────────────

describe('ScanEngine — exists / notExists', () => {
  let engine: ScanEngine<Employee>

  beforeEach(async () => {
    const docsWithOptional: Employee[] = [
      ...EMPLOYEES,
      { id: '6', name: 'Frank', department: 'HR', salary: 60000, active: true,
        skills: [], joinedAt: new Date('2024-01-01') },
    ]
    const e = makeEngine()
    engine = e.engine
    await engine.index(docsWithOptional)
  })

  it('exists returns only docs that have the field set', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'joinedAt', operator: 'exists' }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    expect(r.total).toBe(1)
    expect(r.hits[0]!.doc.name).toBe('Frank')
  })

  it('notExists returns docs that lack the field', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'joinedAt', operator: 'notExists' }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    expect(r.total).toBe(5)
  })
})

// ─── FilterOperator: contains / startsWith / endsWith ────────────────────────

describe('ScanEngine — string pattern operators', () => {
  let engine: ScanEngine<Employee>

  beforeEach(async () => {
    const e = makeEngine()
    engine = e.engine
    await engine.index(EMPLOYEES)
  })

  it('contains matches substring', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'name', operator: 'contains', value: 'li' }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // 'Alice' contains 'li', 'Carol' does NOT contain 'li' — only Alice
    expect(r.total).toBe(1)
    expect(r.hits[0]!.doc.name).toBe('Alice')
  })

  it('startsWith filters by prefix', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'department', operator: 'startsWith', value: 'Eng' }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    expect(r.total).toBe(3) // Alice, Bob, Dave
  })

  it('endsWith filters by suffix', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'department', operator: 'endsWith', value: 'ing' }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    expect(r.total).toBe(3) // Engineering
  })
})

// ─── FilterOperator: regex ────────────────────────────────────────────────────

describe('ScanEngine — regex operator', () => {
  let engine: ScanEngine<Employee>

  beforeEach(async () => {
    const e = makeEngine()
    engine = e.engine
    await engine.index(EMPLOYEES)
  })

  it('regex matches by pattern', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{ type: 'leaf', field: 'name', operator: 'regex', value: '^[AC]' }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // Alice, Carol
    expect(r.total).toBe(2)
    expect(r.hits.map(h => h.doc.name).sort()).toEqual(['Alice', 'Carol'])
  })
})

// ─── FilterOperator: jsonpath ─────────────────────────────────────────────────

describe('ScanEngine — jsonpath operator', () => {
  let engine: ScanEngine<Employee>

  beforeEach(async () => {
    const e = makeEngine()
    engine = e.engine
    await engine.index(EMPLOYEES)
  })

  it('jsonpath with ExactMatcher on array field', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{
        type: 'leaf',
        field: 'skills',
        operator: 'jsonpath',
        value: new ExactMatcher('typescript'),
      }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // Alice + Dave have 'typescript'
    expect(r.total).toBe(2)
  })

  it('throws SearchError when value is not an IMatcher', async () => {
    await expect(
      engine.search({
        raw: '',
        filters: [{ type: 'leaf', field: 'skills', operator: 'jsonpath', value: 'typescript' }],
        pagination: { type: 'offset', page: 0, size: 20 },
      }),
    ).rejects.toBeInstanceOf(SearchError)
  })
})

// ─── FilterGroups: AND / OR / NOT ─────────────────────────────────────────────

describe('ScanEngine — FilterGroup (and / or / not)', () => {
  let engine: ScanEngine<Employee>

  beforeEach(async () => {
    const e = makeEngine()
    engine = e.engine
    await engine.index(EMPLOYEES)
  })

  it('AND group narrows results', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{
        type: 'and',
        children: [
          { type: 'leaf', field: 'department', operator: 'eq', value: 'Engineering' },
          { type: 'leaf', field: 'active',     operator: 'eq', value: true          },
        ],
      }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // Alice, Bob, Dave
    expect(r.total).toBe(3)
  })

  it('OR group broadens results', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{
        type: 'or',
        children: [
          { type: 'leaf', field: 'department', operator: 'eq', value: 'Design'    },
          { type: 'leaf', field: 'salary',     operator: 'gte', value: 95000      },
        ],
      }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // Carol + Eve (Design) + Dave (95k) = 3
    expect(r.total).toBe(3)
  })

  it('NOT group negates single child', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{
        type: 'not',
        children: [
          { type: 'leaf', field: 'department', operator: 'eq', value: 'Engineering' },
        ],
      }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // Carol + Eve = 2
    expect(r.total).toBe(2)
  })

  it('nested AND within OR', async () => {
    const r = await engine.search({
      raw: '',
      filters: [{
        type: 'or',
        children: [
          { type: 'leaf', field: 'name', operator: 'eq', value: 'Alice' },
          {
            type: 'and',
            children: [
              { type: 'leaf', field: 'department', operator: 'eq', value: 'Design' },
              { type: 'leaf', field: 'active',     operator: 'eq', value: true     },
            ],
          },
        ],
      }],
      pagination: { type: 'offset', page: 0, size: 20 },
    })
    // Alice + Eve (Design + active) = 2 (Carol is Design but inactive)
    expect(r.total).toBe(2)
  })
})

// ─── Offset pagination ────────────────────────────────────────────────────────

describe('ScanEngine — offset pagination', () => {
  let engine: ScanEngine<Employee>

  beforeEach(async () => {
    const e = makeEngine()
    engine = e.engine
    await engine.index(EMPLOYEES)
  })

  it('page 0 returns first N docs', async () => {
    const r = await engine.search({ raw: '', pagination: { type: 'offset', page: 0, size: 2 } })
    expect(r.hits).toHaveLength(2)
    expect(r.total).toBe(5)
  })

  it('page 1 returns second N docs', async () => {
    const r = await engine.search({ raw: '', pagination: { type: 'offset', page: 1, size: 2 } })
    expect(r.hits).toHaveLength(2)
  })

  it('last page may have fewer docs than size', async () => {
    const r = await engine.search({ raw: '', pagination: { type: 'offset', page: 2, size: 2 } })
    expect(r.hits).toHaveLength(1) // 5 docs, page 2 of size 2 → index 4..5 = 1 doc
  })

  it('page beyond range returns empty hits with correct total', async () => {
    const r = await engine.search({ raw: '', pagination: { type: 'offset', page: 10, size: 2 } })
    expect(r.hits).toHaveLength(0)
    expect(r.total).toBe(5)
  })
})

// ─── Cursor pagination ────────────────────────────────────────────────────────

describe('ScanEngine — cursor pagination', () => {
  let engine: ScanEngine<Employee>

  beforeEach(async () => {
    const e = makeEngine()
    engine = e.engine
    await engine.index(EMPLOYEES)
  })

  it('initial cursor page returns hits and non-null next cursor', async () => {
    const r1 = await engine.search({
      raw: '',
      pagination: { type: 'cursor', cursor: '', size: 2 },
    })
    // Cursor '' decodes to offset 0 → page 0
    expect(r1.hits).toHaveLength(2)
    expect(r1.total).toBe(5)
    expect(r1.pagination.type).toBe('cursor')
    expect((r1.pagination as { cursor: string }).cursor).not.toBe('')
  })

  it('paging through all results with cursor covers all docs', async () => {
    const allDocs: Employee[] = []
    let cursor = ''
    const size = 2

    while (true) {
      const r: IResult<Employee> = await engine.search({
        raw: '',
        pagination: { type: 'cursor', cursor, size },
      })
      allDocs.push(...r.hits.map(h => h.doc))
      if (r.pagination.type !== 'cursor' || (r.pagination as { cursor: string }).cursor === cursor) break
      cursor = (r.pagination as { cursor: string }).cursor
      if (r.hits.length < size) break
    }

    expect(allDocs).toHaveLength(5)
  })
})

// ─── Cursor-capable adapter (mock) ────────────────────────────────────────────

describe('ScanEngine — cursor adapter detection', () => {
  it('uses cursor() when adapter exposes it', async () => {
    // Build a minimal cursor-capable adapter mock
    const docs: Employee[] = EMPLOYEES
    let cursorCalled = false

    const mockAdapter = {
      insert: async () => {},
      delete: async () => {},
      search: async () => ({ docs: [], total: 0 }),
      count: async () => docs.length,
      *cursor(batchSize: number): Generator<Employee[], void, unknown> {
        cursorCalled = true
        let i = 0
        while (i < docs.length) {
          yield docs.slice(i, i + batchSize)
          i += batchSize
        }
      },
    }

    const engine = new ScanEngine<Employee>(mockAdapter as unknown as IDataSource<Employee>)
    await engine.search({ raw: '', pagination: { type: 'offset', page: 0, size: 20 } })
    expect(cursorCalled).toBe(true)
  })
})
