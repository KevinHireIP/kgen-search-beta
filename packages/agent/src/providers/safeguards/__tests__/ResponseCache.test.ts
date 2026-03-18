import { describe, it, expect, vi, afterEach } from 'vitest'
import { ResponseCache } from '../ResponseCache.js'

describe('ResponseCache', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  // ── Construction ────────────────────────────────────────────

  it('defaults to 5-minute TTL', () => {
    const cache = new ResponseCache()
    expect(cache.ttlMs).toBe(5 * 60_000)
  })

  it('accepts custom TTL', () => {
    const cache = new ResponseCache({ ttlMs: 1_000 })
    expect(cache.ttlMs).toBe(1_000)
  })

  it('starts empty', () => {
    const cache = new ResponseCache()
    expect(cache.size).toBe(0)
  })

  // ── Cache miss ──────────────────────────────────────────────

  it('returns undefined for unknown key', () => {
    const cache = new ResponseCache()
    expect(cache.get('unknown prompt', 'llama3')).toBeUndefined()
  })

  it('returns undefined for different prompt', () => {
    const cache = new ResponseCache()
    cache.set('hello', 'llama3', 'world')
    expect(cache.get('goodbye', 'llama3')).toBeUndefined()
  })

  it('returns undefined for different model', () => {
    const cache = new ResponseCache()
    cache.set('hello', 'llama3', 'world')
    expect(cache.get('hello', 'gpt-4')).toBeUndefined()
  })

  // ── Cache hit ───────────────────────────────────────────────

  it('returns stored value on exact hit', () => {
    const cache = new ResponseCache()
    cache.set('hello', 'llama3', 'world')
    expect(cache.get('hello', 'llama3')).toBe('world')
  })

  it('differentiates entries by model', () => {
    const cache = new ResponseCache()
    cache.set('hello', 'llama3', 'response-1')
    cache.set('hello', 'gpt-4', 'response-2')
    expect(cache.get('hello', 'llama3')).toBe('response-1')
    expect(cache.get('hello', 'gpt-4')).toBe('response-2')
  })

  it('differentiates entries by prompt', () => {
    const cache = new ResponseCache()
    cache.set('foo', 'llama3', 'result-foo')
    cache.set('bar', 'llama3', 'result-bar')
    expect(cache.get('foo', 'llama3')).toBe('result-foo')
    expect(cache.get('bar', 'llama3')).toBe('result-bar')
  })

  it('overwrites existing entry on set', () => {
    const cache = new ResponseCache()
    cache.set('hello', 'llama3', 'old')
    cache.set('hello', 'llama3', 'new')
    expect(cache.get('hello', 'llama3')).toBe('new')
  })

  // ── TTL expiry ──────────────────────────────────────────────

  it('returns value before TTL expires', () => {
    vi.useFakeTimers()
    const cache = new ResponseCache({ ttlMs: 1_000 })
    cache.set('hello', 'llama3', 'world')
    vi.advanceTimersByTime(999)
    expect(cache.get('hello', 'llama3')).toBe('world')
  })

  it('returns undefined after TTL expires', () => {
    vi.useFakeTimers()
    const cache = new ResponseCache({ ttlMs: 1_000 })
    cache.set('hello', 'llama3', 'world')
    vi.advanceTimersByTime(1_001)
    expect(cache.get('hello', 'llama3')).toBeUndefined()
  })

  it('evicts expired entry from store on read', () => {
    vi.useFakeTimers()
    const cache = new ResponseCache({ ttlMs: 500 })
    cache.set('hello', 'llama3', 'world')
    expect(cache.size).toBe(1)
    vi.advanceTimersByTime(600)
    cache.get('hello', 'llama3') // triggers eviction
    expect(cache.size).toBe(0)
  })

  // ── clear() ─────────────────────────────────────────────────

  it('clear() removes all entries', () => {
    const cache = new ResponseCache()
    cache.set('a', 'llama3', '1')
    cache.set('b', 'llama3', '2')
    cache.clear()
    expect(cache.size).toBe(0)
    expect(cache.get('a', 'llama3')).toBeUndefined()
  })
})
