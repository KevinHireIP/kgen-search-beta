/**
 * VectorStore — Brute-force in-memory vector database.
 *
 * ARCHITECTURAL DECISION — Brute-force over HNSW/FAISS:
 * For datasets ≤ 10 000 vectors, a linear scan over a contiguous Float32Array block
 * outperforms graph-based ANN indexes in:
 *   - Startup time  (HNSW graph construction is O(n log n))
 *   - Memory safety (no pointer graph, pure typed array)
 *   - Correctness   (100% recall — no approximation errors)
 *   - Code simplicity (~80 LOC vs ~2 000 LOC for HNSW)
 * Re-evaluate at Phase 5 if > 100K vectors are required.
 *
 * COSINE SIMILARITY VIA DOT PRODUCT:
 * All vectors entering this store should be L2-normalized (via EmbeddingGenerator).
 * For unit vectors:  cos(θ) = A·B / (||A|| × ||B||) = A·B / 1 = A·B
 * Therefore dot product IS cosine similarity — no sqrt required.
 * Ref: Standard linear algebra identity.
 *
 * @module @kevinsearch/agent
 */

import { SearchError } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// Public types
// ─────────────────────────────────────────────────────────────

/**
 * One item in the ranked list returned by `VectorStore.search()`.
 */
export interface VectorSearchResult {
  /** Document identifier — matches the `id` passed to `insert()`. */
  id: string

  /**
   * Similarity score in [−1, 1] for L2-normalized input.
   * Equals cosine similarity when both query and stored vectors are unit vectors.
   * Higher is more similar.
   */
  score: number
}

// ─────────────────────────────────────────────────────────────
// VectorStore
// ─────────────────────────────────────────────────────────────

/**
 * In-memory key-value store mapping document IDs to dense float vectors.
 * Supports O(n×d) nearest-neighbour search via dot product.
 *
 * @example
 * ```typescript
 * const store = new VectorStore()
 * store.insert('doc-1', unitVector)
 * store.insert('doc-2', anotherVector)
 * const results = store.search(queryVector, 10)
 * // results[0].id === most-similar document id
 * ```
 */
export class VectorStore {
  /**
   * id → Float32Array mapping.
   * Float32Array uses ~4 bytes/element vs ~8 bytes for V8 heap numbers.
   * Map preserves insertion order for deterministic iteration.
   */
  private readonly _store: Map<string, Float32Array> = new Map()

  /** Maximum number of vectors before insert() rejects. Default: 10 000. */
  private readonly _maxCapacity: number

  constructor(options?: { maxCapacity?: number }) {
    this._maxCapacity = options?.maxCapacity ?? 10_000
  }

  // ─────────────────────────────────────────────────────────
  // Mutators
  // ─────────────────────────────────────────────────────────

  /**
   * Insert or replace a vector by document ID.
   *
   * Converts `number[]` to `Float32Array` to reduce RAM by ~4× vs V8 heap arrays.
   * Input should be L2-normalized (via `EmbeddingGenerator.embed()`) for correct scores.
   *
   * @param id - Unique document identifier (e.g. a primary key or UUID).
   * @param vector - Dense float vector. Length must match the embedding model dimensions.
   */
  insert(id: string, vector: number[]): void {
    if (!this._store.has(id) && this._store.size >= this._maxCapacity) {
      console.warn(
        `[VectorStore] maxCapacity (${this._maxCapacity}) reached — ignoring insert for "${id}". ` +
        'Consider upgrading to pgvector for larger datasets.',
      )
      return
    }
    this._store.set(id, new Float32Array(vector))
  }

  /**
   * Remove a vector by document ID.
   * No-op if the ID does not exist.
   *
   * @param id - Document identifier to remove.
   */
  delete(id: string): void {
    this._store.delete(id)
  }

  /** Remove all stored vectors. */
  clear(): void {
    this._store.clear()
  }

  /** Number of vectors currently stored. */
  get size(): number {
    return this._store.size
  }

  // ─────────────────────────────────────────────────────────
  // Similarity search
  // ─────────────────────────────────────────────────────────

  /**
   * Brute-force nearest-neighbour search via dot product (= cosine similarity
   * for L2-normalized vectors).
   *
   * Algorithm:
   *   1. Convert `queryVector` to Float32Array.
   *   2. For each stored vector, compute dot product with the query.
   *   3. Sort all scores descending.
   *   4. Return the top-K results.
   *
   * Complexity: O(n × d) where n = `size`, d = vector dimensions.
   * Acceptable for n < 10 000 on Node.js with V8-optimised Float32Array loops.
   *
   * @param queryVector - Query vector (should be L2-normalized).
   * @param topK - Maximum number of results to return. Must be > 0.
   * @returns `VectorSearchResult[]` sorted by score descending, length ≤ topK.
   * @throws `SearchError('INVALID_QUERY')` if topK ≤ 0.
   */
  search(queryVector: number[], topK: number): VectorSearchResult[] {
    if (topK <= 0) {
      throw new SearchError(
        `VectorStore.search: topK must be > 0, got ${topK}`,
        'INVALID_QUERY',
        { topK },
      )
    }

    if (this._store.size === 0) return []

    const query = new Float32Array(queryVector)
    const scores: VectorSearchResult[] = []

    for (const [id, stored] of this._store) {
      scores.push({ id, score: this._dotProduct(query, stored) })
    }

    return scores.sort((a, b) => b.score - a.score).slice(0, topK)
  }

  // ─────────────────────────────────────────────────────────
  // Private
  // ─────────────────────────────────────────────────────────

  /**
   * Compute the dot product of two Float32Array vectors.
   * Iterates exactly `min(a.length, b.length)` elements.
   *
   * Note: under `noUncheckedIndexedAccess`, Float32Array element access is typed
   * as `number | undefined`. The `undefined` guards below satisfy the compiler —
   * at runtime, `i < len` guarantees both elements are present.
   *
   * @internal
   */
  private _dotProduct(a: Float32Array, b: Float32Array): number {
    let sum = 0
    const len = Math.min(a.length, b.length)
    for (let i = 0; i < len; i++) {
      const ai = a[i]
      const bi = b[i]
      // Compiler guards only — both are always defined within bounds.
      if (ai === undefined || bi === undefined) break
      sum += ai * bi
    }
    return sum
  }
}
