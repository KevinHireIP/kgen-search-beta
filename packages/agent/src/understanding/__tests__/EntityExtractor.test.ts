/**
 * EntityExtractor — unit tests.
 *
 * All tests are synchronous — no mocking required.
 * Verifies entity type, value, and optional field property.
 */

import { describe, expect, it } from 'vitest'
import type { ExtractedEntity } from '../../interfaces/types.js'
import { EntityExtractor } from '../EntityExtractor.js'

describe('EntityExtractor', () => {
  const extractor = new EntityExtractor()

  // Helper: find entities of a given type
  function byType(entities: ExtractedEntity[], type: string): ExtractedEntity[] {
    return entities.filter(e => e.type === type)
  }

  // ── Comparison entities ─────────────────────────────────────

  describe('comparison extraction', () => {
    it('extracts > comparison with field', () => {
      const entities = extractor.extract('price > 100')
      const comps = byType(entities, 'comparison')
      expect(comps).toHaveLength(1)
      expect(comps[0]!.value).toBe(100)
      expect(comps[0]!.field).toBe('price')
    })

    it('extracts >= comparison', () => {
      const entities = extractor.extract('age >= 18')
      const comps = byType(entities, 'comparison')
      expect(comps[0]!.value).toBe(18)
      expect(comps[0]!.field).toBe('age')
    })

    it('extracts <= comparison', () => {
      const comps = byType(extractor.extract('score <= 50'), 'comparison')
      expect(comps[0]!.value).toBe(50)
    })

    it('extracts != comparison', () => {
      const comps = byType(extractor.extract('status != 0'), 'comparison')
      expect(comps[0]!.value).toBe(0)
    })

    it('extracts comparison without preceding field', () => {
      const comps = byType(extractor.extract('> 99.5'), 'comparison')
      expect(comps[0]!.value).toBe(99.5)
      expect(comps[0]!.field).toBeUndefined()
    })

    it('extracts multiple comparisons in one query', () => {
      const comps = byType(extractor.extract('price > 10 and price < 500'), 'comparison')
      expect(comps).toHaveLength(2)
      const values = comps.map(e => e.value as number).sort((a, b) => a - b)
      expect(values).toEqual([10, 500])
    })

    it('does NOT double-count comparison numbers as bare numbers', () => {
      const entities = extractor.extract('age > 18')
      const numbers = byType(entities, 'number')
      // 18 is part of the comparison and must not appear as a bare number
      expect(numbers.every(e => e.value !== 18)).toBe(true)
    })
  })

  // ── Relative date entities ────────────────────────────────────

  describe('date_relative extraction', () => {
    it('detects "yesterday"', () => {
      const dates = byType(extractor.extract('updated yesterday'), 'date_relative')
      expect(dates).toHaveLength(1)
      expect(dates[0]!.value).toBe('yesterday')
    })

    it('detects "last week"', () => {
      const dates = byType(extractor.extract('tasks from last week'), 'date_relative')
      expect(dates[0]!.value).toBe('last week')
    })

    it('detects "3 days ago"', () => {
      const dates = byType(extractor.extract('events 3 days ago'), 'date_relative')
      expect(dates[0]!.value).toBe('3 days ago')
    })

    it('detects "this month"', () => {
      const dates = byType(extractor.extract('logs from this month'), 'date_relative')
      expect(dates[0]!.value).toBe('this month')
    })
  })

  // ── Absolute date entities ────────────────────────────────────

  describe('date_absolute extraction', () => {
    it('extracts ISO date string', () => {
      const dates = byType(extractor.extract('created on 2024-01-15'), 'date_absolute')
      expect(dates).toHaveLength(1)
      // The value should either be a Date or the string '2024-01-15'
      const val = dates[0]!.value
      expect(val instanceof Date || typeof val === 'string').toBe(true)
    })
  })

  // ── Bare number entities ──────────────────────────────────────

  describe('bare number extraction', () => {
    it('extracts a lone integer', () => {
      const nums = byType(extractor.extract('show top 10 results'), 'number')
      expect(nums.some(e => e.value === 10)).toBe(true)
    })

    it('extracts a decimal number', () => {
      const nums = byType(extractor.extract('threshold 0.75'), 'number')
      expect(nums.some(e => e.value === 0.75)).toBe(true)
    })
  })

  // ── Field reference entities ──────────────────────────────────

  describe('field_ref extraction', () => {
    it('extracts "price:" as a field reference', () => {
      const refs = byType(extractor.extract('price: 100'), 'field_ref')
      expect(refs).toHaveLength(1)
      expect(refs[0]!.field).toBe('price')
    })

    it('extracts multiple field refs', () => {
      const refs = byType(extractor.extract('category: books, author: kevin'), 'field_ref')
      expect(refs.map(e => e.field).sort()).toEqual(['author', 'category'])
    })
  })

  // ── Quoted term entities ──────────────────────────────────────

  describe('keyword_term extraction', () => {
    it('extracts a double-quoted phrase', () => {
      const terms = byType(extractor.extract('"search engine"'), 'keyword_term')
      expect(terms).toHaveLength(1)
      expect(terms[0]!.value).toBe('search engine')
    })

    it('extracts multiple quoted phrases', () => {
      const terms = byType(extractor.extract('"hello world" OR "foo bar"'), 'keyword_term')
      expect(terms).toHaveLength(2)
    })
  })

  // ── Empty / edge cases ────────────────────────────────────────

  describe('edge cases', () => {
    it('returns empty array for empty input', () => {
      expect(extractor.extract('')).toEqual([])
    })

    it('returns empty array for pure whitespace', () => {
      expect(extractor.extract('   ')).toEqual([])
    })

    it('returns empty array for plain word with no special tokens', () => {
      const entities = extractor.extract('typescript')
      // No comparisons, dates, field refs, or numbers — just a plain word
      expect(byType(entities, 'comparison')).toHaveLength(0)
      expect(byType(entities, 'date_relative')).toHaveLength(0)
      expect(byType(entities, 'number')).toHaveLength(0)
    })
  })

  // ── Complex query — mandatory test case from CTX-11 ───────────

  describe('complex query (CTX-11 mandatory)', () => {
    it('extracts 18 from "count all users where age > 18"', () => {
      const entities = extractor.extract('count all users where age > 18')
      const comps = byType(entities, 'comparison')
      expect(comps.some(e => e.value === 18)).toBe(true)
    })
  })
})
