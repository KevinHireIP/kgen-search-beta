import type { IMatcher } from './IMatcher.js'

/**
 * Trigram similarity matcher — compatible with PostgreSQL's `pg_trgm` extension.
 *
 * ⚠️ GATE VALIDATOR: The `computeTrigrams()` function MUST produce identical
 * output to PostgreSQL's `show_trgm()` function. Any divergence here will
 * cause Phase 2 Nhịp 3 (PostgresAdapter integration) to break silently.
 *
 * ### pg_trgm trigram algorithm
 *
 * PostgreSQL's `pg_trgm` uses the following normalization before extracting trigrams:
 * 1. **Lowercase** the input using locale-aware rules.
 * 2. **Pad**: prepend **2 spaces** and append **1 space**.
 * 3. Extract every consecutive window of **3 characters** from the padded string.
 *
 * Example: `show_trgm('cat')`
 * - Padded: `'  cat '`  (length 6)
 * - Trigrams: `'  c'`, `' ca'`, `'cat'`, `'at '`  → 4 unique trigrams
 *
 * Example: `show_trgm('hello world')`
 * - Padded: `'  hello world '`  (length 14)
 * - 12 trigrams (positions 0–11)
 *
 * ### Similarity metric
 *
 * This class uses the **Jaccard coefficient** on trigram sets:
 * ```
 * similarity(A, B) = |trigrams(A) ∩ trigrams(B)| / |trigrams(A) ∪ trigrams(B)|
 * ```
 * This is the same formula used by `pg_trgm`'s `similarity()` function.
 *
 * Default threshold: **0.3** (pg_trgm's default `pg_trgm.similarity_threshold`).
 *
 * ### References
 * - PostgreSQL docs: https://www.postgresql.org/docs/current/pgtrgm.html
 * - Gravano, L. et al. (2001). "Approximate String Joins in a Database (Almost) for Free."
 *   VLDB 2001.
 *
 * @example
 * ```typescript
 * const m = new TrigramMatcher('hello', 0.3)
 * m.match('helo')   // true  — similarity ≈ 0.5 > 0.3
 * m.match('world')  // false — low trigram overlap
 * m.match('hello')  // true  — exact match = 1.0
 * ```
 */
export class TrigramMatcher implements IMatcher {
  private readonly patternTrigrams: Set<string>

  /**
   * @param pattern    The reference string to compare against.
   * @param threshold  Minimum Jaccard similarity to return `true`. Default: `0.3`.
   */
  constructor(
    pattern: string,
    private readonly threshold: number = 0.3,
  ) {
    this.patternTrigrams = computeTrigrams(pattern)
  }

  match(text: string): boolean {
    const textTrigrams = computeTrigrams(text)
    return jaccardSimilarity(this.patternTrigrams, textTrigrams) >= this.threshold
  }
}

/**
 * Computes the trigram set for a string using the **exact same algorithm**
 * as PostgreSQL's `pg_trgm` extension (`show_trgm()` function).
 *
 * ### Algorithm (must not deviate — Nhịp 3 gate criterion)
 * 1. Lowercase the input.
 * 2. Pad: prepend 2 spaces (`'  '`), append 1 space (`' '`).
 * 3. Extract every 3-consecutive-character substring.
 * 4. Return as a `Set<string>` (deduplicates identical trigrams).
 *
 * ```
 * computeTrigrams('cat')
 *   padded → '  cat '
 *   trigrams → { '  c', ' ca', 'cat', 'at ' }   ← must match show_trgm('cat')
 * ```
 *
 * @param text  Text to decompose into trigrams. Case-folded internally.
 */
export function computeTrigrams(text: string): Set<string> {
  const lower = text.toLowerCase()
  // PostgreSQL pg_trgm padding: 2 spaces before, 1 space after
  const padded = '  ' + lower + ' '
  const trigrams = new Set<string>()
  for (let i = 0; i <= padded.length - 3; i++) {
    trigrams.add(padded.slice(i, i + 3))
  }
  return trigrams
}

/**
 * Computes the Jaccard similarity coefficient between two trigram sets.
 *
 * ```
 * jaccard(A, B) = |A ∩ B| / |A ∪ B|
 * ```
 *
 * Returns `1.0` when both sets are empty (vacuous equality).
 * Returns `0.0` when one set is empty and the other is not.
 */
export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1.0
  let intersectionSize = 0
  for (const tgm of a) {
    if (b.has(tgm)) intersectionSize++
  }
  const unionSize = a.size + b.size - intersectionSize
  return unionSize === 0 ? 1.0 : intersectionSize / unionSize
}
