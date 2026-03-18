import { describe, expect, it, beforeEach } from 'vitest'
import type { FilterClause, SearchQuery } from '@kevinsearch/core'
import { InMemoryAdapter } from '../index.js'

interface TestDoc {
  id: string
  title: string
  salary: number
  city: string
  tags?: string[]
  address?: { city: string; zip: string }
}

const docs: TestDoc[] = [
  { id: '1', title: 'React Developer', salary: 1500, city: 'HCM', tags: ['react', 'js'] },
  { id: '2', title: 'Vue Developer', salary: 2500, city: 'HN', tags: ['vue', 'js'] },
  { id: '3', title: 'Go Engineer', salary: 3000, city: 'HCM', address: { city: 'HCM', zip: '70000' } },
  { id: '4', title: 'Python Dev', salary: 1000, city: 'DN' },
  { id: '5', title: 'Rust Engineer', salary: 4000, city: 'HCM', tags: ['rust'] },
]

describe('InMemoryAdapter', () => {
  let adapter: InMemoryAdapter<TestDoc>

  beforeEach(async () => {
    adapter = new InMemoryAdapter<TestDoc>('id')
    await adapter.insert(docs)
  })

  // ── insert / delete / count ──────────────────────────────

  describe('insert + count', () => {
    it('inserts documents and reports correct count', async () => {
      expect(adapter.size).toBe(5)
      expect(await adapter.count()).toBe(5)
    })

    it('overwrites document with same id', async () => {
      await adapter.insert([{ id: '1', title: 'Updated', salary: 9999, city: 'HCM' }])
      expect(adapter.size).toBe(5)
      const r = await adapter.search({
        filters: [{ type: 'leaf', field: 'id', operator: 'eq', value: '1' }],
        pagination: { type: 'offset', page: 0, size: 10 },
      })
      expect(r.docs[0]?.title).toBe('Updated')
    })
  })

  describe('delete', () => {
    it('removes documents by id', async () => {
      await adapter.delete(['1', '2'])
      expect(adapter.size).toBe(3)
    })

    it('ignores non-existent ids', async () => {
      await adapter.delete(['nonexistent'])
      expect(adapter.size).toBe(5)
    })
  })

  // ── search: no filters (full scan) ──────────────────────

  describe('search without filters', () => {
    it('returns all docs with total', async () => {
      const r = await adapter.search({
        pagination: { type: 'offset', page: 0, size: 10 },
      })
      expect(r.total).toBe(5)
      expect(r.docs).toHaveLength(5)
    })
  })

  // ── search: offset pagination ───────────────────────────

  describe('offset pagination', () => {
    it('page 0 returns first N docs', async () => {
      const r = await adapter.search({
        pagination: { type: 'offset', page: 0, size: 2 },
      })
      expect(r.docs).toHaveLength(2)
      expect(r.total).toBe(5) // total is unaffected by pagination
    })

    it('page 1 returns the next slice', async () => {
      const all = await adapter.search({ pagination: { type: 'offset', page: 0, size: 10 } })
      const page1 = await adapter.search({ pagination: { type: 'offset', page: 1, size: 2 } })
      // page1 should be the 3rd and 4th documents
      expect(page1.docs).toEqual(all.docs.slice(2, 4))
    })

    it('returns empty when page exceeds total', async () => {
      const r = await adapter.search({
        pagination: { type: 'offset', page: 99, size: 10 },
      })
      expect(r.docs).toHaveLength(0)
      expect(r.total).toBe(5)
    })
  })

  // ── search: cursor pagination (graceful fallback) ───────

  describe('cursor pagination', () => {
    it('returns first N docs (fallback behavior)', async () => {
      const r = await adapter.search({
        pagination: { type: 'cursor', cursor: '', size: 3 },
      })
      expect(r.docs).toHaveLength(3)
      expect(r.total).toBe(5)
    })
  })

  // ── filter: leaf operators ──────────────────────────────

  describe('filter leaf operators', () => {
    const search = (filters: FilterClause[]) =>
      adapter.search({ filters, pagination: { type: 'offset', page: 0, size: 100 } })

    it('eq', async () => {
      const r = await search([{ type: 'leaf', field: 'city', operator: 'eq', value: 'HCM' }])
      expect(r.total).toBe(3)
    })

    it('neq', async () => {
      const r = await search([{ type: 'leaf', field: 'city', operator: 'neq', value: 'HCM' }])
      expect(r.total).toBe(2)
    })

    it('gt', async () => {
      const r = await search([{ type: 'leaf', field: 'salary', operator: 'gt', value: 2000 }])
      expect(r.total).toBe(3) // 2500, 3000, 4000
    })

    it('gte', async () => {
      const r = await search([{ type: 'leaf', field: 'salary', operator: 'gte', value: 2500 }])
      expect(r.total).toBe(3) // 2500, 3000, 4000
    })

    it('lt', async () => {
      const r = await search([{ type: 'leaf', field: 'salary', operator: 'lt', value: 2000 }])
      expect(r.total).toBe(2) // 1500, 1000
    })

    it('lte', async () => {
      const r = await search([{ type: 'leaf', field: 'salary', operator: 'lte', value: 1500 }])
      expect(r.total).toBe(2) // 1500, 1000
    })

    it('in', async () => {
      const r = await search([{ type: 'leaf', field: 'city', operator: 'in', value: ['HCM', 'DN'] }])
      expect(r.total).toBe(4) // 3 HCM + 1 DN
    })

    it('nin', async () => {
      const r = await search([{ type: 'leaf', field: 'city', operator: 'nin', value: ['HCM'] }])
      expect(r.total).toBe(2) // HN + DN
    })

    it('exists', async () => {
      const r = await search([{ type: 'leaf', field: 'tags', operator: 'exists' }])
      expect(r.total).toBe(3) // ids 1, 2, 5
    })

    it('notExists', async () => {
      const r = await search([{ type: 'leaf', field: 'tags', operator: 'notExists' }])
      expect(r.total).toBe(2) // ids 3, 4
    })

    it('contains', async () => {
      const r = await search([{ type: 'leaf', field: 'title', operator: 'contains', value: 'Engineer' }])
      expect(r.total).toBe(2) // Go Engineer, Rust Engineer
    })

    it('startsWith', async () => {
      const r = await search([{ type: 'leaf', field: 'title', operator: 'startsWith', value: 'R' }])
      expect(r.total).toBe(2) // React Developer, Rust Engineer
    })

    it('endsWith', async () => {
      const r = await search([{ type: 'leaf', field: 'title', operator: 'endsWith', value: 'Dev' }])
      expect(r.total).toBe(1) // Python Dev
    })

    it('regex', async () => {
      const r = await search([{ type: 'leaf', field: 'title', operator: 'regex', value: '^(Go|Rust)' }])
      expect(r.total).toBe(2)
    })
  })

  // ── filter: groups (AND / OR / NOT) ────────────────────

  describe('filter groups', () => {
    const search = (filters: FilterClause[]) =>
      adapter.search({ filters, pagination: { type: 'offset', page: 0, size: 100 } })

    it('AND group', async () => {
      const r = await search([{
        type: 'and',
        children: [
          { type: 'leaf', field: 'city', operator: 'eq', value: 'HCM' },
          { type: 'leaf', field: 'salary', operator: 'gt', value: 2000 },
        ],
      }])
      expect(r.total).toBe(2) // Go 3000, Rust 4000
    })

    it('OR group', async () => {
      const r = await search([{
        type: 'or',
        children: [
          { type: 'leaf', field: 'city', operator: 'eq', value: 'DN' },
          { type: 'leaf', field: 'salary', operator: 'gte', value: 4000 },
        ],
      }])
      expect(r.total).toBe(2) // Python DN, Rust 4000
    })

    it('NOT group', async () => {
      const r = await search([{
        type: 'not',
        children: [
          { type: 'leaf', field: 'city', operator: 'eq', value: 'HCM' },
        ],
      }])
      expect(r.total).toBe(2) // HN + DN
    })

    it('nested 3 levels deep', async () => {
      const r = await search([{
        type: 'and',
        children: [
          {
            type: 'or',
            children: [
              { type: 'leaf', field: 'city', operator: 'eq', value: 'HCM' },
              { type: 'leaf', field: 'city', operator: 'eq', value: 'DN' },
            ],
          },
          {
            type: 'not',
            children: [
              { type: 'leaf', field: 'salary', operator: 'gt', value: 3000 },
            ],
          },
        ],
      }])
      // (HCM or DN) AND NOT (salary > 3000)
      // HCM: 1500, 3000, 4000 → exclude 4000 → 2 remain
      // DN: 1000 → 1
      // total = 3
      expect(r.total).toBe(3)
    })
  })

  // ── filter: nested field (dot-notation) ────────────────

  describe('nested field access', () => {
    const search = (filters: FilterClause[]) =>
      adapter.search({ filters, pagination: { type: 'offset', page: 0, size: 100 } })

    it('dot-notation for nested fields', async () => {
      const r = await search([
        { type: 'leaf', field: 'address.city', operator: 'eq', value: 'HCM' },
      ])
      expect(r.total).toBe(1) // id 3
    })

    it('returns nothing when nested path does not exist', async () => {
      const r = await search([
        { type: 'leaf', field: 'address.country', operator: 'eq', value: 'VN' },
      ])
      expect(r.total).toBe(0)
    })
  })

  // ── count with filter ──────────────────────────────────

  describe('count with filter', () => {
    it('counts matching documents', async () => {
      const count = await adapter.count({
        type: 'leaf', field: 'city', operator: 'eq', value: 'HCM',
      })
      expect(count).toBe(3)
    })
  })

  // ── edge cases ─────────────────────────────────────────

  describe('edge cases', () => {
    it('search on empty store returns zero', async () => {
      const empty = new InMemoryAdapter<TestDoc>('id')
      const r = await empty.search({ pagination: { type: 'offset', page: 0, size: 10 } })
      expect(r.docs).toEqual([])
      expect(r.total).toBe(0)
    })

    it('throws when document has no id field', async () => {
      const a = new InMemoryAdapter<Record<string, unknown>>('id')
      await expect(a.insert([{ name: 'no id' }])).rejects.toThrow("missing a valid 'id' field")
    })

    it('default idField is "id"', async () => {
      const a = new InMemoryAdapter<TestDoc>()
      await a.insert([{ id: 'x', title: 'T', salary: 0, city: 'A' }])
      expect(a.size).toBe(1)
    })
  })
})
