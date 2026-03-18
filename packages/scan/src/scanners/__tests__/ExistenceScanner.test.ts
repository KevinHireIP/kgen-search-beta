import { describe, it, expect } from 'vitest'
import { ExistenceScanner } from '../ExistenceScanner.js'
import { SearchError } from '@kevinsearch/core'

// ─── Constructor guards ───────────────────────────────────────────────────────

describe('ExistenceScanner — constructor', () => {
  it('throws SearchError for empty path', () => {
    expect(() => new ExistenceScanner('')).toThrow(SearchError)
  })

  it('throws SearchError for whitespace-only path', () => {
    expect(() => new ExistenceScanner('   ')).toThrow(SearchError)
  })

  it('throws with code INVALID_FILTER', () => {
    try {
      new ExistenceScanner('')
    } catch (err) {
      expect((err as SearchError).code).toBe('INVALID_FILTER')
    }
  })

  it('constructs successfully for a valid path', () => {
    expect(() => new ExistenceScanner('user.email')).not.toThrow()
  })
})

// ─── Flat-path existence ──────────────────────────────────────────────────────

describe('ExistenceScanner — flat path', () => {
  it('returns true when key exists with a string value', () => {
    const s = new ExistenceScanner('name')
    expect(s.scan({ name: 'Alice' })).toBe(true)
  })

  it('returns true when key exists with a numeric value', () => {
    const s = new ExistenceScanner('age')
    expect(s.scan({ age: 30 })).toBe(true)
  })

  it('returns true when key exists with 0 (falsy but not null/undefined)', () => {
    const s = new ExistenceScanner('count')
    expect(s.scan({ count: 0 })).toBe(true)
  })

  it('returns true when key exists with false (falsy but not null/undefined)', () => {
    const s = new ExistenceScanner('active')
    expect(s.scan({ active: false })).toBe(true)
  })

  it('returns true when key exists with empty string', () => {
    const s = new ExistenceScanner('bio')
    expect(s.scan({ bio: '' })).toBe(true)
  })

  it('returns false when key is missing', () => {
    const s = new ExistenceScanner('email')
    expect(s.scan({})).toBe(false)
  })

  it('returns false when key exists but value is null', () => {
    const s = new ExistenceScanner('email')
    expect(s.scan({ email: null })).toBe(false)
  })

  it('returns false when key exists but value is undefined', () => {
    const s = new ExistenceScanner('email')
    expect(s.scan({ email: undefined })).toBe(false)
  })
})

// ─── Nested-path existence ────────────────────────────────────────────────────

describe('ExistenceScanner — nested path', () => {
  it('returns true for existing two-level path', () => {
    const s = new ExistenceScanner('user.email')
    expect(s.scan({ user: { email: 'a@b.com' } })).toBe(true)
  })

  it('returns false when penultimate segment key is missing', () => {
    const s = new ExistenceScanner('user.profile.bio')
    expect(s.scan({ user: {} })).toBe(false)
  })

  it('returns false when intermediate segment is null', () => {
    const s = new ExistenceScanner('user.profile.bio')
    expect(s.scan({ user: { profile: null } })).toBe(false)
  })

  it('returns false when final value is null (nested)', () => {
    const s = new ExistenceScanner('user.bio')
    expect(s.scan({ user: { bio: null } })).toBe(false)
  })

  it('returns true for three-level existing path', () => {
    const s = new ExistenceScanner('a.b.c')
    expect(s.scan({ a: { b: { c: 42 } } })).toBe(true)
  })
})

// ─── Object and array values are themselves "existing" ────────────────────────

describe('ExistenceScanner — object and array leaf values', () => {
  it('returns true when value is an object', () => {
    const s = new ExistenceScanner('profile')
    expect(s.scan({ profile: { bio: '' } })).toBe(true)
  })

  it('returns true when value is a non-empty array', () => {
    const s = new ExistenceScanner('tags')
    expect(s.scan({ tags: ['ts'] })).toBe(true)
  })

  it('returns false for empty array (no elements exist)', () => {
    // An empty array has no elements with non-null/undefined values,
    // so the fan-out of .some() returns false.
    const s = new ExistenceScanner('tags')
    expect(s.scan({ tags: [] })).toBe(false)
  })

  it('returns true for array where at least one element is non-null', () => {
    const s = new ExistenceScanner('notes')
    expect(s.scan({ notes: [null, 'hello', null] })).toBe(true)
  })

  it('returns false for array where all elements are null', () => {
    const s = new ExistenceScanner('notes')
    expect(s.scan({ notes: [null, null] })).toBe(false)
  })
})

// ─── Array fan-out on nested paths ───────────────────────────────────────────

describe('ExistenceScanner — array fan-out', () => {
  it('returns true when at least one array element has the nested key', () => {
    const s = new ExistenceScanner('employees.email')
    const doc = {
      employees: [
        { name: 'Alice' },           // no email
        { name: 'Bob', email: 'b@b.com' }, // has email
      ],
    }
    expect(s.scan(doc)).toBe(true)
  })

  it('returns false when no array element has the nested key', () => {
    const s = new ExistenceScanner('employees.email')
    const doc = {
      employees: [{ name: 'Alice' }, { name: 'Bob' }],
    }
    expect(s.scan(doc)).toBe(false)
  })

  it('returns false when all array elements have null for the nested key', () => {
    const s = new ExistenceScanner('employees.email')
    const doc = {
      employees: [{ email: null }, { email: null }],
    }
    expect(s.scan(doc)).toBe(false)
  })

  it('returns false for empty employee array', () => {
    const s = new ExistenceScanner('employees.email')
    expect(s.scan({ employees: [] })).toBe(false)
  })

  it('works correctly for completely wrong top-level path', () => {
    const s = new ExistenceScanner('orders.total')
    expect(s.scan({ users: [{ total: 100 }] })).toBe(false)
  })
})
