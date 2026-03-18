import { describe, it, expect } from 'vitest'
import { LevenshteinMatcher, levenshtein } from '../LevenshteinMatcher.js'

// ── levenshtein() — Wagner-Fischer distance ────────────────────────────────────

describe('levenshtein()', () => {
  describe('base cases', () => {
    it('identical strings → 0', () => {
      expect(levenshtein('hello', 'hello')).toBe(0)
    })

    it('empty vs empty → 0', () => {
      expect(levenshtein('', '')).toBe(0)
    })

    it('empty vs non-empty → length of the non-empty string', () => {
      expect(levenshtein('', 'abc')).toBe(3)
      expect(levenshtein('abcd', '')).toBe(4)
    })
  })

  describe('single-edit distances', () => {
    it('single insertion → 1', () => {
      expect(levenshtein('cat', 'cats')).toBe(1)
    })

    it('single deletion → 1', () => {
      expect(levenshtein('cats', 'cat')).toBe(1)
    })

    it('single substitution → 1', () => {
      expect(levenshtein('cat', 'car')).toBe(1)
    })
  })

  describe('multi-edit distances', () => {
    it('kitten → sitting = 3', () => {
      // k→s (sub), e→i (sub), insert g
      expect(levenshtein('kitten', 'sitting')).toBe(3)
    })

    it('saturday → sunday = 3', () => {
      expect(levenshtein('saturday', 'sunday')).toBe(3)
    })

    it('flaw → lawn = 2', () => {
      expect(levenshtein('flaw', 'lawn')).toBe(2)
    })
  })

  describe('symmetry', () => {
    it('levenshtein(a, b) === levenshtein(b, a)', () => {
      expect(levenshtein('abc', 'xyz')).toBe(levenshtein('xyz', 'abc'))
      expect(levenshtein('kitten', 'sitting')).toBe(levenshtein('sitting', 'kitten'))
    })
  })

  describe('early termination (maxDistance)', () => {
    it('returns maxDistance + 1 when distance exceeds threshold', () => {
      // kitten → sitting = 3, but maxDistance = 2 → returns 3
      expect(levenshtein('kitten', 'sitting', 2)).toBe(3)
    })

    it('returns exact distance when within threshold', () => {
      expect(levenshtein('cat', 'car', 2)).toBe(1)
    })

    it('length-difference prune: "a" vs "abcde" with maxDistance=2 → 5 (> 2)', () => {
      // |a|=1, |abcde|=5, diff=4 > maxDistance=2 → early exit returns 3
      expect(levenshtein('a', 'abcde', 2)).toBe(3)
    })
  })

  describe('single characters', () => {
    it('single same char → 0', () => {
      expect(levenshtein('a', 'a')).toBe(0)
    })

    it('single different char → 1', () => {
      expect(levenshtein('a', 'b')).toBe(1)
    })
  })
})

// ── LevenshteinMatcher — IMatcher wrapper ──────────────────────────────────────

describe('LevenshteinMatcher', () => {
  describe('match()', () => {
    it('exact match (distance 0) → true', () => {
      const m = new LevenshteinMatcher('hello', 2)
      expect(m.match('hello')).toBe(true)
    })

    it('distance 1 within maxDistance=2 → true', () => {
      const m = new LevenshteinMatcher('cat', 2)
      expect(m.match('car')).toBe(true) // substitution
      expect(m.match('cats')).toBe(true) // insertion
      expect(m.match('at')).toBe(true)   // deletion
    })

    it('distance exceeds maxDistance → false', () => {
      const m = new LevenshteinMatcher('kitten', 2)
      expect(m.match('sitting')).toBe(false) // distance = 3
    })

    it('maxDistance=0 only matches exact strings', () => {
      const m = new LevenshteinMatcher('exact', 0)
      expect(m.match('exact')).toBe(true)
      expect(m.match('exac')).toBe(false)
      expect(m.match('Exact')).toBe(true) // case-insensitive by default
    })
  })

  describe('case sensitivity', () => {
    it('case-insensitive by default', () => {
      const m = new LevenshteinMatcher('hello', 0)
      expect(m.match('HELLO')).toBe(true)
      expect(m.match('Hello')).toBe(true)
    })

    it('case-sensitive when caseSensitive=true', () => {
      const m = new LevenshteinMatcher('hello', 0, true)
      expect(m.match('HELLO')).toBe(false)
      expect(m.match('hello')).toBe(true)
    })
  })

  describe('defaults', () => {
    it('default maxDistance is 2', () => {
      const m = new LevenshteinMatcher('cat')
      expect(m.match('cars')).toBe(true)   // distance = 2
      expect(m.match('doors')).toBe(false)  // distance = 4
    })
  })
})
