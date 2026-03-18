/**
 * EmbeddingGenerator — Caching wrapper around IEmbeddingProvider with mandatory L2 normalization.
 *
 * All vectors returned by this class are L2-normalized (unit vectors, ||v|| = 1).
 * This invariant allows VectorStore to compute cosine similarity via a plain dot product:
 *
 *   cos(θ) = (A · B) / (||A|| × ||B||)
 *           = (A · B) / (1 × 1)   [since both are unit vectors]
 *           = A · B
 *
 * Ref: standard linear algebra identity for unit vectors.
 * Practical application in MIPS: Shrivastava & Li (2014),
 * "Asymmetric LSH (ALSH) for Sublinear Maximum Inner Product Search".
 *
 * @module @kevinsearch/agent
 */

import { SearchError } from '@kevinsearch/core'
import type { IEmbeddingProvider } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────

export interface EmbeddingGeneratorOptions {
  /** Underlying embedding provider (e.g. TransformersJSProvider, OpenAI). */
  provider: IEmbeddingProvider

  /**
   * Maximum number of cached text → normalized-vector entries.
   * Oldest entry is evicted (FIFO) when the limit is reached.
   * Default: 1000.
   */
  cacheSize?: number
}

// ─────────────────────────────────────────────────────────────
// EmbeddingGenerator
// ─────────────────────────────────────────────────────────────

/**
 * Wraps an `IEmbeddingProvider` with two value-add behaviours:
 *
 * 1. **L2 Normalization** — every returned vector is a unit vector.
 *    Enables VectorStore to use dot product in place of full cosine similarity.
 *
 * 2. **In-memory cache** — repeated calls for the same text are free.
 *    Cache uses the input text string as the key (Map value equality, O(n) lookup).
 *    FIFO eviction policy when `cacheSize` is reached.
 *
 * @example
 * ```typescript
 * const gen = new EmbeddingGenerator({
 *   provider: new TransformersJSProvider({ localModelPath: '/models/minilm' }),
 *   cacheSize: 5000,
 * })
 * const unitVector = await gen.embed('search query')
 * ```
 */
export class EmbeddingGenerator {
  private readonly _provider: IEmbeddingProvider
  private readonly _cacheSize: number
  /** text → L2-normalized vector. Map preserves insertion order for FIFO eviction. */
  private readonly _cache: Map<string, number[]> = new Map()

  constructor(options: EmbeddingGeneratorOptions) {
    this._provider = options.provider
    this._cacheSize = options.cacheSize ?? 1000
  }

  // ─────────────────────────────────────────────────────────
  // Identity — delegates to provider
  // ─────────────────────────────────────────────────────────

  /** Output vector dimensionality — delegates to the underlying provider. */
  get dimensions(): number {
    return this._provider.dimensions
  }

  /** Provider identifier — delegates to the underlying provider. */
  get provider(): string {
    return this._provider.provider
  }

  /** Number of text→vector entries currently held in the cache. */
  get cachedSize(): number {
    return this._cache.size
  }

  // ─────────────────────────────────────────────────────────
  // Cache management
  // ─────────────────────────────────────────────────────────

  /** Remove all cached entries. Useful after a corpus switch. */
  clearCache(): void {
    this._cache.clear()
  }

  // ─────────────────────────────────────────────────────────
  // L2 Normalization
  // ─────────────────────────────────────────────────────────

  /**
   * L2-normalize a vector to a unit vector (||v|| = 1).
   *
   * Formula:
   *   norm    = sqrt(Σ v[i]²)
   *   result[i] = v[i] / norm
   *
   * Special case: if `norm === 0` (zero vector) the input is returned as a copy
   * unchanged — the zero vector has no defined direction and cannot be normalized.
   *
   * @param vector - Input float vector of any length.
   * @returns New `number[]` with L2-normalized values.
   */
  normalize(vector: number[]): number[] {
    const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0))
    if (norm === 0) return [...vector]
    return vector.map((v) => v / norm)
  }

  // ─────────────────────────────────────────────────────────
  // Core embedding methods
  // ─────────────────────────────────────────────────────────

  /**
   * Embed a single text string.
   *
   * Flow: cache hit → return immediately.
   *       cache miss → call provider → L2-normalize → cache → return.
   *
   * @param text - Input text to embed.
   * @returns L2-normalized dense float vector of length `dimensions`.
   * @throws `SearchError('PROVIDER_CALL_FAILED')` on provider errors.
   */
  async embed(text: string): Promise<number[]> {
    const cached = this._cache.get(text)
    if (cached !== undefined) return cached

    let raw: number[]
    try {
      raw = await this._provider.embed(text)
    } catch (err) {
      // Re-throw SearchErrors as-is; wrap everything else.
      if (err instanceof SearchError) throw err
      throw new SearchError(
        `EmbeddingGenerator: provider.embed failed — ${String(err)}`,
        'PROVIDER_CALL_FAILED',
        { text },
      )
    }

    const normalized = this.normalize(raw)
    this._evictIfFull()
    this._cache.set(text, normalized)
    return normalized
  }

  /**
   * Embed a batch of text strings in parallel.
   * Each result is individually cached and L2-normalized.
   *
   * @param texts - Input texts to embed.
   * @returns Array of L2-normalized dense float vectors, one per input text.
   * @throws `SearchError('PROVIDER_CALL_FAILED')` on provider errors.
   */
  async embedBatch(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map((t) => this.embed(t)))
  }

  // ─────────────────────────────────────────────────────────
  // Private
  // ─────────────────────────────────────────────────────────

  /**
   * Evict the oldest cached entry (FIFO) when the cache is at capacity.
   * Must be called BEFORE inserting the new entry.
   */
  private _evictIfFull(): void {
    if (this._cache.size >= this._cacheSize) {
      // Map.keys() is an insertion-order iterator; first key = oldest entry.
      for (const key of this._cache.keys()) {
        this._cache.delete(key)
        break
      }
    }
  }
}
