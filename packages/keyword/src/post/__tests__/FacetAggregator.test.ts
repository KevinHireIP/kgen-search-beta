import { describe, it, expect } from 'vitest'
import { FacetAggregator } from '../FacetAggregator.js'

const agg = new FacetAggregator()

describe('FacetAggregator', () => {
  // ── basic counting ────────────────────────────────────────────────────────

  describe('aggregate', () => {
    it('counts string values per field', () => {
      const docs = [
        { category: 'news' },
        { category: 'tech' },
        { category: 'news' },
        { category: 'news' },
      ]
      const result = agg.aggregate(docs, ['category'])
      expect(result['category']).toEqual([
        { value: 'news', count: 3 },
        { value: 'tech', count: 1 },
      ])
    })

    it('counts numeric values per field', () => {
      const docs = [
        { rating: 5 },
        { rating: 3 },
        { rating: 5 },
      ]
      const result = agg.aggregate(docs, ['rating'])
      expect(result['rating']).toEqual([
        { value: 5, count: 2 },
        { value: 3, count: 1 },
      ])
    })

    it('handles multiple facet fields simultaneously', () => {
      const docs = [
        { category: 'news', status: 'active' },
        { category: 'tech', status: 'draft' },
        { category: 'news', status: 'active' },
      ]
      const result = agg.aggregate(docs, ['category', 'status'])
      expect(result['category']).toEqual([
        { value: 'news', count: 2 },
        { value: 'tech', count: 1 },
      ])
      expect(result['status']).toEqual([
        { value: 'active', count: 2 },
        { value: 'draft', count: 1 },
      ])
    })

    // ── missing/null/undefined values ───────────────────────────────────────

    it('skips null values', () => {
      const docs = [{ category: 'news' }, { category: null }, { category: 'tech' }]
      // Cast for test — real docs at runtime might have null
      const result = agg.aggregate(docs as Record<string, unknown>[], ['category'])
      expect(result['category']!.find((b) => b.value === 'news')).toBeDefined()
      // null should not appear as a bucket
      const values = result['category']!.map((b) => b.value)
      expect(values).not.toContain(null)
    })

    it('skips undefined values', () => {
      const docs = [{ category: 'news' }, {}, { category: 'tech' }]
      const result = agg.aggregate(docs, ['category'])
      expect(result['category']!).toHaveLength(2)
    })

    it('skips object values but fans out array items', () => {
      const docs = [
        { tags: ['a', 'b'] },        // array — fan-out: 'a' ×1, 'b' ×1
        { tags: { nested: true } },  // object — skipped
        { tags: 'plain' },           // string — counted
      ]
      const result = agg.aggregate(docs, ['tags'])
      // All count=1, sorted alphabetically
      expect(result['tags']).toEqual([
        { value: 'a', count: 1 },
        { value: 'b', count: 1 },
        { value: 'plain', count: 1 },
      ])
    })

    it('fans out array values: each element counted separately (CV skills use case)', () => {
      const docs = [
        { skills: ['React', 'Node.js'] },
        { skills: ['React', 'TypeScript'] },
        { skills: 'Python' },
      ]
      const result = agg.aggregate(docs, ['skills'])
      // React appears in 2 docs\' arrays → count 2
      expect(result['skills']).toEqual([
        { value: 'React', count: 2 },
        { value: 'Node.js', count: 1 },
        { value: 'Python', count: 1 },
        { value: 'TypeScript', count: 1 },
      ])
    })

    it('skips boolean values', () => {
      const docs = [{ active: true }, { active: false }, { active: true }]
      const result = agg.aggregate(docs, ['active'])
      // Booleans are not string or number → skipped
      expect(result['active']).toEqual([])
    })

    // ── edge cases ───────────────────────────────────────────────────────────

    it('returns empty bucket arrays for empty docs array', () => {
      const result = agg.aggregate([], ['category'])
      expect(result['category']).toEqual([])
    })

    it('returns empty object for no facet fields', () => {
      const docs = [{ category: 'news' }]
      const result = agg.aggregate(docs, [])
      expect(result).toEqual({})
    })

    it('handles field that does not exist in any doc', () => {
      const docs = [{ title: 'hello' }, { title: 'world' }]
      const result = agg.aggregate(docs, ['nonexistent'])
      expect(result['nonexistent']).toEqual([])
    })

    // ── sort order ──────────────────────────────────────────────────────────

    it('sorts buckets by count descending', () => {
      const docs = [
        { cat: 'c' }, { cat: 'c' }, { cat: 'c' },
        { cat: 'a' }, { cat: 'a' },
        { cat: 'b' },
      ]
      const result = agg.aggregate(docs, ['cat'])
      expect(result['cat']![0]).toEqual({ value: 'c', count: 3 })
      expect(result['cat']![1]).toEqual({ value: 'a', count: 2 })
      expect(result['cat']![2]).toEqual({ value: 'b', count: 1 })
    })

    it('sorts tie-break by value ascending (locale-aware)', () => {
      const docs = [
        { cat: 'beta' }, { cat: 'beta' },
        { cat: 'alpha' }, { cat: 'alpha' },
      ]
      const result = agg.aggregate(docs, ['cat'])
      // Both have count=2 → alpha < beta alphabetically
      expect(result['cat']![0]!.value).toBe('alpha')
      expect(result['cat']![1]!.value).toBe('beta')
    })

    // ── preserves value type ────────────────────────────────────────────────

    it('preserves number type (not stringified)', () => {
      const docs = [{ score: 100 }, { score: 100 }, { score: 200 }]
      const result = agg.aggregate(docs, ['score'])
      expect(typeof result['score']![0]!.value).toBe('number')
      expect(result['score']![0]!.value).toBe(100)
    })

    it('preserves string type', () => {
      const docs = [{ status: 'active' }]
      const result = agg.aggregate(docs, ['status'])
      expect(typeof result['status']![0]!.value).toBe('string')
      expect(result['status']![0]!.value).toBe('active')
    })
  })
})
