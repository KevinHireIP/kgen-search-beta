/**
 * Inverted index mapping each term to the documents that contain it.
 *
 * ### Data structure
 * ```
 * Map<term, Map<docId, position[]>>
 * ```
 * The outer Map key is the normalized term (post-pipeline).
 * The inner Map key is the document ID string.
 * The inner value is an array of start-character positions within that document —
 * required by Phrase Search (Task 4) to verify token adjacency.
 *
 * ### Memory layout
 * Using `Map<string, Map<string, number[]>>` rather than a flat object avoids
 * prototype-chain overhead and allows O(1) average-case insert/lookup.
 * Position arrays are reused across repeat occurrences of the same term in
 * the same document (via `push`) rather than creating a new entry.
 *
 * ### Usage
 * ```typescript
 * const idx = new InvertedIndex()
 * idx.add('react', 'doc1', 0)
 * idx.add('react', 'doc1', 7)    // same term + doc → positions merged
 * idx.add('react', 'doc2', 0)
 * idx.get('react')   // Map { 'doc1' → [0, 7], 'doc2' → [0] }
 * idx.remove('doc1') // removes doc1 from every posting list
 * ```
 */
export class InvertedIndex {
  // term → (docId → positions[])
  private store = new Map<string, Map<string, number[]>>()
  // docId → Set<term> — enables O(t_d) removal instead of O(T) full-scan
  private readonly reverseIndex = new Map<string, Set<string>>()

  /**
   * Records a single (term, docId, position) triple.
   * If the same term has already been seen in this document the position is
   * appended to the existing array — no duplicate entries are created.
   *
   * @param term      Normalized term string.
   * @param docId     Document identifier.
   * @param position  Start character offset of this occurrence in the source text.
   */
  add(term: string, docId: string, position: number): void {
    let postings = this.store.get(term)
    if (postings === undefined) {
      postings = new Map<string, number[]>()
      this.store.set(term, postings)
    }
    const positions = postings.get(docId)
    if (positions === undefined) {
      postings.set(docId, [position])
    } else {
      positions.push(position)
    }
    // maintain reverse index
    let terms = this.reverseIndex.get(docId)
    if (terms === undefined) {
      terms = new Set<string>()
      this.reverseIndex.set(docId, terms)
    }
    terms.add(term)
  }

  /**
   * Returns the posting map for `term`: `Map<docId, position[]>`.
   * Returns `undefined` when the term is not in the index.
   */
  get(term: string): Map<string, number[]> | undefined {
    return this.store.get(term)
  }

  /**
   * Removes all postings for `docId` from every term's posting list.
   * Terms whose posting list becomes empty after removal are also deleted
   * to keep `size` accurate and avoid memory leaks.
   */
  remove(docId: string): void {
    const terms = this.reverseIndex.get(docId)
    if (terms === undefined) return
    for (const term of terms) {
      const postings = this.store.get(term)
      if (postings !== undefined) {
        postings.delete(docId)
        if (postings.size === 0) {
          this.store.delete(term)
        }
      }
    }
    this.reverseIndex.delete(docId)
  }

  /** Removes all terms and postings from the index. */
  clear(): void {
    this.store.clear()
    this.reverseIndex.clear()
  }

  /**
   * Iterates all `(term, postings)` pairs in the index.
   * Used by `KeywordEngine.saveSnapshot()` for streaming serialization.
   */
  entries(): IterableIterator<[string, Map<string, number[]>]> {
    return this.store.entries()
  }

  /**
   * Number of distinct terms currently in the index.
   * Used by BM25Scorer to compute `docFreq` (how many docs contain a term)
   * by checking `InvertedIndex.get(term)?.size`.
   */
  get size(): number {
    return this.store.size
  }
}
