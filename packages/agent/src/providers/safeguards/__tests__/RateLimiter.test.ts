import { describe, it, expect, vi, afterEach } from 'vitest'
import { SearchError } from '@kevinsearch/core'
import { RateLimiter } from '../RateLimiter.js'

describe('RateLimiter', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  // ── Construction ────────────────────────────────────────────

  it('defaults to 100 capacity and 60 000 ms window', () => {
    const limiter = new RateLimiter()
    expect(limiter.capacity).toBe(100)
    expect(limiter.windowMs).toBe(60_000)
  })

  it('accepts custom capacity and windowMs', () => {
    const limiter = new RateLimiter({ capacity: 10, windowMs: 1_000 })
    expect(limiter.capacity).toBe(10)
    expect(limiter.windowMs).toBe(1_000)
  })

  it('starts with full bucket — available === capacity', () => {
    const limiter = new RateLimiter({ capacity: 50, windowMs: 1_000 })
    expect(limiter.available).toBe(50)
  })

  // ── Normal consumption ───────────────────────────────────────

  it('allows consuming tokens up to capacity', () => {
    const limiter = new RateLimiter({ capacity: 3, windowMs: 60_000 })
    expect(() => limiter.consume()).not.toThrow()
    expect(() => limiter.consume()).not.toThrow()
    expect(() => limiter.consume()).not.toThrow()
  })

  it('decrements available tokens on each consume', () => {
    const limiter = new RateLimiter({ capacity: 5, windowMs: 60_000 })
    limiter.consume()
    limiter.consume()
    expect(limiter.available).toBe(3)
  })

  // ── Rate limit exceeded ──────────────────────────────────────

  it('throws SearchError when bucket is exhausted', () => {
    const limiter = new RateLimiter({ capacity: 2, windowMs: 60_000 })
    limiter.consume()
    limiter.consume()
    expect(() => limiter.consume()).toThrow(SearchError)
  })

  it('thrown error has code RATE_LIMIT_EXCEEDED', () => {
    const limiter = new RateLimiter({ capacity: 1, windowMs: 60_000 })
    limiter.consume()
    try {
      limiter.consume()
      expect.fail('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(SearchError)
      if (err instanceof SearchError) {
        expect(err.code).toBe('RATE_LIMIT_EXCEEDED')
        expect(err.context).toMatchObject({ available: 0, requested: 1 })
      }
    }
  })

  it('allows multi-token consume when bucket has enough', () => {
    const limiter = new RateLimiter({ capacity: 10, windowMs: 60_000 })
    expect(() => limiter.consume(5)).not.toThrow()
    expect(limiter.available).toBe(5)
  })

  it('throws when requesting more tokens than available', () => {
    const limiter = new RateLimiter({ capacity: 3, windowMs: 60_000 })
    limiter.consume(3)
    expect(() => limiter.consume(2)).toThrow(SearchError)
  })

  // ── Refill (requires fake timers) ───────────────────────────

  it('refills fully after one complete window', () => {
    vi.useFakeTimers()
    const limiter = new RateLimiter({ capacity: 2, windowMs: 1_000 })
    limiter.consume()
    limiter.consume()
    // bucket empty
    expect(() => limiter.consume()).toThrow(SearchError)

    vi.advanceTimersByTime(1_000)
    // full refill
    expect(() => limiter.consume()).not.toThrow()
    expect(() => limiter.consume()).not.toThrow()
  })

  it('partially refills proportional to elapsed time', () => {
    vi.useFakeTimers()
    const limiter = new RateLimiter({ capacity: 100, windowMs: 1_000 })
    // drain all tokens
    for (let i = 0; i < 100; i++) limiter.consume()
    expect(() => limiter.consume()).toThrow(SearchError)

    // advance half window → ~50 tokens refilled
    vi.advanceTimersByTime(500)
    for (let i = 0; i < 50; i++) {
      expect(() => limiter.consume()).not.toThrow()
    }
    // now empty again
    expect(() => limiter.consume()).toThrow(SearchError)
  })

  it('does not exceed capacity on over-refill', () => {
    vi.useFakeTimers()
    const limiter = new RateLimiter({ capacity: 10, windowMs: 1_000 })
    // advance 10x the window
    vi.advanceTimersByTime(10_000)
    expect(limiter.available).toBe(10) // capped at capacity
  })
})
