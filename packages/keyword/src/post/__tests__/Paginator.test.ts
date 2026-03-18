import { describe, it, expect } from 'vitest'
import type { Hit } from '@kevinsearch/core'
import { SearchError } from '@kevinsearch/core'
import { Paginator } from '../Paginator.js'

// ── helpers ──────────────────────────────────────────────────────────────────

function makeHits(n: number): Hit<{ id: number }>[] {
  return Array.from({ length: n }, (_, i) => ({
    doc: { id: i },
    score: n - i,
  }))
}

const paginator = new Paginator()

// ── tests ─────────────────────────────────────────────────────────────────────

describe('Paginator', () => {
  describe('OffsetPagination', () => {
    it('returns first page', () => {
      const hits = makeHits(20)
      const result = paginator.paginate(hits, { type: 'offset', page: 0, size: 10 })
      expect(result).toHaveLength(10)
      expect(result[0]!.doc.id).toBe(0)
      expect(result[9]!.doc.id).toBe(9)
    })

    it('returns second page', () => {
      const hits = makeHits(20)
      const result = paginator.paginate(hits, { type: 'offset', page: 1, size: 10 })
      expect(result).toHaveLength(10)
      expect(result[0]!.doc.id).toBe(10)
      expect(result[9]!.doc.id).toBe(19)
    })

    it('returns partial page when last page has fewer items than size', () => {
      const hits = makeHits(15)
      const result = paginator.paginate(hits, { type: 'offset', page: 1, size: 10 })
      // page 1 → items [10..14] → 5 items
      expect(result).toHaveLength(5)
      expect(result[0]!.doc.id).toBe(10)
    })

    it('returns empty array for out-of-range page (no throw)', () => {
      const hits = makeHits(5)
      const result = paginator.paginate(hits, { type: 'offset', page: 10, size: 10 })
      expect(result).toEqual([])
    })

    it('returns empty array for page 0 with empty hits', () => {
      const result = paginator.paginate([], { type: 'offset', page: 0, size: 10 })
      expect(result).toEqual([])
    })

    it('handles size = 1 (single item per page)', () => {
      const hits = makeHits(3)
      const p0 = paginator.paginate(hits, { type: 'offset', page: 0, size: 1 })
      const p1 = paginator.paginate(hits, { type: 'offset', page: 1, size: 1 })
      const p2 = paginator.paginate(hits, { type: 'offset', page: 2, size: 1 })
      const p3 = paginator.paginate(hits, { type: 'offset', page: 3, size: 1 })

      expect(p0).toHaveLength(1)
      expect(p0[0]!.doc.id).toBe(0)
      expect(p1[0]!.doc.id).toBe(1)
      expect(p2[0]!.doc.id).toBe(2)
      expect(p3).toEqual([]) // past the end
    })

    it('handles hits array with exactly one full page', () => {
      const hits = makeHits(10)
      const result = paginator.paginate(hits, { type: 'offset', page: 0, size: 10 })
      expect(result).toHaveLength(10)
    })

    it('preserves hit order and score', () => {
      const hits = makeHits(5)
      const result = paginator.paginate(hits, { type: 'offset', page: 0, size: 5 })
      for (let i = 0; i < 5; i++) {
        expect(result[i]!.doc.id).toBe(i)
        expect(result[i]!.score).toBe(5 - i)
      }
    })
  })

  // ── cursor pagination ────────────────────────────────────────────────────

  describe('CursorPagination', () => {
    it('throws SearchError for cursor-based pagination', () => {
      const hits = makeHits(20)
      expect(() =>
        paginator.paginate(hits, { type: 'cursor', cursor: 'some-cursor', size: 10 }),
      ).toThrow()
    })

    it('throws SearchError with INVALID_QUERY code', () => {
      const hits = makeHits(5)
      try {
        paginator.paginate(hits, { type: 'cursor', cursor: 'abc', size: 10 })
        expect.fail('Expected to throw SearchError')
      } catch (err) {
        expect(err).toBeInstanceOf(SearchError)
        const se = err as SearchError
        expect(se.code).toBe('INVALID_QUERY')
      }
    })

    it('thrown SearchError is an instance of Error', () => {
      try {
        paginator.paginate([], { type: 'cursor', cursor: 'x', size: 10 })
        expect.fail('Expected to throw')
      } catch (err) {
        expect(err).toBeInstanceOf(Error)
      }
    })
  })
})
