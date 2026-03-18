import { describe, it, expect } from 'vitest'
import { JSONPathScanner } from '../JSONPathScanner.js'
import { ExactMatcher } from '../../matchers/ExactMatcher.js'
import { GlobMatcher } from '../../matchers/GlobMatcher.js'
import { SearchError } from '@kevinsearch/core'

// ─── Constructor guards ───────────────────────────────────────────────────────

describe('JSONPathScanner — constructor', () => {
  it('throws SearchError for empty path', () => {
    expect(() => new JSONPathScanner('', new ExactMatcher('x'))).toThrow(SearchError)
  })

  it('throws SearchError for whitespace-only path', () => {
    expect(() => new JSONPathScanner('   ', new ExactMatcher('x'))).toThrow(SearchError)
  })

  it('throws SearchError with code INVALID_FILTER', () => {
    try {
      new JSONPathScanner('', new ExactMatcher('x'))
    } catch (err) {
      expect(err).toBeInstanceOf(SearchError)
      expect((err as SearchError).code).toBe('INVALID_FILTER')
    }
  })

  it('constructs successfully for a valid path', () => {
    expect(() => new JSONPathScanner('a.b', new ExactMatcher('v'))).not.toThrow()
  })
})

// ─── Flat-path resolution ─────────────────────────────────────────────────────

describe('JSONPathScanner — flat path', () => {
  it('returns true when single-segment path matches', () => {
    const s = new JSONPathScanner('name', new ExactMatcher('Alice'))
    expect(s.scan({ name: 'Alice' })).toBe(true)
  })

  it('returns false when single-segment path does not match', () => {
    const s = new JSONPathScanner('name', new ExactMatcher('Alice'))
    expect(s.scan({ name: 'Bob' })).toBe(false)
  })

  it('returns false when key is missing', () => {
    const s = new JSONPathScanner('name', new ExactMatcher('Alice'))
    expect(s.scan({})).toBe(false)
  })

  it('returns false when value is null', () => {
    const s = new JSONPathScanner('name', new ExactMatcher('Alice'))
    expect(s.scan({ name: null })).toBe(false)
  })

  it('returns false when value is undefined', () => {
    const s = new JSONPathScanner('name', new ExactMatcher('Alice'))
    expect(s.scan({ name: undefined })).toBe(false)
  })
})

// ─── Nested-path resolution ───────────────────────────────────────────────────

describe('JSONPathScanner — nested path', () => {
  it('resolves two-level path', () => {
    const s = new JSONPathScanner('user.name', new ExactMatcher('Alice'))
    expect(s.scan({ user: { name: 'Alice' } })).toBe(true)
    expect(s.scan({ user: { name: 'Bob' } })).toBe(false)
  })

  it('resolves three-level path', () => {
    const s = new JSONPathScanner('a.b.c', new ExactMatcher('deep'))
    expect(s.scan({ a: { b: { c: 'deep' } } })).toBe(true)
    expect(s.scan({ a: { b: { c: 'shallow' } } })).toBe(false)
  })

  it('returns false when intermediate segment is missing', () => {
    const s = new JSONPathScanner('user.profile.bio', new ExactMatcher('dev'))
    expect(s.scan({ user: {} })).toBe(false)
  })

  it('returns false when intermediate segment is null', () => {
    const s = new JSONPathScanner('user.profile.bio', new ExactMatcher('dev'))
    expect(s.scan({ user: { profile: null } })).toBe(false)
  })
})

// ─── Mandatory test: employees.name array fan-out ─────────────────────────────

describe('JSONPathScanner — MANDATORY array fan-out test', () => {
  /**
   * This is the key acceptance test for Phase 2 Nhịp 2.
   *
   * The document has `employees` as an array of objects. The scanner MUST
   * fan out through the array and return `true` when ANY element's `name`
   * matches the pattern.
   *
   * Reference: kgensearchctx.md, Phase 2 Nhịp 2 spec.
   */
  it('employees.name + ExactMatcher("Bob") on array → true', () => {
    const scanner = new JSONPathScanner('employees.name', new ExactMatcher('Bob'))
    const doc = {
      employees: [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Carol' }],
    }
    expect(scanner.scan(doc)).toBe(true)
  })

  it('employees.name + ExactMatcher("Dave") → false (no match)', () => {
    const scanner = new JSONPathScanner('employees.name', new ExactMatcher('Dave'))
    const doc = {
      employees: [{ name: 'Alice' }, { name: 'Bob' }],
    }
    expect(scanner.scan(doc)).toBe(false)
  })

  it('employees.name + ExactMatcher("Alice") picks first element', () => {
    const scanner = new JSONPathScanner('employees.name', new ExactMatcher('Alice'))
    const doc = {
      employees: [{ name: 'Alice' }, { name: 'Bob' }],
    }
    expect(scanner.scan(doc)).toBe(true)
  })

  it('empty employees array → false', () => {
    const scanner = new JSONPathScanner('employees.name', new ExactMatcher('Bob'))
    expect(scanner.scan({ employees: [] })).toBe(false)
  })
})

// ─── Top-level array fan-out ──────────────────────────────────────────────────

describe('JSONPathScanner — top-level array fan-out', () => {
  it('single-segment path against a flat string array — true when match found', () => {
    const s = new JSONPathScanner('tags', new ExactMatcher('typescript'))
    expect(s.scan({ tags: ['javascript', 'typescript', 'vitest'] })).toBe(true)
  })

  it('single-segment path against a flat string array — false when no match', () => {
    const s = new JSONPathScanner('tags', new ExactMatcher('python'))
    expect(s.scan({ tags: ['javascript', 'typescript'] })).toBe(false)
  })

  it('array elements with missing field → false (not throw)', () => {
    // employees array where objects have no 'title' key
    const s = new JSONPathScanner('employees.title', new ExactMatcher('Manager'))
    const doc = { employees: [{ name: 'Alice' }, { name: 'Bob' }] }
    expect(s.scan(doc)).toBe(false)
  })
})

// ─── Deeply nested arrays ─────────────────────────────────────────────────────

describe('JSONPathScanner — deeply nested arrays', () => {
  it('resolves two levels of arrays', () => {
    const s = new JSONPathScanner('teams.members.name', new ExactMatcher('Carol'))
    const doc = {
      teams: [
        { members: [{ name: 'Alice' }, { name: 'Bob' }] },
        { members: [{ name: 'Carol' }, { name: 'Dave' }] },
      ],
    }
    expect(s.scan(doc)).toBe(true)
  })

  it('returns false when no element matches in nested array', () => {
    const s = new JSONPathScanner('teams.members.name', new ExactMatcher('Eve'))
    const doc = {
      teams: [
        { members: [{ name: 'Alice' }] },
        { members: [{ name: 'Bob' }] },
      ],
    }
    expect(s.scan(doc)).toBe(false)
  })
})

// ─── Number coercion ──────────────────────────────────────────────────────────

describe('JSONPathScanner — number coercion', () => {
  it('coerces number to string before matching', () => {
    const s = new JSONPathScanner('score', new ExactMatcher('42'))
    expect(s.scan({ score: 42 })).toBe(true)
  })

  it('returns false for non-matching coerced number', () => {
    const s = new JSONPathScanner('score', new ExactMatcher('99'))
    expect(s.scan({ score: 42 })).toBe(false)
  })
})

// ─── Glob matcher integration ─────────────────────────────────────────────────

describe('JSONPathScanner — GlobMatcher integration', () => {
  it('matches glob pattern against nested string value', () => {
    const s = new JSONPathScanner('file.name', new GlobMatcher('*.ts'))
    expect(s.scan({ file: { name: 'index.ts' } })).toBe(true)
    expect(s.scan({ file: { name: 'index.js' } })).toBe(false)
  })

  it('globs fan out over array', () => {
    const s = new JSONPathScanner('files', new GlobMatcher('*.md'))
    expect(s.scan({ files: ['README.md', 'CHANGELOG.md', 'index.ts'] })).toBe(true)
    expect(s.scan({ files: ['index.ts', 'util.ts'] })).toBe(false)
  })
})

// ─── Non-string / non-number leaf types ───────────────────────────────────────

describe('JSONPathScanner — unsupported leaf types', () => {
  it('returns false for boolean leaf', () => {
    const s = new JSONPathScanner('active', new ExactMatcher('true'))
    expect(s.scan({ active: true })).toBe(false)
  })

  it('returns false for object leaf', () => {
    const s = new JSONPathScanner('meta', new ExactMatcher('{}'))
    expect(s.scan({ meta: {} })).toBe(false)
  })
})
