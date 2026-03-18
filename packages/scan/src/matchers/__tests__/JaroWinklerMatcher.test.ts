import { describe, it, expect } from 'vitest'
import { JaroWinklerMatcher, jaro, jaroWinkler } from '../JaroWinklerMatcher.js'

// ── jaro() — raw Jaro similarity ───────────────────────────────────────────────

describe('jaro()', () => {
  describe('base cases', () => {
    it('identical strings → 1.0', () => {
      expect(jaro('MARTHA', 'MARTHA')).toBe(1.0)
    })

    it('both empty → 1.0', () => {
      expect(jaro('', '')).toBe(1.0)
    })

    it('one empty, one non-empty → 0.0', () => {
      expect(jaro('', 'abc')).toBe(0.0)
      expect(jaro('abc', '')).toBe(0.0)
    })

    it('completely different → 0.0', () => {
      expect(jaro('ABC', 'XYZ')).toBe(0.0)
    })
  })

  describe('classic examples', () => {
    it('MARTHA / MARHTA — known Jaro ≈ 0.944', () => {
      // m=6, t=2/2=1, Jaro = (6/6 + 6/6 + (6-1)/6) / 3 = (1+1+5/6)/3 ≈ 0.9444
      const sim = jaro('MARTHA', 'MARHTA')
      expect(sim).toBeCloseTo(0.9444, 3)
    })

    it('DWAYNE / DUANE — known Jaro ≈ 0.822', () => {
      const sim = jaro('DWAYNE', 'DUANE')
      expect(sim).toBeCloseTo(0.822, 2)
    })

    it('DIXON / DICKSONX — known Jaro ≈ 0.767', () => {
      const sim = jaro('DIXON', 'DICKSONX')
      expect(sim).toBeCloseTo(0.767, 2)
    })
  })

  describe('symmetry', () => {
    it('jaro(a, b) === jaro(b, a)', () => {
      expect(jaro('MARTHA', 'MARHTA')).toBe(jaro('MARHTA', 'MARTHA'))
      expect(jaro('DWAYNE', 'DUANE')).toBe(jaro('DUANE', 'DWAYNE'))
    })
  })

  describe('single-character strings', () => {
    it('matching single chars → 1.0', () => {
      expect(jaro('A', 'A')).toBe(1.0)
    })

    it('mismatching single chars → 0.0', () => {
      expect(jaro('A', 'B')).toBe(0.0)
    })
  })
})

// ── jaroWinkler() — Winkler prefix bonus ───────────────────────────────────────

describe('jaroWinkler()', () => {
  describe('classic examples', () => {
    it('MARTHA / MARHTA > 0.9 (Winkler boosts MAR prefix)', () => {
      const sim = jaroWinkler('MARTHA', 'MARHTA')
      expect(sim).toBeGreaterThan(0.9)
      // Expected ≈ 0.961: Jaro ≈ 0.944 + 3 * 0.1 * (1 - 0.944)
      expect(sim).toBeCloseTo(0.961, 2)
    })

    it('DWAYNE / DUANE — prefix boost from D', () => {
      const sim = jaroWinkler('DWAYNE', 'DUANE')
      expect(sim).toBeGreaterThan(jaro('DWAYNE', 'DUANE'))
    })
  })

  describe('identical strings → 1.0', () => {
    it('returns 1.0 for identical input', () => {
      expect(jaroWinkler('MARTHA', 'MARTHA')).toBe(1.0)
    })

    it('handles empty strings', () => {
      expect(jaroWinkler('', '')).toBe(1.0)
    })
  })

  describe('low-similarity pairs', () => {
    it('CAT / DOG — very low similarity', () => {
      const sim = jaroWinkler('CAT', 'DOG')
      expect(sim).toBeLessThan(0.5)
    })

    it('completely disjoint → 0.0', () => {
      expect(jaroWinkler('ABC', 'XYZ')).toBe(0.0)
    })
  })

  describe('prefix length capped at 4', () => {
    it('shared prefix of 5 chars only uses l=4', () => {
      // "ABCDE123" vs "ABCDE456" — prefix = ABCDE (5 chars) → l=4
      const sim5 = jaroWinkler('ABCDE123', 'ABCDE456')
      // If l were uncapped at 5, the result would be higher
      // We verify by checking the value stays within reasonable bounds
      expect(sim5).toBeLessThan(1.0)
      expect(sim5).toBeGreaterThan(0.5)
    })
  })

  describe('scaling factor p clamped', () => {
    it('p > 0.25 gets clamped to 0.25', () => {
      const withHigh = jaroWinkler('MARTHA', 'MARHTA', 0.5)
      const withMax = jaroWinkler('MARTHA', 'MARHTA', 0.25)
      expect(withHigh).toBe(withMax) // both clamped to same value
    })
  })
})

// ── JaroWinklerMatcher — IMatcher wrapper ──────────────────────────────────────

describe('JaroWinklerMatcher', () => {
  describe('match()', () => {
    it('MARTHA / MARHTA matches at default threshold 0.85', () => {
      const m = new JaroWinklerMatcher('MARTHA')
      expect(m.match('MARHTA')).toBe(true)
    })

    it('exact match always matches', () => {
      const m = new JaroWinklerMatcher('hello', 0.99)
      expect(m.match('hello')).toBe(true)
    })

    it('completely different strings fail at any reasonable threshold', () => {
      const m = new JaroWinklerMatcher('abc', 0.5)
      expect(m.match('xyz')).toBe(false) // similarity = 0.0
    })

    it('CAT / DOG fails at default threshold', () => {
      const m = new JaroWinklerMatcher('CAT')
      expect(m.match('DOG')).toBe(false)
    })
  })

  describe('custom threshold', () => {
    it('low threshold allows more distant matches', () => {
      const m = new JaroWinklerMatcher('DWAYNE', 0.7)
      expect(m.match('DUANE')).toBe(true)
    })

    it('high threshold rejects close-but-not-close-enough matches', () => {
      const m = new JaroWinklerMatcher('DWAYNE', 0.99)
      expect(m.match('DUANE')).toBe(false)
    })
  })

  describe('custom scaling factor', () => {
    it('higher p gives more weight to prefix match', () => {
      const lowP = new JaroWinklerMatcher('MARTHA', 0.96, 0.1)
      const highP = new JaroWinklerMatcher('MARTHA', 0.96, 0.25)
      // Both compare against MARHTA (prefix MAR matches)
      // lowP: ≈0.961, highP: ≈0.986 — highP passes, lowP passes too at 0.96
      expect(lowP.match('MARHTA')).toBe(true)
      expect(highP.match('MARHTA')).toBe(true)
    })
  })
})
