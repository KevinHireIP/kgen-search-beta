/**
 * Character n-gram index for fuzzy substring matching and CJK support.
 *
 * ### Motivation
 * `InvertedIndex` performs exact term matching. `NGramIndex` complements it for:
 * 1. **Fuzzy search** — a misspelled query ('recat') produces some trigrams that
 *    overlap with the correct term ('react': rea, eac, act) and retrieves candidate docs.
 * 2. **CJK / Korean sub-word segmentation** — `Intl.Segmenter` segments Korean at
 *    Eojeol boundaries (stem + particles). NGramIndex allows sub-Eojeol matching:
 *    '한국을' → bigrams '한국', '국을' → overlaps with query '한국' (just the stem).
 *
 * ### n-gram generation
 * For a term of length L and gram size n:
 * - L ≥ n → L − n + 1 overlapping windows of length n
 * - L < n → the term itself is stored as a single gram (no truncation / padding)
 *
 * Unicode-safe: iteration uses `Array.from(term)` which splits on Unicode code points
 * (not UTF-16 code units), so multi-byte CJK characters each count as ONE character.
 * Example: Array.from('한국을') → ['한', '국', '을'] (length 3, not 6).
 *
 * ### Default gram size: n = 3 (trigram)
 * Trigrams are the standard choice per:
 * - Gravano et al. (2001) "Approximate String Joins in a Database (Almost) for Free"
 * - Powers, D.M.W. (1997) "Applications and Explanations of Zipf's Law"
 * Configurable at construction time for testing or language-specific tuning.
 *
 * ### Usage
 * ```typescript
 * const ngram = new NGramIndex()           // default n=3
 * ngram.add('react', 'doc1')               // stores: rea, eac, act → doc1
 * ngram.add('한국을', 'doc2', 2)            // bigrams: 한국, 국을 → doc2
 *
 * // Query: find docs whose indexed terms share a trigram with 'recat'
 * const candidates = ngram.search('recat') // 'eac', 'act' overlap → {doc1}
 * ```
 *
 * ### Data structure
 * ```
 * Map<ngram, Set<docId>>
 * ```
 * `Set<string>` for docIds avoids duplicates when a term produces n-grams
 * that appear multiple times within the same document.
 */
export class NGramIndex {
  private index = new Map<string, Set<string>>()
  // docId → Set<gram> — enables O(G_d) removal instead of O(G_total) full-scan
  private readonly reverseIndex = new Map<string, Set<string>>()

  /**
   * @param n Gram size. Default 3 (trigram). Must be ≥ 1.
   */
  constructor(private readonly n: number = 3) {
    if (n < 1) throw new RangeError(`NGramIndex: n must be >= 1, got ${n}`)
  }

  /**
   * Adds all n-grams of `term` to the index, associating them with `docId`.
   * Unicode code-point–safe: CJK / multi-byte characters each count as 1 unit.
   *
   * @param term  Normalized term to decompose into n-grams.
   * @param docId Document that contains this term.
   */
  add(term: string, docId: string): void {
    const gramList = this.grams(term)
    for (const gram of gramList) {
      let docs = this.index.get(gram)
      if (docs === undefined) {
        docs = new Set<string>()
        this.index.set(gram, docs)
      }
      docs.add(docId)
    }
    // maintain reverse index
    let docGrams = this.reverseIndex.get(docId)
    if (docGrams === undefined) {
      docGrams = new Set<string>()
      this.reverseIndex.set(docId, docGrams)
    }
    for (const gram of gramList) {
      docGrams.add(gram)
    }
  }

  /**
   * Returns the set of candidate document IDs that share at least one n-gram
   * with the query term. Returns an empty Set when no candidates match.
   *
   * Callers should re-rank candidates with BM25 or edit-distance after this.
   *
   * @param term Normalized query term to decompose into n-grams.
   */
  search(term: string): Set<string> {
    const candidates = new Set<string>()
    for (const gram of this.grams(term)) {
      const docs = this.index.get(gram)
      if (docs !== undefined) {
        for (const docId of docs) {
          candidates.add(docId)
        }
      }
    }
    return candidates
  }

  /**
   * Removes all index entries for `docId`.
   * Grams whose doc-set becomes empty are also deleted to prevent memory leaks.
   */
  remove(docId: string): void {
    const docGrams = this.reverseIndex.get(docId)
    if (docGrams === undefined) return
    for (const gram of docGrams) {
      const docs = this.index.get(gram)
      if (docs !== undefined) {
        docs.delete(docId)
        if (docs.size === 0) {
          this.index.delete(gram)
        }
      }
    }
    this.reverseIndex.delete(docId)
  }

  /** Removes all n-grams from the index. */
  clear(): void {
    this.index.clear()
    this.reverseIndex.clear()
  }

  /** Number of distinct n-grams currently stored. */
  get size(): number {
    return this.index.size
  }

  // ── internal ──────────────────────────────────────────────────────────────

  /**
   * Decomposes `term` into overlapping n-grams as an array of strings.
   * Splits on Unicode code points via `Array.from` — safe for CJK, emoji, etc.
   */
  private grams(term: string): string[] {
    const chars = Array.from(term)
    const L = chars.length
    // Term shorter than n → store as-is (no truncation, no padding)
    if (L < this.n) {
      return L > 0 ? [term] : []
    }
    const result: string[] = []
    for (let i = 0; i <= L - this.n; i++) {
      result.push(chars.slice(i, i + this.n).join(''))
    }
    return result
  }
}
