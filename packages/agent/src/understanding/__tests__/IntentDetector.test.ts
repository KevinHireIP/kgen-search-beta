/**
 * IntentDetector — unit tests.
 *
 * All tests are synchronous — no mocking required.
 * Covers all 7 IntentType values and priority ordering.
 */

import { describe, expect, it } from 'vitest'
import { IntentDetector } from '../IntentDetector.js'

describe('IntentDetector', () => {
  const detector = new IntentDetector()

  // ── aggregate ─────────────────────────────────────────────────

  describe('aggregate', () => {
    it('detects "how many" queries', () => {
      expect(detector.detect('how many users are active')).toBe('aggregate')
    })

    it('detects "count" queries', () => {
      expect(detector.detect('count all records in the database')).toBe('aggregate')
    })

    it('detects "total" queries', () => {
      expect(detector.detect('total revenue this quarter')).toBe('aggregate')
    })

    it('detects "sum" queries', () => {
      expect(detector.detect('sum of all prices')).toBe('aggregate')
    })

    it('detects "average" / "avg"', () => {
      expect(detector.detect('average age of employees')).toBe('aggregate')
      expect(detector.detect('avg score per student')).toBe('aggregate')
    })

    it('detects "group by" queries', () => {
      expect(detector.detect('group by department')).toBe('aggregate')
    })

    // aggregate wins over temporal even when both patterns present
    it('aggregate wins over temporal when both match', () => {
      expect(detector.detect('count how many orders were placed last week')).toBe('aggregate')
    })
  })

  // ── temporal ──────────────────────────────────────────────────

  describe('temporal', () => {
    it('detects "yesterday"', () => {
      expect(detector.detect('show me documents updated yesterday')).toBe('temporal')
    })

    it('detects "last week"', () => {
      expect(detector.detect('files created last week')).toBe('temporal')
    })

    it('detects "last month"', () => {
      expect(detector.detect('orders from last month')).toBe('temporal')
    })

    it('detects "today"', () => {
      expect(detector.detect('tasks due today')).toBe('temporal')
    })

    it('detects "X days ago"', () => {
      expect(detector.detect('posts from 3 days ago')).toBe('temporal')
    })

    it('detects "created after"', () => {
      expect(detector.detect('items created after the migration')).toBe('temporal')
    })
  })

  // ── filter ────────────────────────────────────────────────────

  describe('filter', () => {
    it('detects > comparisons', () => {
      expect(detector.detect('price > 100')).toBe('filter')
    })

    it('detects < comparisons', () => {
      expect(detector.detect('rating < 3')).toBe('filter')
    })

    it('detects >= comparisons', () => {
      expect(detector.detect('age >= 18')).toBe('filter')
    })

    it('detects <= comparisons', () => {
      expect(detector.detect('score <= 50')).toBe('filter')
    })

    it('detects != comparisons', () => {
      expect(detector.detect('status != inactive')).toBe('filter')
    })

    it('detects "not in" expressions', () => {
      expect(detector.detect('category not in (spam, ads)')).toBe('filter')
    })

    it('detects "between" expressions', () => {
      expect(detector.detect('items between 10 and 50')).toBe('filter')
    })
  })

  // ── scan ──────────────────────────────────────────────────────

  describe('scan', () => {
    it('detects glob patterns (*.ts)', () => {
      expect(detector.detect('find files matching *.ts')).toBe('scan')
    })

    it('detects regex: prefix', () => {
      expect(detector.detect('regex:/^test_/')).toBe('scan')
    })

    it('detects "starts with"', () => {
      expect(detector.detect('names that start with A')).toBe('scan')
    })

    it('detects "ends with"', () => {
      expect(detector.detect('files ending with .log')).toBe('scan')
    })

    it('detects "contains" keyword', () => {
      expect(detector.detect('records that contain the word error')).toBe('scan')
    })

    it('detects "pattern" keyword', () => {
      expect(detector.detect('search by pattern in the logs')).toBe('scan')
    })
  })

  // ── semantic ──────────────────────────────────────────────────

  describe('semantic', () => {
    it('detects "about" queries', () => {
      expect(detector.detect('documents about machine learning')).toBe('semantic')
    })

    it('detects "similar to" queries', () => {
      expect(detector.detect('articles similar to this paper')).toBe('semantic')
    })

    it('detects "related to" queries', () => {
      expect(detector.detect('topics related to TypeScript')).toBe('semantic')
    })

    it('detects "what is" queries', () => {
      expect(detector.detect('what is a neural network')).toBe('semantic')
    })

    it('detects "definition of" queries', () => {
      expect(detector.detect('definition of entropy')).toBe('semantic')
    })
  })

  // ── keyword ───────────────────────────────────────────────────

  describe('keyword', () => {
    it('classifies plain word queries as keyword', () => {
      expect(detector.detect('typescript generics')).toBe('keyword')
    })

    it('classifies multi-word queries with no special markers as keyword', () => {
      expect(detector.detect('search engine library')).toBe('keyword')
    })

    it('classifies single long word as keyword', () => {
      expect(detector.detect('authentication')).toBe('keyword')
    })
  })

  // ── unclear ───────────────────────────────────────────────────

  describe('unclear', () => {
    it('returns unclear for single-char input', () => {
      expect(detector.detect('a')).toBe('unclear')
    })

    it('returns unclear for 2-char input', () => {
      expect(detector.detect('ab')).toBe('unclear')
    })

    it('returns unclear for empty string', () => {
      expect(detector.detect('')).toBe('unclear')
    })

    it('returns unclear for whitespace only', () => {
      expect(detector.detect('   ')).toBe('unclear')
    })
  })

  // ── Priority ordering ─────────────────────────────────────────

  describe('priority ordering', () => {
    it('aggregate beats temporal', () => {
      expect(detector.detect('count records from last week')).toBe('aggregate')
    })

    it('aggregate beats filter', () => {
      expect(detector.detect('how many orders where price > 100')).toBe('aggregate')
    })

    it('temporal beats filter', () => {
      // "yesterday" triggers temporal; ">" would trigger filter
      expect(detector.detect('orders yesterday where price > 50')).toBe('temporal')
    })

    it('filter beats scan', () => {
      expect(detector.detect('files matching *.log where size > 1000')).toBe('filter')
    })
  })
})
