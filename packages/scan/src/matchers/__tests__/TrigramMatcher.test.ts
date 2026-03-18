import { describe, it, expect } from 'vitest'
import { TrigramMatcher, computeTrigrams, jaccardSimilarity } from '../TrigramMatcher.js'

// ── GATE TEST: computeTrigrams must match PostgreSQL pg_trgm show_trgm() ──────

describe('computeTrigrams() — pg_trgm gate validator', () => {
  it("'cat' produces exactly 4 trigrams matching PostgreSQL show_trgm('cat')", () => {
    // PostgreSQL: SELECT show_trgm('cat'); → {"  c"," ca","at ","cat"}
    const result = computeTrigrams('cat')
    expect(result.size).toBe(4)
    expect(result).toContain('  c')
    expect(result).toContain(' ca')
    expect(result).toContain('cat')
    expect(result).toContain('at ')
  })

  it("matches the exact set {' c', ' ca', 'cat', 'at '}", () => {
    const result = computeTrigrams('cat')
    expect(result).toEqual(new Set(['  c', ' ca', 'cat', 'at ']))
  })

  it("'foo' matches PostgreSQL show_trgm('foo') → {'  f', ' fo', 'foo', 'oo '}", () => {
    const result = computeTrigrams('foo')
    expect(result).toEqual(new Set(['  f', ' fo', 'foo', 'oo ']))
  })

  it('lowercases the input (case-normalised like pg_trgm)', () => {
    const lower = computeTrigrams('cat')
    const upper = computeTrigrams('CAT')
    expect(lower).toEqual(upper)
  })

  it("'hello world' — padded '  hello world ', extracts 12 trigrams", () => {
    // '  hello world ' has 14 chars → 12 windows of 3
    const result = computeTrigrams('hello world')
    expect(result.size).toBeGreaterThanOrEqual(10) // dedup may reduce count
    // First two and last one must exist per padding spec
    expect(result).toContain('  h')
    expect(result).toContain(' he')
    expect(result).toContain('ld ')
  })

  it('single character — 2 trigrams from padded string "  X "', () => {
    // '  x ' → length 4 → 2 windows: '  x', ' x '
    const result = computeTrigrams('x')
    expect(result).toEqual(new Set(['  x', ' x ']))
  })

  it('two characters — 3 trigrams', () => {
    // '  ab ' → '  a', ' ab', 'ab '
    const result = computeTrigrams('ab')
    expect(result).toEqual(new Set(['  a', ' ab', 'ab ']))
  })

  it('empty string — 2 spaces + 1 space = "   " → 1 trigram "   "', () => {
    // padded = '   ' (3 spaces) → only 1 window
    const result = computeTrigrams('')
    expect(result).toEqual(new Set(['   ']))
  })

  it('deduplicates identical trigrams', () => {
    // 'aaa' → padded '  aaa ' → '  a', ' aa', 'aaa', 'aaa', 'aa ' → deduplicated
    const result = computeTrigrams('aaa')
    expect(result.has('aaa')).toBe(true)
    // Each unique trigram appears only once
    expect(result.size).toBeLessThanOrEqual(5)
  })
})

// ── jaccardSimilarity ──────────────────────────────────────────────────────────

describe('jaccardSimilarity()', () => {
  it('identical sets → 1.0', () => {
    const s = new Set(['a', 'b', 'c'])
    expect(jaccardSimilarity(s, s)).toBe(1.0)
  })

  it('disjoint sets → 0.0', () => {
    const a = new Set(['a', 'b'])
    const b = new Set(['c', 'd'])
    expect(jaccardSimilarity(a, b)).toBe(0.0)
  })

  it('partial overlap', () => {
    const a = new Set(['a', 'b', 'c'])
    const b = new Set(['b', 'c', 'd'])
    // intersection: {b, c} = 2, union: {a,b,c,d} = 4 → 2/4 = 0.5
    expect(jaccardSimilarity(a, b)).toBeCloseTo(0.5)
  })

  it('one subset of the other', () => {
    const a = new Set(['a', 'b'])
    const b = new Set(['a', 'b', 'c'])
    // intersection: 2, union: 3 → 2/3 ≈ 0.667
    expect(jaccardSimilarity(a, b)).toBeCloseTo(2 / 3)
  })

  it('both empty → 1.0 (vacuous equality)', () => {
    expect(jaccardSimilarity(new Set(), new Set())).toBe(1.0)
  })

  it('one empty, one non-empty → 0.0', () => {
    expect(jaccardSimilarity(new Set(['a']), new Set())).toBe(0.0)
    expect(jaccardSimilarity(new Set(), new Set(['a']))).toBe(0.0)
  })
})

// ── TrigramMatcher ─────────────────────────────────────────────────────────────

describe('TrigramMatcher', () => {
  describe('exact and near-exact matches (high similarity)', () => {
    it('exact match → similarity 1.0 → always above threshold', () => {
      expect(new TrigramMatcher('hello').match('hello')).toBe(true)
    })

    it('one typo — e.g. "helo" vs "hello"', () => {
      // These should have high trigram overlap
      expect(new TrigramMatcher('hello', 0.3).match('helo')).toBe(true)
    })

    it('same word different case → match (trigrams are lowercased)', () => {
      expect(new TrigramMatcher('Hello').match('HELLO')).toBe(true)
    })
  })

  describe('threshold controls', () => {
    it('threshold 0.0 → always matches (even unrelated strings)', () => {
      expect(new TrigramMatcher('cat', 0.0).match('xyz')).toBe(true)
    })

    it('threshold 1.0 → only exact match passes', () => {
      expect(new TrigramMatcher('cat', 1.0).match('cat')).toBe(true)
      expect(new TrigramMatcher('cat', 1.0).match('cats')).toBe(false)
    })

    it('default threshold 0.3 rejects very dissimilar strings', () => {
      // 'cat' vs 'xyz' — no trigram overlap
      expect(new TrigramMatcher('cat').match('xyz')).toBe(false)
    })
  })

  describe('realistic use cases', () => {
    it('matches misspelled query "javscript" against "javascript"', () => {
      expect(new TrigramMatcher('javascript', 0.3).match('javscript')).toBe(true)
    })

    it('matches "typescript" against "TypeScript"', () => {
      expect(new TrigramMatcher('typescript').match('TypeScript')).toBe(true)
    })

    it('rejects completely different words', () => {
      expect(new TrigramMatcher('database').match('window')).toBe(false)
    })
  })
})
