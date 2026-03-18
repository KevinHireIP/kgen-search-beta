import type { IMatcher } from './IMatcher.js'

/**
 * Fuzzy matcher using the Levenshtein edit distance algorithm.
 *
 * Two strings "match" when their edit distance is ≤ `maxDistance`.
 * Edit distance counts the minimum number of single-character insertions,
 * deletions, or substitutions to transform one string into another.
 *
 * ### Algorithm: Wagner-Fischer (1974)
 * Classic DP approach using two alternating 1-D arrays instead of a full
 * (M+1)×(N+1) matrix. This gives **O(min(M, N)) space** while preserving
 * O(M × N) time complexity.
 *
 * Reference: Wagner, R.A. and Fischer, M.J. (1974).
 * "The String-to-String Correction Problem."
 * Journal of the ACM, 21(1), pp.168–173.
 *
 * ### Early termination
 * When `maxDistance` is provided, the algorithm can prune computation by
 * checking if the minimum value in the current row exceeds `maxDistance`.
 * This provides significant speedups for short `maxDistance` values on long strings.
 *
 * @example
 * ```typescript
 * const m = new LevenshteinMatcher('kitten', 2)
 * m.match('kitten')  // true  — distance 0
 * m.match('sitten')  // true  — distance 1 (substitution k→s)
 * m.match('sitting') // true  — distance 3? no — 'kitten'→'sitting' = 3, exceeds 2 → false
 * ```
 */
export class LevenshteinMatcher implements IMatcher {
  /**
   * @param pattern      The reference string to compare against.
   * @param maxDistance   Maximum allowed edit distance for `match()` to return `true`.
   *                     Default: `2`.
   * @param caseSensitive  Whether comparison is case-sensitive. Default: `false`.
   */
  constructor(
    private readonly pattern: string,
    private readonly maxDistance: number = 2,
    private readonly caseSensitive: boolean = false,
  ) {}

  match(text: string): boolean {
    const a = this.caseSensitive ? this.pattern : this.pattern.toLowerCase()
    const b = this.caseSensitive ? text : text.toLowerCase()
    return levenshtein(a, b, this.maxDistance) <= this.maxDistance
  }
}

/**
 * Computes the Levenshtein edit distance between two strings using the
 * Wagner-Fischer dynamic programming algorithm.
 *
 * Space-optimised: uses two alternating 1-D arrays of length `min(|a|, |b|) + 1`.
 *
 * @param a             First string.
 * @param b             Second string.
 * @param maxDistance    Optional early-termination threshold. When set,
 *                      returns `maxDistance + 1` as soon as it's clear the
 *                      true distance exceeds `maxDistance`. Default: `Infinity`.
 * @returns The Levenshtein distance, or `maxDistance + 1` if the distance
 *          exceeds `maxDistance` (early termination).
 */
export function levenshtein(a: string, b: string, maxDistance = Infinity): number {
  // Ensure `a` is the longer string so `prev`/`curr` arrays are as short as possible
  if (a.length < b.length) {
    const tmp = a
    a = b
    b = tmp
  }

  const m = a.length
  const n = b.length

  // Quick checks
  if (n === 0) return m
  if (m === 0) return n

  // Length difference alone exceeds maxDistance → early exit
  if (m - n > maxDistance) return maxDistance + 1

  // Two alternating rows of size (n + 1)
  let prev = new Array<number>(n + 1)
  let curr = new Array<number>(n + 1)

  // Base case: distance from empty prefix of `a` to prefix of `b`
  for (let j = 0; j <= n; j++) {
    prev[j] = j
  }

  for (let i = 1; i <= m; i++) {
    curr[0] = i

    let rowMin = i // track minimum value in this row for early termination

    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      const del = prev[j]! + 1        // deletion
      const ins = curr[j - 1]! + 1    // insertion
      const sub = prev[j - 1]! + cost  // substitution
      const val = Math.min(del, ins, sub)
      curr[j] = val
      if (val < rowMin) rowMin = val
    }

    // Early termination: if the minimum in this row exceeds maxDistance,
    // the final result can only get worse → abort
    if (rowMin > maxDistance) return maxDistance + 1

    // Swap rows
    const tmp = prev
    prev = curr
    curr = tmp
  }

  return prev[n]!
}
