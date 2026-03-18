import { describe, it, expect } from 'vitest'
import { RegexMatcher, assertSafeRegex } from '../RegexMatcher.js'
import { SearchError } from '@kevinsearch/core'

describe('RegexMatcher', () => {
  describe('basic matching', () => {
    it('matches a simple pattern', () => {
      expect(new RegexMatcher('hello').match('hello')).toBe(true)
    })

    it('does not match non-matching text', () => {
      expect(new RegexMatcher('hello').match('world')).toBe(false)
    })

    it('supports anchors', () => {
      const m = new RegexMatcher('^hello$')
      expect(m.match('hello')).toBe(true)
      expect(m.match('say hello')).toBe(false)
    })

    it('supports character classes', () => {
      const m = new RegexMatcher('[0-9]+')
      expect(m.match('123')).toBe(true)
      expect(m.match('abc')).toBe(false)
    })

    it('supports alternation', () => {
      const m = new RegexMatcher('cat|dog')
      expect(m.match('cat')).toBe(true)
      expect(m.match('dog')).toBe(true)
      expect(m.match('bird')).toBe(false)
    })

    it('supports groups without quantifiers on the group', () => {
      const m = new RegexMatcher('(hello|world)')
      expect(m.match('hello')).toBe(true)
      expect(m.match('world')).toBe(true)
    })

    it('case-insensitive with flag i', () => {
      const m = new RegexMatcher('hello', { flags: 'i' })
      expect(m.match('Hello')).toBe(true)
      expect(m.match('HELLO')).toBe(true)
    })

    it('lastIndex is reset on each call (reuse safety)', () => {
      // If lastIndex were not reset, a 'g' flag match would advance position
      const m = new RegexMatcher('\\d+', { flags: 'g' })
      expect(m.match('123')).toBe(true)
      expect(m.match('456')).toBe(true) // must still find digits on second call
    })
  })

  // ── ReDoS Guard (OWASP A03) ────────────────────────────────────────────────

  describe('ReDoS protection — construction time', () => {
    it('throws SearchError on nested quantifiers: (a+)+', () => {
      expect(() => new RegexMatcher('(a+)+')).toThrow(SearchError)
    })

    it('throws on (.+)+', () => {
      expect(() => new RegexMatcher('(.+)+')).toThrow(SearchError)
    })

    it('throws on (a*)+', () => {
      expect(() => new RegexMatcher('(a*)+')).toThrow(SearchError)
    })

    it('throws on (a+)*', () => {
      expect(() => new RegexMatcher('(a+)*')).toThrow(SearchError)
    })

    it('throws on (a*b*)+', () => {
      expect(() => new RegexMatcher('(a*b*)+')).toThrow(SearchError)
    })

    it('throws on (?:x+)+', () => {
      expect(() => new RegexMatcher('(?:x+)+')).toThrow(SearchError)
    })

    it('throws when pattern exceeds 500 characters', () => {
      const longPattern = 'a'.repeat(501)
      expect(() => new RegexMatcher(longPattern)).toThrow(SearchError)
    })

    it('does NOT throw for safe patterns with quantifiers', () => {
      // (a|b)+ — group has no internal quantifier, only the group itself is quantified
      expect(() => new RegexMatcher('(a|b)+')).not.toThrow()
      // a+ — simple quantifier, no nested group
      expect(() => new RegexMatcher('a+')).not.toThrow()
      // \d{2,4} — quantifier on a simple token
      expect(() => new RegexMatcher('\\d{2,4}')).not.toThrow()
    })

    it('throws SearchError (not a plain Error) for nested quantifiers', () => {
      let caught: unknown
      try {
        new RegexMatcher('(a+)+')
      } catch (e) {
        caught = e
      }
      expect(caught).toBeInstanceOf(SearchError)
      expect((caught as SearchError).code).toBe('INVALID_QUERY')
    })

    it('throws SearchError for invalid regex syntax', () => {
      expect(() => new RegexMatcher('[')).toThrow(SearchError)
    })
  })

  describe('ReDoS protection — match time (input length)', () => {
    it('throws SearchError when input text is > 5000 characters', () => {
      const m = new RegexMatcher('hello')
      const longText = 'x'.repeat(5001)
      expect(() => m.match(longText)).toThrow(SearchError)
    })

    it('does NOT throw for text exactly at the 5000-character limit', () => {
      const m = new RegexMatcher('x')
      const exactLimitText = 'x'.repeat(5000)
      expect(() => m.match(exactLimitText)).not.toThrow()
    })
  })
})

describe('assertSafeRegex()', () => {
  it('does not throw for a plain safe pattern', () => {
    expect(() => assertSafeRegex('^hello world$')).not.toThrow()
  })

  it('throws for pattern > 500 chars', () => {
    expect(() => assertSafeRegex('a'.repeat(501))).toThrow(SearchError)
  })

  it('throws for nested quantifiers', () => {
    expect(() => assertSafeRegex('(a+)+')).toThrow(SearchError)
  })

  it('allows pattern exactly at the 500-char limit', () => {
    expect(() => assertSafeRegex('a'.repeat(500))).not.toThrow()
  })
})
