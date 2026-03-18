import { describe, it, expect } from 'vitest'
import { RangeScanner } from '../RangeScanner.js'
import { SearchError } from '@kevinsearch/core'

// ─── Constructor guards ───────────────────────────────────────────────────────

describe('RangeScanner — constructor', () => {
  it('throws SearchError for empty path', () => {
    expect(() => new RangeScanner('')).toThrow(SearchError)
  })

  it('throws SearchError for whitespace-only path', () => {
    expect(() => new RangeScanner('   ')).toThrow(SearchError)
  })

  it('throws with code INVALID_FILTER', () => {
    try {
      new RangeScanner('')
    } catch (err) {
      expect((err as SearchError).code).toBe('INVALID_FILTER')
    }
  })

  it('constructs with no options (unbounded)', () => {
    expect(() => new RangeScanner('price')).not.toThrow()
  })

  it('constructs with only min', () => {
    expect(() => new RangeScanner('price', { min: 0 })).not.toThrow()
  })

  it('constructs with only max', () => {
    expect(() => new RangeScanner('price', { max: 100 })).not.toThrow()
  })

  it('constructs with both bounds', () => {
    expect(() => new RangeScanner('price', { min: 10, max: 100 })).not.toThrow()
  })
})

// ─── Numeric fields ───────────────────────────────────────────────────────────

describe('RangeScanner — numeric values', () => {
  it('returns true when value is exactly min', () => {
    const s = new RangeScanner('score', { min: 10, max: 100 })
    expect(s.scan({ score: 10 })).toBe(true)
  })

  it('returns true when value is exactly max', () => {
    const s = new RangeScanner('score', { min: 10, max: 100 })
    expect(s.scan({ score: 100 })).toBe(true)
  })

  it('returns true when value is within bounds', () => {
    const s = new RangeScanner('score', { min: 10, max: 100 })
    expect(s.scan({ score: 55 })).toBe(true)
  })

  it('returns false when value is below min', () => {
    const s = new RangeScanner('score', { min: 10, max: 100 })
    expect(s.scan({ score: 9 })).toBe(false)
  })

  it('returns false when value is above max', () => {
    const s = new RangeScanner('score', { min: 10, max: 100 })
    expect(s.scan({ score: 101 })).toBe(false)
  })

  it('only min bound: returns true when value >= min', () => {
    const s = new RangeScanner('qty', { min: 5 })
    expect(s.scan({ qty: 5 })).toBe(true)
    expect(s.scan({ qty: 100 })).toBe(true)
    expect(s.scan({ qty: 4 })).toBe(false)
  })

  it('only max bound: returns true when value <= max', () => {
    const s = new RangeScanner('qty', { max: 50 })
    expect(s.scan({ qty: 0 })).toBe(true)
    expect(s.scan({ qty: 50 })).toBe(true)
    expect(s.scan({ qty: 51 })).toBe(false)
  })

  it('unbounded (no options): returns true for any number', () => {
    const s = new RangeScanner('qty')
    expect(s.scan({ qty: -Infinity })).toBe(true)
    expect(s.scan({ qty: 0 })).toBe(true)
    expect(s.scan({ qty: 1e12 })).toBe(true)
  })

  it('handles negative numbers', () => {
    const s = new RangeScanner('temp', { min: -30, max: 40 })
    expect(s.scan({ temp: -10 })).toBe(true)
    expect(s.scan({ temp: -31 })).toBe(false)
  })

  it('handles floating-point values', () => {
    const s = new RangeScanner('price', { min: 1.5, max: 9.99 })
    expect(s.scan({ price: 4.75 })).toBe(true)
    expect(s.scan({ price: 10.0 })).toBe(false)
  })
})

// ─── Date fields ─────────────────────────────────────────────────────────────

describe('RangeScanner — Date values', () => {
  const jan2024 = new Date('2024-01-01').getTime()
  const dec2024 = new Date('2024-12-31').getTime()

  it('returns true for Date within range', () => {
    const s = new RangeScanner('created', { min: jan2024, max: dec2024 })
    expect(s.scan({ created: new Date('2024-06-15') })).toBe(true)
  })

  it('returns false for Date before min', () => {
    const s = new RangeScanner('created', { min: jan2024, max: dec2024 })
    expect(s.scan({ created: new Date('2023-12-31') })).toBe(false)
  })

  it('returns false for Date after max', () => {
    const s = new RangeScanner('created', { min: jan2024, max: dec2024 })
    expect(s.scan({ created: new Date('2025-01-01') })).toBe(false)
  })

  it('returns true for Date on exactly min boundary', () => {
    const s = new RangeScanner('created', { min: jan2024, max: dec2024 })
    expect(s.scan({ created: new Date('2024-01-01') })).toBe(true)
  })

  it('returns true for Date on exactly max boundary', () => {
    const s = new RangeScanner('created', { min: jan2024, max: dec2024 })
    expect(s.scan({ created: new Date('2024-12-31') })).toBe(true)
  })

  it('unbounded scan accepts any Date', () => {
    const s = new RangeScanner('ts')
    expect(s.scan({ ts: new Date('1970-01-01') })).toBe(true)
    expect(s.scan({ ts: new Date('2099-12-31') })).toBe(true)
  })
})

// ─── Non-numeric / non-Date values return false ──────────────────────────────

describe('RangeScanner — unsupported value types', () => {
  it('returns false for string value', () => {
    const s = new RangeScanner('val', { min: 1, max: 10 })
    expect(s.scan({ val: '5' })).toBe(false)
  })

  it('returns false for boolean value', () => {
    const s = new RangeScanner('val', { min: 1, max: 10 })
    expect(s.scan({ val: true })).toBe(false)
  })

  it('returns false for null value', () => {
    const s = new RangeScanner('val', { min: 1, max: 10 })
    expect(s.scan({ val: null })).toBe(false)
  })

  it('returns false for undefined value', () => {
    const s = new RangeScanner('val', { min: 1, max: 10 })
    expect(s.scan({ val: undefined })).toBe(false)
  })

  it('returns false for missing key', () => {
    const s = new RangeScanner('price', { min: 1, max: 10 })
    expect(s.scan({})).toBe(false)
  })

  it('returns false for object value', () => {
    const s = new RangeScanner('meta', { min: 1, max: 10 })
    expect(s.scan({ meta: { x: 5 } })).toBe(false)
  })
})

// ─── Nested path resolution ───────────────────────────────────────────────────

describe('RangeScanner — nested path', () => {
  it('resolves two-level path', () => {
    const s = new RangeScanner('order.total', { min: 0, max: 500 })
    expect(s.scan({ order: { total: 250 } })).toBe(true)
    expect(s.scan({ order: { total: 600 } })).toBe(false)
  })

  it('returns false when intermediate segment is missing', () => {
    const s = new RangeScanner('order.total', { min: 0, max: 500 })
    expect(s.scan({ order: {} })).toBe(false)
  })

  it('returns false when intermediate segment is null', () => {
    const s = new RangeScanner('order.total', { min: 0, max: 500 })
    expect(s.scan({ order: null })).toBe(false)
  })
})

// ─── Array fan-out ─────────────────────────────────────────────────────────────

describe('RangeScanner — array fan-out', () => {
  it('returns true if any array element is within range', () => {
    const s = new RangeScanner('scores', { min: 80, max: 100 })
    expect(s.scan({ scores: [50, 75, 92] })).toBe(true)
  })

  it('returns false if no array element is within range', () => {
    const s = new RangeScanner('scores', { min: 80, max: 100 })
    expect(s.scan({ scores: [10, 40, 70] })).toBe(false)
  })

  it('returns false for empty array', () => {
    const s = new RangeScanner('scores', { min: 1, max: 100 })
    expect(s.scan({ scores: [] })).toBe(false)
  })

  it('fans out through nested array path', () => {
    const s = new RangeScanner('orders.total', { min: 50, max: 200 })
    const doc = { orders: [{ total: 30 }, { total: 100 }, { total: 300 }] }
    expect(s.scan(doc)).toBe(true)
  })
})
