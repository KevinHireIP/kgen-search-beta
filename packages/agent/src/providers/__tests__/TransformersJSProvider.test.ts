import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { SearchError } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// Mock @xenova/transformers BEFORE importing the provider.
// vi.mock() is hoisted automatically by Vitest, so this runs
// before any `import` in this file.
// ─────────────────────────────────────────────────────────────

// vi.hoisted() is evaluated before any imports and before vi.mock factories,
// so variables declared here are safely accessible inside vi.mock() factories.
// Use a plain number[] (not Float32Array) to avoid float32 ↔ float64 precision drift
// when comparing mock return values against exact JS numbers in assertions.
const { DEFAULT_VECTOR } = vi.hoisted(() => ({
  DEFAULT_VECTOR: [0.1, 0.2, 0.3] as number[],
}))

vi.mock('@xenova/transformers', () => ({
  pipeline: vi.fn().mockResolvedValue(
    vi.fn().mockResolvedValue({ data: DEFAULT_VECTOR }),
  ),
}))

// Import AFTER vi.mock so TypeScript resolves the module correctly
import { pipeline } from '@xenova/transformers'
import { TransformersJSProvider } from '../TransformersJSProvider.js'

// ─────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────

describe('TransformersJSProvider', () => {
  beforeEach(() => {
    // Re-establish default mock so each test starts with a clean, working pipeline.
    // vi.resetAllMocks() (below) clears implementations, so we must re-apply the default.
    vi.mocked(pipeline).mockResolvedValue(
      vi.fn().mockResolvedValue({ data: DEFAULT_VECTOR }) as never,
    )
  })

  afterEach(() => {
    // resetAllMocks clears implementations (unlike clearAllMocks which only clears call counts).
    // This prevents mock state from one test leaking into the next via mockResolvedValue.
    vi.resetAllMocks()
  })

  // ── Construction + validation ────────────────────────────────

  it('constructs successfully with valid localModelPath', () => {
    expect(
      () => new TransformersJSProvider({ localModelPath: '/models/minilm' }),
    ).not.toThrow()
  })

  it('throws PROVIDER_NOT_CONFIGURED when localModelPath is empty string', () => {
    expect(() => new TransformersJSProvider({ localModelPath: '' })).toThrow(SearchError)
    try {
      new TransformersJSProvider({ localModelPath: '' })
    } catch (err) {
      expect(err).toBeInstanceOf(SearchError)
      if (err instanceof SearchError) {
        expect(err.code).toBe('PROVIDER_NOT_CONFIGURED')
      }
    }
  })

  it('throws PROVIDER_NOT_CONFIGURED when options object has no localModelPath (TS bypass)', () => {
    // Simulates a JS caller that forgets to pass the required field
    expect(
      () => new TransformersJSProvider({} as { localModelPath: string }),
    ).toThrow(SearchError)
  })

  it('defaults dimensions to 384', () => {
    const p = new TransformersJSProvider({ localModelPath: '/models/minilm' })
    expect(p.dimensions).toBe(384)
  })

  it('accepts custom dimensions', () => {
    const p = new TransformersJSProvider({ localModelPath: '/models/minilm', dimensions: 768 })
    expect(p.dimensions).toBe(768)
  })

  it('exposes localModelPath as provider identifier', () => {
    const p = new TransformersJSProvider({ localModelPath: '/models/minilm' })
    expect(p.provider).toBe('/models/minilm')
  })

  // ── Pipeline initialization ──────────────────────────────────

  it('calls @xenova/transformers pipeline with local_files_only: true', async () => {
    const p = new TransformersJSProvider({ localModelPath: '/models/minilm' })
    await p.embed('test')

    expect(pipeline).toHaveBeenCalledWith(
      'feature-extraction',
      '/models/minilm',
      { local_files_only: true },
    )
  })

  it('initialises the pipeline only once across multiple embed calls', async () => {
    const p = new TransformersJSProvider({ localModelPath: '/models/minilm' })
    await p.embed('first')
    await p.embed('second')
    await p.embed('third')

    // pipeline factory should have been invoked only once
    expect(pipeline).toHaveBeenCalledTimes(1)
  })

  // ── embed() ─────────────────────────────────────────────────

  it('returns Float32Array data as number[]', async () => {
    const p = new TransformersJSProvider({ localModelPath: '/models/minilm' })
    const result = await p.embed('hello world')
    // DEFAULT_VECTOR is a plain number[] so there is no float32 precision drift.
    expect(result).toEqual(DEFAULT_VECTOR)
    expect(Array.isArray(result)).toBe(true)
  })

  it('calls the underlying pipeline with pooling mean and normalize', async () => {
    const mockEmbed = vi.fn().mockResolvedValue({ data: DEFAULT_VECTOR as number[] })
    vi.mocked(pipeline).mockResolvedValue(mockEmbed as never)

    const p = new TransformersJSProvider({ localModelPath: '/models/test' })
    await p.embed('test query')

    expect(mockEmbed).toHaveBeenCalledWith('test query', { pooling: 'mean', normalize: true })
  })

  it('wraps pipeline errors in SearchError PROVIDER_CALL_FAILED', async () => {
    const mockEmbed = vi.fn().mockRejectedValue(new Error('out of memory'))
    vi.mocked(pipeline).mockResolvedValue(mockEmbed as never)

    const p = new TransformersJSProvider({ localModelPath: '/models/test' })
    await expect(p.embed('query')).rejects.toMatchObject({ code: 'PROVIDER_CALL_FAILED' })
    await expect(p.embed('query')).rejects.toBeInstanceOf(SearchError)
  })

  // ── embedBatch() ─────────────────────────────────────────────

  it('returns one vector per input text', async () => {
    const p = new TransformersJSProvider({ localModelPath: '/models/minilm' })
    const results = await p.embedBatch(['hello', 'world', 'test'])
    expect(results).toHaveLength(3)
    for (const vec of results) {
      expect(vec).toEqual(DEFAULT_VECTOR)
    }
  })

  it('returns empty array for empty batch', async () => {
    const p = new TransformersJSProvider({ localModelPath: '/models/minilm' })
    const results = await p.embedBatch([])
    expect(results).toEqual([])
  })

  it('embedBatch calls embed for each item', async () => {
    // Each call to the underlying fn returns a different vector.
    // Use plain number[] (not Float32Array) to avoid float32 ↔ float64 precision drift.
    let callCount = 0
    const mockEmbed = vi.fn().mockImplementation(async () => {
      callCount++
      // Use integer division (callCount / 10) not multiplication (callCount * 0.1).
      // 3 * 0.1 === 0.30000000000000004 in float64; 3 / 10 === 0.3 exactly.
      return { data: [callCount / 10] as number[] }
    })
    vi.mocked(pipeline).mockResolvedValue(mockEmbed as never)

    const p = new TransformersJSProvider({ localModelPath: '/models/test' })
    const results = await p.embedBatch(['a', 'b', 'c'])

    // Promise.all preserves insertion order; _initPromise dedup ensures pipeline() is
    // called only once, so mockEmbed increments callCount sequentially: 1 → 2 → 3.
    expect(results[0]).toEqual([0.1])
    expect(results[1]).toEqual([0.2])
    expect(results[2]).toEqual([0.3])
  })
})
