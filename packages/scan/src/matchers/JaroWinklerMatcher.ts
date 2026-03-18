import type { IMatcher } from './IMatcher.js'

/**
 * Fuzzy matcher using the Jaro-Winkler similarity metric.
 *
 * Two strings "match" when their Jaro-Winkler similarity ≥ `threshold`.
 *
 * ### Algorithm
 *
 * **Jaro similarity** (Jaro, 1989):
 * Given strings s₁ and s₂ with lengths |s₁| and |s₂|:
 *
 * 1. **Match window** = floor(max(|s₁|, |s₂|) / 2) − 1
 * 2. Characters are "matching" if they are the same and within the match window.
 * 3. Count matching chars `m` and transpositions `t` (matched chars in different order).
 * 4. Jaro = (m/|s₁| + m/|s₂| + (m−t/2)/m) / 3
 *
 * **Winkler modification** (Winkler, 1990):
 * Boosts strings that share a common prefix:
 *   JaroWinkler = Jaro + l × p × (1 − Jaro)
 * Where:
 * - `l` = length of common prefix (max 4)
 * - `p` = scaling factor (default 0.1, must not exceed 0.25)
 *
 * References:
 * - Jaro, M.A. (1989). "Advances in record-linkage methodology as applied to
 *   matching the 1985 Census of Tampa, Florida." JASA 84(406), pp.414–420.
 * - Winkler, W.E. (1990). "String Comparator Metrics and Enhanced Decision Rules
 *   in the Fellegi-Sunter Model of Record Linkage." Proceedings of the Section on
 *   Survey Research Methods, pp.354–359.
 *
 * @example
 * ```typescript
 * const m = new JaroWinklerMatcher('MARTHA', 0.8)
 * m.match('MARHTA')  // true  — similarity ≈ 0.961
 * m.match('TOTALLY')  // false — low similarity
 * m.match('MARTHA')   // true  — exact match = 1.0
 * ```
 */
export class JaroWinklerMatcher implements IMatcher {
  /**
   * @param pattern    The reference string to compare against.
   * @param threshold  Minimum Jaro-Winkler similarity for `match()` to return `true`.
   *                   Default: `0.85`.
   * @param p          Winkler prefix scaling factor. Default: `0.1`. Max: `0.25`.
   */
  constructor(
    private readonly pattern: string,
    private readonly threshold: number = 0.85,
    private readonly p: number = 0.1,
  ) {}

  match(text: string): boolean {
    return jaroWinkler(this.pattern, text, this.p) >= this.threshold
  }
}

/**
 * Computes the Jaro similarity between two strings.
 *
 * @returns A value in [0, 1]. 1.0 = identical, 0.0 = completely different.
 */
export function jaro(s1: string, s2: string): number {
  if (s1.length === 0 && s2.length === 0) return 1.0
  if (s1.length === 0 || s2.length === 0) return 0.0
  if (s1 === s2) return 1.0

  const maxLen = Math.max(s1.length, s2.length)
  const matchWindow = Math.max(0, Math.floor(maxLen / 2) - 1)

  const s1Matched = new Array<boolean>(s1.length).fill(false)
  const s2Matched = new Array<boolean>(s2.length).fill(false)

  let matches = 0

  // Step 1: find matching characters
  for (let i = 0; i < s1.length; i++) {
    const lo = Math.max(0, i - matchWindow)
    const hi = Math.min(s2.length - 1, i + matchWindow)

    for (let j = lo; j <= hi; j++) {
      if (s2Matched[j] || s1[i] !== s2[j]) continue
      s1Matched[i] = true
      s2Matched[j] = true
      matches++
      break
    }
  }

  if (matches === 0) return 0.0

  // Step 2: count transpositions
  let transpositions = 0
  let k = 0
  for (let i = 0; i < s1.length; i++) {
    if (!s1Matched[i]) continue
    // advance k to next matched char in s2
    while (!s2Matched[k]) k++
    if (s1[i] !== s2[k]) transpositions++
    k++
  }

  const m = matches
  const t = transpositions / 2

  return (m / s1.length + m / s2.length + (m - t) / m) / 3
}

/**
 * Computes the Jaro-Winkler similarity between two strings.
 *
 * Applies the Winkler prefix bonus on top of the Jaro similarity.
 * Common prefix length `l` is capped at 4 characters. The scaling factor `p`
 * must not exceed 0.25 (Winkler's original constraint).
 *
 * @param s1  First string.
 * @param s2  Second string.
 * @param p   Winkler prefix scaling factor. Default: `0.1`.
 * @returns   A value in [0, 1]. 1.0 = identical.
 */
export function jaroWinkler(s1: string, s2: string, p = 0.1): number {
  const jaroSim = jaro(s1, s2)

  // Common prefix length (max 4 per Winkler's definition)
  const maxPrefix = Math.min(4, Math.min(s1.length, s2.length))
  let l = 0
  for (let i = 0; i < maxPrefix; i++) {
    if (s1[i] === s2[i]) {
      l++
    } else {
      break
    }
  }

  // Clamp p to Winkler's constraint
  const pClamped = Math.min(p, 0.25)

  return jaroSim + l * pClamped * (1 - jaroSim)
}
