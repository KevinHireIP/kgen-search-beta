/**
 * HybridScorer — Reciprocal Rank Fusion (RRF) for keyword + vector result sets.
 *
 * RRF merges two (or more) independently ranked result lists without requiring
 * score normalization. Pure rank position is the only input — making it robust
 * to BM25 score magnitude vs cosine similarity magnitude mismatches.
 *
 * Formula (per document d across all result lists L):
 *
 *   RRF(d) = Σ_{L} 1 / (k + rank_L(d))
 *
 * Where:
 *   - rank_L(d)  = 1-based rank of document d in list L (0 contribution if absent)
 *   - k          = 60 (empirically validated smoothing constant)
 *   - Documents in multiple lists accumulate scores across all lists
 *
 * Ref: Cormack, G. V., Clarke, C. L. A., & Buettcher, S. (2009).
 *      "Reciprocal Rank Fusion Outperforms Condorcet and Individual Rank Learning Methods."
 *      SIGIR '09, pp. 758–759. https://doi.org/10.1145/1571941.1572114
 *
 * ARCHITECTURAL NOTE — idExtractor parameter:
 * `T` is generic. TypeScript has no way to know whether T has an `.id` field.
 * The caller provides an `idExtractor: (doc: T) => string` in the constructor,
 * keeping HybridScorer type-safe without constraining `T extends { id: string }`.
 *
 * @module @kevinsearch/agent
 */

import type { IResult, Hit, Pagination, ResultMetadata } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────

export interface HybridScorerOptions {
  /**
   * RRF smoothing constant k.
   * Prevents excessive weighting of first-rank documents in small lists.
   * Default: 60 — the empirically validated constant from Cormack et al. (2009).
   * Smaller k → stronger preference for top-ranked docs.
   * Larger k → softer, more democratic fusion.
   */
  k?: number
}

// ─────────────────────────────────────────────────────────────
// HybridScorer
// ─────────────────────────────────────────────────────────────

/**
 * Merges keyword and vector search results using Reciprocal Rank Fusion (RRF).
 *
 * Documents that appear in multiple result lists are automatically promoted
 * because their RRF contributions accumulate. Documents in only one list
 * still receive a score and are included in the merged output.
 *
 * @typeParam T - Document type stored in the search engine.
 *
 * @example
 * ```typescript
 * const scorer = new HybridScorer<MyDoc>(doc => doc.id)
 * const merged = scorer.mergeAndRank([keywordResult], [vectorResult])
 * // merged.hits is sorted by RRF score descending
 * ```
 */
export class HybridScorer<T> {
  private readonly _idExtractor: (doc: T) => string
  private readonly _k: number

  /**
   * @param idExtractor - Pure function that returns a stable unique string ID for a document.
   *   Example: `(doc: MyDoc) => doc.id`
   *   Must return the same value for the same logical document so deduplication works.
   * @param options - Optional configuration (custom k value).
   */
  constructor(idExtractor: (doc: T) => string, options?: HybridScorerOptions) {
    this._idExtractor = idExtractor
    this._k = options?.k ?? 60
  }

  // ─────────────────────────────────────────────────────────
  // Core fusion
  // ─────────────────────────────────────────────────────────

  /**
   * Merge result sets from N keyword and N vector searches using RRF.
   *
   * Each `IResult<T>` in the input arrays contributes one ranked list.
   * Rank is determined by position in `hits` (0-index 0 = rank 1).
   * RRF scores are accumulated per unique document ID across all contributing lists.
   *
   * The returned `IResult<T>`:
   *   - `hits`     — deduplicated, sorted by RRF score descending, score replaced with RRF value
   *   - `total`    — number of unique documents in the merged list
   *   - `pagination` — echoed from the first keyword result (or first vector result)
   *   - `metadata` — `{ stream: 3, took: 0 }` (timing set by the wrapping AgentEngine)
   *
   * @param keywordResults - One or more `IResult<T>` from keyword search engines.
   * @param vectorResults  - One or more `IResult<T>` from vector search (wrapped as `IResult<T>`).
   * @returns Single merged `IResult<T>` with RRF scores, sorted descending.
   */
  mergeAndRank(
    keywordResults: IResult<T>[],
    vectorResults: IResult<T>[],
  ): IResult<T> {
    /** Accumulated RRF score per document ID. */
    const scoreMap = new Map<string, number>()
    /** First-seen Hit<T> per document ID — preserves original doc object. */
    const hitMap = new Map<string, Hit<T>>()

    /**
     * Process one list of IResult. Each result's hits contribute one ranked list.
     * rank is 1-based (hits[0] = rank 1, hits[1] = rank 2, …).
     */
    const processLists = (results: IResult<T>[]): void => {
      for (const result of results) {
        result.hits.forEach((hit, zeroIdx) => {
          const id = this._idExtractor(hit.doc)
          const rank = zeroIdx + 1 // convert 0-based index to 1-based rank
          const rrf = 1 / (this._k + rank)
          scoreMap.set(id, (scoreMap.get(id) ?? 0) + rrf)
          if (!hitMap.has(id)) hitMap.set(id, hit)
        })
      }
    }

    processLists(keywordResults)
    processLists(vectorResults)

    // Build merged hits, sorted by accumulated RRF score descending.
    // Replace ad-hoc scores with RRF values so callers see a coherent score space.
    const mergedHits: Hit<T>[] = Array.from(scoreMap.entries())
      .sort(([, a], [, b]) => b - a)
      .flatMap(([id, score]): Hit<T>[] => {
        const originalHit = hitMap.get(id)
        if (originalHit === undefined) return []
        return [{ doc: originalHit.doc, score }]
      })

    // Echo pagination strategy from the first available result.
    const firstResult = keywordResults[0] ?? vectorResults[0]
    const pagination: Pagination = firstResult?.pagination ?? {
      type: 'offset',
      page: 0,
      size: mergedHits.length,
    }

    const metadata: ResultMetadata = {
      stream: 3,
      took: 0, // HybridScorer is synchronous; the wrapping AgentEngine sets took.
    }

    return {
      hits: mergedHits,
      total: mergedHits.length,
      pagination,
      metadata,
    }
  }
}
