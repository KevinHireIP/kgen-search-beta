import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SearchError } from '@kevinsearch/core'
import type { IEmbeddingProvider } from '@kevinsearch/core'
import { EmbeddingGenerator } from '../EmbeddingGenerator.js'

// ─────────────────────────────────────────────────────────────
// Mock IEmbeddingProvider
// ─────────────────────────────────────────────────────────────

// Separate vi.fn() references for per-test inspection.
const mockEmbed = vi.fn<() => Promise<number[]>>()
const mockEmbedBatch = vi.fn<() => Promise<number[][]>>()

const mockProvider: IEmbeddingProvider = {
  embed: mockEmbed,
  embedBatch: mockEmbedBatch,
  dimensions: 4,
  provider: 'mock-provider',
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

/** Returns the L2 norm of a vector. A unit vector should return ≈ 1. */
const l2Norm = (v: number[]): number => Math.sqrt(v.reduce((sum, x) => sum + x * x, 0))

// ─────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────

describe('EmbeddingGenerator', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    // Default: provider returns a non-normalized vector [3, 4, 0, 0] (norm = 5)
    mockEmbed.mockResolvedValue([3, 4, 0, 0])
  })

  // ── Construction ─────────────────────────────────────────────

  it('constructs without error', () => {
    expect(() => new EmbeddingGenerator({ provider: mockProvider })).not.toThrow()
  })

  it('exposes dimensions from provider', () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    expect(gen.dimensions).toBe(4)
  })

  it('exposes provider identifier from provider', () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    expect(gen.provider).toBe('mock-provider')
  })

  // ── normalize() ───────────────────────────────────────────────

  it('normalize([3, 4, 0, 0]) → [0.6, 0.8, 0, 0] (L2 norm = 5)', () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    const result = gen.normalize([3, 4, 0, 0])
    expect(result[0]).toBeCloseTo(0.6)
    expect(result[1]).toBeCloseTo(0.8)
    expect(result[2]).toBeCloseTo(0)
    expect(result[3]).toBeCloseTo(0)
  })

  it('normalize([0, 0, 0]) → [0, 0, 0] (zero vector unchanged)', () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    expect(gen.normalize([0, 0, 0])).toEqual([0, 0, 0])
  })

  it('normalize returns a new array (does not mutate input)', () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    const input = [1, 0]
    const result = gen.normalize(input)
    expect(result).not.toBe(input)
  })

  it('normalize([1, 0]) returns a unit vector (||v|| ≈ 1)', () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    const result = gen.normalize([1, 0])
    expect(l2Norm(result)).toBeCloseTo(1)
  })

  it('normalize on already-unit vector is idempotent', () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    const unit = [0.6, 0.8]
    const result = gen.normalize(unit)
    expect(result[0]).toBeCloseTo(0.6)
    expect(result[1]).toBeCloseTo(0.8)
  })

  // ── embed() ───────────────────────────────────────────────────

  it('calls provider.embed with the input text', async () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    await gen.embed('hello world')
    expect(mockEmbed).toHaveBeenCalledWith('hello world')
    expect(mockEmbed).toHaveBeenCalledTimes(1)
  })

  it('embed returns an L2-normalized vector (unit vector)', async () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    const result = await gen.embed('any text')
    expect(l2Norm(result)).toBeCloseTo(1)
  })

  it('embed returns the same normalized values on repeated calls (cache hit)', async () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    const first = await gen.embed('cached text')
    const second = await gen.embed('cached text')
    // Same object reference — returned from cache
    expect(first).toBe(second)
    // Provider called only once
    expect(mockEmbed).toHaveBeenCalledTimes(1)
  })

  it('embed calls provider again for different texts', async () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    await gen.embed('text-a')
    await gen.embed('text-b')
    expect(mockEmbed).toHaveBeenCalledTimes(2)
  })

  it('cachedSize increases after each unique embed call', async () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    expect(gen.cachedSize).toBe(0)
    await gen.embed('text-1')
    expect(gen.cachedSize).toBe(1)
    await gen.embed('text-2')
    expect(gen.cachedSize).toBe(2)
    // Cache hit — size stays 2
    await gen.embed('text-1')
    expect(gen.cachedSize).toBe(2)
  })

  it('evicts the oldest entry (FIFO) when cacheSize is exceeded', async () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider, cacheSize: 2 })

    await gen.embed('text-a') // call 1
    await gen.embed('text-b') // call 2
    // Cache is full: {text-a, text-b}
    await gen.embed('text-c') // call 3 — evicts 'text-a', cache: {text-b, text-c}

    expect(gen.cachedSize).toBe(2)

    // 'text-a' was evicted — provider must be called again
    await gen.embed('text-a') // call 4
    expect(mockEmbed).toHaveBeenCalledTimes(4)
  })

  it('clearCache empties all cached entries', async () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    await gen.embed('x')
    await gen.embed('y')
    gen.clearCache()
    expect(gen.cachedSize).toBe(0)
  })

  it('re-fetches from provider after clearCache', async () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    await gen.embed('cached')
    gen.clearCache()
    await gen.embed('cached') // cache miss after clear
    expect(mockEmbed).toHaveBeenCalledTimes(2)
  })

  it('wraps non-SearchError provider errors in SearchError PROVIDER_CALL_FAILED', async () => {
    mockEmbed.mockRejectedValue(new Error('network timeout'))
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    await expect(gen.embed('error text')).rejects.toBeInstanceOf(SearchError)
    await expect(gen.embed('error text')).rejects.toMatchObject({
      code: 'PROVIDER_CALL_FAILED',
    })
  })

  it('re-throws SearchError from provider as-is', async () => {
    const original = new SearchError('provider down', 'PROVIDER_CALL_FAILED')
    mockEmbed.mockRejectedValue(original)
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    await expect(gen.embed('failing')).rejects.toBe(original)
  })

  // ── embedBatch() ──────────────────────────────────────────────

  it('embedBatch returns one normalized vector per text', async () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    const results = await gen.embedBatch(['a', 'b', 'c'])
    expect(results).toHaveLength(3)
    for (const vec of results) {
      expect(l2Norm(vec)).toBeCloseTo(1)
    }
  })

  it('embedBatch returns empty array for empty input', async () => {
    const gen = new EmbeddingGenerator({ provider: mockProvider })
    expect(await gen.embedBatch([])).toEqual([])
  })
})
