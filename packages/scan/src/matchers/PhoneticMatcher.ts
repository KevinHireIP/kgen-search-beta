import type { IMatcher } from './IMatcher.js'

/**
 * Phonetic matcher using the Soundex algorithm for English.
 *
 * Two words "match" if they produce the same Soundex code, meaning they
 * sound similar regardless of spelling. Classic example: 'Robert' and
 * 'Rupert' both produce 'R163'.
 *
 * ### Algorithm (Odell & Russell, US patents 1261167 / 1435663, 1918–1922)
 *
 * 1. Keep the first letter (uppercased).
 * 2. Process remaining letters — skip A, E, I, O, U, H, W, Y.
 * 3. Map surviving consonants to digits:
 *    - B, F, P, V → 1
 *    - C, G, J, K, Q, S, X, Z → 2
 *    - D, T → 3
 *    - L → 4
 *    - M, N → 5
 *    - R → 6
 * 4. Collapse consecutive identical digits into one.
 * 5. Keep/pad to exactly 3 digits (pad with '0').
 * 6. Result format: `<FirstLetter><D1><D2><D3>` (always 4 characters).
 *
 * ### Limitations
 * This is the simplified variant of Soundex — it does NOT implement the
 * "adjacent-code-to-first-letter" deduplication of some genealogical standards.
 * It is consistent and correct for the purpose of phonetic matching in Stream 2.
 *
 * @example
 * ```typescript
 * soundex('Robert') // 'R163'
 * soundex('Rupert') // 'R163'
 * soundex('Smith')  // 'S530'
 * soundex('Smyth')  // 'S530'
 * soundex('Johnson') // 'J525'
 * soundex('Johnsen') // 'J525'
 * ```
 */
export class PhoneticMatcher implements IMatcher {
  private readonly patternCode: string

  constructor(pattern: string) {
    this.patternCode = soundex(pattern)
  }

  match(text: string): boolean {
    return soundex(text) === this.patternCode
  }
}

// ── Soundex consonant code table ──────────────────────────────────────────────
// Only entries for coded consonants — everything else (A,E,I,O,U,H,W,Y and
// non-alpha) is absent and will return `undefined` → silently skipped.
const SOUNDEX_CODE: Readonly<Record<string, string>> = {
  B: '1', F: '1', P: '1', V: '1',
  C: '2', G: '2', J: '2', K: '2', Q: '2', S: '2', X: '2', Z: '2',
  D: '3', T: '3',
  L: '4',
  M: '5', N: '5',
  R: '6',
}

/**
 * Computes the 4-character Soundex code for an English word.
 * Exported for direct testing and for use by ScanEngine scoring.
 *
 * Returns `'0000'` for empty input.
 */
export function soundex(word: string): string {
  if (word.length === 0) return '0000'

  const upper = word.toUpperCase()
  const firstLetter = upper[0]!

  // Collect consonant codes from all characters after the first
  const digits: string[] = []
  for (let i = 1; i < upper.length; i++) {
    const code = SOUNDEX_CODE[upper[i]!]
    // undefined → vowel, H, W, Y, or non-alpha → skip
    if (code !== undefined) {
      digits.push(code)
    }
  }

  // Collapse consecutive identical digits
  const collapsed: string[] = []
  for (const digit of digits) {
    if (collapsed[collapsed.length - 1] !== digit) {
      collapsed.push(digit)
    }
  }

  // Pad to 3 digits or cut to 3 digits
  while (collapsed.length < 3) collapsed.push('0')
  return firstLetter + collapsed.slice(0, 3).join('')
}
