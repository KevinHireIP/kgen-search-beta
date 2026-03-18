import { describe, it, expect, vi } from 'vitest'
import { CompositeScanner } from '../CompositeScanner.js'
import type { IMatcher } from '../IMatcher.js'

// ── helpers ───────────────────────────────────────────────────────────────────

/** Creates a mock IMatcher that always returns the given value and tracks calls. */
function stubMatcher(returns: boolean): IMatcher & { calls: number } {
  const m = {
    calls: 0,
    match(_text: string): boolean {
      m.calls++
      return returns
    },
  }
  return m
}

// ── AND operator ─────────────────────────────────────────────────────────────

describe('CompositeScanner — AND (default)', () => {
  it('returns true when all matchers return true', () => {
    const cs = new CompositeScanner([stubMatcher(true), stubMatcher(true)], 'and')
    expect(cs.match('anything')).toBe(true)
  })

  it('returns false when first matcher returns false', () => {
    const cs = new CompositeScanner([stubMatcher(false), stubMatcher(true)], 'and')
    expect(cs.match('anything')).toBe(false)
  })

  it('returns false when last matcher returns false', () => {
    const cs = new CompositeScanner([stubMatcher(true), stubMatcher(false)], 'and')
    expect(cs.match('anything')).toBe(false)
  })

  it('returns false when all matchers return false', () => {
    const cs = new CompositeScanner([stubMatcher(false), stubMatcher(false)], 'and')
    expect(cs.match('anything')).toBe(false)
  })

  it('AND short-circuits: second matcher is NOT called when first returns false', () => {
    const first = stubMatcher(false)
    const second = stubMatcher(true)
    const cs = new CompositeScanner([first, second], 'and')
    cs.match('test')
    expect(first.calls).toBe(1)
    expect(second.calls).toBe(0) // ← short-circuited
  })

  it('AND does NOT short-circuit when first is true', () => {
    const first = stubMatcher(true)
    const second = stubMatcher(true)
    const cs = new CompositeScanner([first, second], 'and')
    cs.match('test')
    expect(first.calls).toBe(1)
    expect(second.calls).toBe(1) // ← both evaluated
  })

  it('empty array with AND → true (vacuously true)', () => {
    expect(new CompositeScanner([], 'and').match('anything')).toBe(true)
  })

  it('single matcher AND — delegates correctly', () => {
    expect(new CompositeScanner([stubMatcher(true)], 'and').match('x')).toBe(true)
    expect(new CompositeScanner([stubMatcher(false)], 'and').match('x')).toBe(false)
  })
})

// ── OR operator ──────────────────────────────────────────────────────────────

describe('CompositeScanner — OR', () => {
  it('returns true when first matcher returns true', () => {
    const cs = new CompositeScanner([stubMatcher(true), stubMatcher(false)], 'or')
    expect(cs.match('anything')).toBe(true)
  })

  it('returns true when last matcher returns true', () => {
    const cs = new CompositeScanner([stubMatcher(false), stubMatcher(true)], 'or')
    expect(cs.match('anything')).toBe(true)
  })

  it('returns false when all matchers return false', () => {
    const cs = new CompositeScanner([stubMatcher(false), stubMatcher(false)], 'or')
    expect(cs.match('anything')).toBe(false)
  })

  it('OR short-circuits: second matcher is NOT called when first returns true', () => {
    const first = stubMatcher(true)
    const second = stubMatcher(false)
    const cs = new CompositeScanner([first, second], 'or')
    cs.match('test')
    expect(first.calls).toBe(1)
    expect(second.calls).toBe(0) // ← short-circuited
  })

  it('OR does NOT short-circuit when first is false', () => {
    const first = stubMatcher(false)
    const second = stubMatcher(false)
    const cs = new CompositeScanner([first, second], 'or')
    cs.match('test')
    expect(first.calls).toBe(1)
    expect(second.calls).toBe(1) // ← both evaluated to find a true
  })

  it('empty array with OR → false (vacuously false)', () => {
    expect(new CompositeScanner([], 'or').match('anything')).toBe(false)
  })

  it('single matcher OR — delegates correctly', () => {
    expect(new CompositeScanner([stubMatcher(true)], 'or').match('x')).toBe(true)
    expect(new CompositeScanner([stubMatcher(false)], 'or').match('x')).toBe(false)
  })
})

// ── Default operator ─────────────────────────────────────────────────────────

describe('CompositeScanner — default operator is AND', () => {
  it('default (no operator arg) behaves as AND', () => {
    const first = stubMatcher(false)
    const second = stubMatcher(true)
    const cs = new CompositeScanner([first, second]) // no operator specified
    expect(cs.match('test')).toBe(false)
    expect(second.calls).toBe(0) // AND short-circuited
  })
})

// ── Integration test with real matchers ──────────────────────────────────────

describe('CompositeScanner — integration with real IMatcher implementations', () => {
  it('AND: GlobMatcher and ExactMatcher', async () => {
    const { GlobMatcher } = await import('../GlobMatcher.js')
    const { ExactMatcher } = await import('../ExactMatcher.js')
    // Must start with 'hello' AND be exactly 'hello'
    const cs = new CompositeScanner([
      new GlobMatcher('hello*'),
      new ExactMatcher('hello'),
    ], 'and')
    expect(cs.match('hello')).toBe(true)
    expect(cs.match('hello world')).toBe(false) // glob passes, exact fails
  })

  it('OR: ExactMatcher or PhoneticMatcher', async () => {
    const { ExactMatcher } = await import('../ExactMatcher.js')
    const { PhoneticMatcher } = await import('../PhoneticMatcher.js')
    const cs = new CompositeScanner([
      new ExactMatcher('Smith'),
      new PhoneticMatcher('Smith'),  // also matches 'Smyth'
    ], 'or')
    expect(cs.match('Smith')).toBe(true) // exact match
    expect(cs.match('Smyth')).toBe(true) // phonetic match
    expect(cs.match('Jones')).toBe(false) // neither
  })
})
