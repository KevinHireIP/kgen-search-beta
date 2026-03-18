/**
 * Okapi BM25 relevance scoring.
 *
 * ### Algorithm
 * Robertson, S.E. et al. (1994) "Some Simple Effective Approximations to the
 * 2-Poisson Model for Probabilistic Weighted Retrieval". SIGIR 1994.
 *
 * BM25 score for a single term t in document d:
 *
 * ```
 * score(t, d) = IDF(t) × (tf × (k1 + 1)) / (tf + k1 × (1 − b + b × (|d| / avgdl)))
 *
 * IDF(t) = ln(1 + (N − df + 0.5) / (df + 0.5))
 * ```
 *
 * Where:
 * - N   = total document count in the corpus
 * - df  = document frequency (number of docs containing term t)
 * - tf  = term frequency in document d (raw count of occurrences)
 * - |d| = document length (token count for document d)
 * - avgdl = average document length across the corpus
 * - k1  = 1.2 (term-frequency saturation; standard value)
 * - b   = 0.75 (length normalisation; standard value)
 *
 * ### Scoring contract
 * - `score >= 0` always (IDF floor is 0 when df ≥ N, which is mathematically impossible
 *   but the `Math.max(0, idf)` guard ensures no negative scores ever surface)
 * - More occurrences (higher `tf`) always produce a higher score for the same `docLength`
 * - Longer documents (higher `docLength` relative to `avgdl`) are penalised (lower score)
 *
 * ### Caller integration
 * KeywordEngine calls `addDocLength` at index time and `removeDocLength` at delete time.
 * `score()` is called at query time, once per (term, candidate-doc) pair.
 *
 * @example
 * ```typescript
 * const bm25 = new BM25Scorer()
 * bm25.addDocLength('doc1', 5)
 * bm25.addDocLength('doc2', 100)
 * const s1 = bm25.score(3, 10, 'doc1')  // tf=3, docFreq=10 in doc1 (short)
 * const s2 = bm25.score(3, 10, 'doc2')  // same tf/df but doc2 is long → s2 < s1
 * ```
 */
export class BM25Scorer {
  /** Term-frequency saturation cap. Standard value per Robertson et al. 1994. */
  static readonly K1 = 1.2
  /** Length normalisation factor. Standard value per Robertson et al. 1994. */
  static readonly B = 0.75

  /** Total number of indexed documents. */
  private docCount = 0
  /** docId → token count for that document. */
  private docLengths = new Map<string, number>()
  /** Running sum of all token counts — used to compute avgdl in O(1). */
  private totalTokenCount = 0

  // ── document registry ─────────────────────────────────────────────────────

  /**
   * Registers document length. Must be called once per document at index time,
   * before the first `score()` call that involves this document.
   * Calling again with the same `docId` replaces the previous length.
   */
  addDocLength(docId: string, length: number): void {
    const prev = this.docLengths.get(docId)
    if (prev !== undefined) {
      // Re-indexing existing doc: adjust running totals
      this.totalTokenCount -= prev
    } else {
      this.docCount++
    }
    this.docLengths.set(docId, length)
    this.totalTokenCount += length
  }

  /**
   * Deregisters a document. Must be called at delete time before the doc's
   * postings are removed from `InvertedIndex`.
   * No-op if `docId` was never registered.
   */
  removeDocLength(docId: string): void {
    const len = this.docLengths.get(docId)
    if (len === undefined) return
    this.docLengths.delete(docId)
    this.docCount--
    this.totalTokenCount -= len
  }

  // ── scoring ───────────────────────────────────────────────────────────────

  /**
   * Returns the BM25 relevance score for one (term, doc) pair.
   *
   * @param tf      Raw term frequency in the target document.
   * @param docFreq Number of documents in the corpus containing this term.
   * @param docId   Target document identifier (used to look up its length).
   * @returns       Score ≥ 0.
   */
  score(tf: number, docFreq: number, docId: string): number {
    if (this.docCount === 0 || tf <= 0) return 0

    const docLength = this.docLengths.get(docId) ?? 0
    const avgdl = this.totalTokenCount / this.docCount

    const idf = Math.max(
      0,
      Math.log(1 + (this.docCount - docFreq + 0.5) / (docFreq + 0.5)),
    )

    const lengthNorm = avgdl > 0
      ? 1 - BM25Scorer.B + BM25Scorer.B * (docLength / avgdl)
      : 1

    const numerator = tf * (BM25Scorer.K1 + 1)
    const denominator = tf + BM25Scorer.K1 * lengthNorm

    return idf * (numerator / denominator)
  }

  // ── accessors (for testing / inspection) ──────────────────────────────────

  /** Total number of registered documents. */
  get totalDocs(): number {
    return this.docCount
  }

  /** Average document length across all registered documents. 0 when empty. */
  get avgDocLength(): number {
    return this.docCount > 0 ? this.totalTokenCount / this.docCount : 0
  }

  /** Resets all document registry state. Call during engine.clear(). */
  clear(): void {
    this.docCount = 0
    this.docLengths.clear()
    this.totalTokenCount = 0
  }

  /**
   * Returns the stored token count for `docId`.
   * Used by `KeywordEngine.saveSnapshot()` for snapshot serialization.
   * Returns `undefined` when `docId` was never registered.
   */
  getDocLength(docId: string): number | undefined {
    return this.docLengths.get(docId)
  }
}
