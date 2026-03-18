import type { IMatcher } from './IMatcher.js'

/**
 * Phonetic matcher using the Double Metaphone algorithm.
 *
 * Generates a **Primary key** and an **Alternate key** for each word.
 * Two words "match" if any combination of their primary/alternate keys
 * shares at least one common value.
 *
 * ### Algorithm: Lawrence Philips (2000)
 * An improvement over the original Metaphone (1990) that:
 * - Produces two codes (primary + alternate) to handle ambiguity
 * - Handles non-English origins (Germanic, Slavic, Celtic, Romance, etc.)
 * - Better accuracy for surnames than Soundex or single Metaphone
 *
 * Reference: Philips, L. (2000). "The Double Metaphone Search Algorithm."
 * C/C++ Users Journal, 18(6).
 *
 * ### Key phonetic rules implemented
 * - 'GN', 'KN', 'PN' at start → silent first letter
 * - 'WR' at start → 'R'
 * - 'X' at start → 'S'
 * - 'SCH' → 'SK' (Germanic) or 'X' (alternate)
 * - 'GH', 'PH' → 'F' in certain positions
 * - Silent 'B' after 'M' at word end
 * - 'C' → 'K' except in: CH, CI, CE, CY, CZ, etc.
 * - 'TH' → '0' (theta), 'T' in alternate for some origins
 *
 * @example
 * ```typescript
 * const m = new DoubleMetaphoneMatcher('Smith')
 * m.match('Schmidt')  // true  — both share 'XMT' key
 * m.match('Jones')    // false — different phonetic codes
 * ```
 */
export class DoubleMetaphoneMatcher implements IMatcher {
  private readonly primaryKey: string
  private readonly alternateKey: string

  constructor(pattern: string) {
    const [primary, alternate] = doubleMetaphone(pattern)
    this.primaryKey = primary
    this.alternateKey = alternate
  }

  match(text: string): boolean {
    const [primary, alternate] = doubleMetaphone(text)
    return (
      this.primaryKey === primary ||
      this.primaryKey === alternate ||
      this.alternateKey === primary ||
      this.alternateKey === alternate
    )
  }
}

// ─── Double Metaphone implementation ──────────────────────────────────────────

/**
 * Generates Double Metaphone codes (primary and alternate) for the given word.
 *
 * Returns a tuple `[primary, alternate]`. When there is no alternate
 * pronunciation, the alternate equals the primary.
 *
 * @example
 * ```typescript
 * doubleMetaphone('Smith')   // ['SM0', 'XMT']  — TH → 0/T
 * doubleMetaphone('Schmidt') // ['XMT', 'SMT']  — SCH → X/S
 * doubleMetaphone('Knight')  // ['NT', 'NT']     — KN → N
 * ```
 */
export function doubleMetaphone(word: string): [string, string] {
  if (word.length === 0) return ['', '']

  const upper = word.toUpperCase()
  // Array.from splits on Unicode code points (not UTF-16 code units) —
  // safe for emoji and other surrogate-pair characters.
  const chars = Array.from(upper)
  const len = chars.length
  const last = len - 1

  let primary = ''
  let alternate = ''
  let pos = 0

  // Track if the word has Slavic/Germanic origin for certain rules
  const isSlavoGermanic =
    upper.includes('W') || upper.includes('K') ||
    upper.includes('CZ') || upper.includes('WICZ')

  // Skip initial silent consonant clusters
  if (startsWith(upper, 0, 'GN', 'KN', 'PN', 'AE', 'WR')) {
    pos = 1
  }

  // Initial 'X' → 'S'
  if (charAt(chars, 0) === 'X') {
    primary += 'S'
    alternate += 'S'
    pos = 1
  }

  while (pos < len && (primary.length < 4 || alternate.length < 4)) {
    const ch = charAt(chars, pos)

    // Skip vowels unless at position 0
    if (isVowel(ch) && pos !== 0) {
      pos++
      continue
    }

    switch (ch) {
      case 'A': case 'E': case 'I': case 'O': case 'U': {
        // Vowels at start contribute 'A'
        if (pos === 0) {
          primary += 'A'
          alternate += 'A'
        }
        pos++
        break
      }

      case 'B': {
        // Silent B after M at end: 'dumb', 'comb'
        primary += 'P'
        alternate += 'P'
        pos += charAt(chars, pos + 1) === 'B' ? 2 : 1
        break
      }

      case 'C': {
        // Italian vs other
        if (pos > 1 && !isVowel(charAt(chars, pos - 2)) &&
            substringAt(upper, pos - 1, 'ACH') &&
            charAt(chars, pos + 2) !== 'I' &&
            (charAt(chars, pos + 2) !== 'E' || substringAt(upper, pos - 2, 'BACHER', 'MACHER'))) {
          // e.g. 'achtung' — K in both
          primary += 'K'
          alternate += 'K'
          pos += 2
          break
        }

        // 'Caesar'
        if (pos === 0 && substringAt(upper, pos, 'CAESAR')) {
          primary += 'S'
          alternate += 'S'
          pos += 2
          break
        }

        // 'CH'
        if (substringAt(upper, pos, 'CH')) {
          // 'Michael'
          if (pos > 0 && substringAt(upper, pos, 'CHAE')) {
            primary += 'K'
            alternate += 'X'
            pos += 2
            break
          }

          // Greek roots at start: 'Christos', 'Charisma'
          if (pos === 0 &&
              (substringAt(upper, pos + 1, 'HARAC', 'HARIS') ||
               substringAt(upper, pos + 1, 'HOR', 'HYM', 'HIA', 'HEM')) &&
              !substringAt(upper, 0, 'CHORE')) {
            primary += 'K'
            alternate += 'K'
            pos += 2
            break
          }

          // Germanic 'CH' → K
          if (substringAt(upper, 0, 'VAN ', 'VON ') ||
              substringAt(upper, 0, 'SCH') ||
              substringAt(upper, pos - 2, 'ORCHES', 'ARCHIT', 'ORCHID') ||
              substringAt(upper, pos + 2, 'T', 'S') ||
              ((pos === 0 || substringAt(upper, pos - 1, 'A', 'O', 'U', 'E')) &&
               substringAt(upper, pos + 2, 'L', 'R', 'N', 'M', 'B', 'H', 'F', 'V', 'W', ' '))) {
            primary += 'K'
            alternate += 'K'
          } else if (pos > 0) {
            primary += pos === 0 ? 'K' : 'X'
            alternate += 'X'
          } else {
            primary += 'X'
            alternate += 'X'
          }
          pos += 2
          break
        }

        // 'CZ' — e.g. 'Czerny'
        if (substringAt(upper, pos, 'CZ') && !substringAt(upper, pos - 2, 'WICZ')) {
          primary += 'S'
          alternate += 'X'
          pos += 2
          break
        }

        // 'CIA' — e.g. 'special'
        if (substringAt(upper, pos + 1, 'IA')) {
          primary += 'X'
          alternate += 'X'
          pos += 3
          break
        }

        // 'CC' — double C
        if (substringAt(upper, pos, 'CC') && !(pos === 1 && charAt(chars, 0) === 'M')) {
          // 'bellocchi' → X, else K
          if (substringAt(upper, pos + 2, 'I', 'E', 'H') && !substringAt(upper, pos + 2, 'HU')) {
            if ((pos === 1 && charAt(chars, pos - 1) === 'A') ||
                substringAt(upper, pos - 1, 'UCCEE', 'UCCES')) {
              primary += 'KS'
              alternate += 'KS'
            } else {
              primary += 'X'
              alternate += 'X'
            }
            pos += 3
            break
          } else {
            // 'accident' → KK
            primary += 'K'
            alternate += 'K'
            pos += 2
            break
          }
        }

        // CI, CE, CY → S
        if (substringAt(upper, pos, 'CI', 'CE', 'CY')) {
          primary += 'S'
          alternate += 'S'
          pos += 2
          break
        }

        // Default C → K
        primary += 'K'
        alternate += 'K'
        pos += substringAt(upper, pos + 1, 'C', 'K', 'Q') ? 2 : 1
        break
      }

      case 'D': {
        if (substringAt(upper, pos, 'DG')) {
          if (substringAt(upper, pos + 2, 'I', 'E', 'Y')) {
            // 'edge' → J
            primary += 'J'
            alternate += 'J'
            pos += 3
          } else {
            // 'edgar' → TK
            primary += 'TK'
            alternate += 'TK'
            pos += 2
          }
          break
        }
        if (substringAt(upper, pos, 'DT', 'DD')) {
          primary += 'T'
          alternate += 'T'
          pos += 2
          break
        }
        primary += 'T'
        alternate += 'T'
        pos++
        break
      }

      case 'F': {
        primary += 'F'
        alternate += 'F'
        pos += charAt(chars, pos + 1) === 'F' ? 2 : 1
        break
      }

      case 'G': {
        if (charAt(chars, pos + 1) === 'H') {
          if (pos > 0 && !isVowel(charAt(chars, pos - 1))) {
            // 'laugh' → K
            primary += 'K'
            alternate += 'K'
            pos += 2
            break
          }

          if (pos === 0) {
            // 'ghislaine', 'ghiradelli'
            if (charAt(chars, pos + 2) === 'I') {
              primary += 'J'
              alternate += 'J'
            } else {
              primary += 'K'
              alternate += 'K'
            }
            pos += 2
            break
          }

          // 'enough', 'tough' — silent GH after vowels
          if ((pos > 1 && substringAt(upper, pos - 2, 'B', 'H', 'D')) ||
              (pos > 2 && substringAt(upper, pos - 3, 'B', 'H', 'D')) ||
              (pos > 3 && substringAt(upper, pos - 4, 'B', 'H'))) {
            pos += 2
            break
          }

          // 'ugh', 'laugh' after certain consonants
          if (pos > 2 && charAt(chars, pos - 1) === 'U' &&
              substringAt(upper, pos - 3, 'C', 'G', 'L', 'R', 'T')) {
            primary += 'F'
            alternate += 'F'
          } else if (pos > 0 && charAt(chars, pos - 1) !== 'I') {
            primary += 'K'
            alternate += 'K'
          }
          pos += 2
          break
        }

        if (charAt(chars, pos + 1) === 'N') {
          if (pos === 1 && isVowel(charAt(chars, 0)) && !isSlavoGermanic) {
            primary += 'KN'
            alternate += 'N'
          } else if (!substringAt(upper, pos + 2, 'EY') &&
                     charAt(chars, pos + 1) !== 'Y' && !isSlavoGermanic) {
            primary += 'N'
            alternate += 'KN'
          } else {
            primary += 'KN'
            alternate += 'KN'
          }
          pos += 2
          break
        }

        // 'tagliamentino'
        if (substringAt(upper, pos + 1, 'LI') && !isSlavoGermanic) {
          primary += 'KL'
          alternate += 'L'
          pos += 2
          break
        }

        // initial GY/GE/GI/GEP/GEB/GEL/GEY/GIB/GIL/GIN/GIE/GEI/GER
        if (pos === 0 && (charAt(chars, pos + 1) === 'Y' ||
            substringAt(upper, pos + 1, 'ES', 'EP', 'EB', 'EL', 'EY', 'IB', 'IL', 'IN', 'IE', 'EI', 'ER'))) {
          primary += 'K'
          alternate += 'J'
          pos += 2
          break
        }

        // -ger-, -gy-
        if ((substringAt(upper, pos + 1, 'ER') || charAt(chars, pos + 1) === 'Y') &&
            !substringAt(upper, 0, 'DANGER', 'RANGER', 'MANGER') &&
            !substringAt(upper, pos - 1, 'E', 'I') &&
            !substringAt(upper, pos - 1, 'RGY', 'OGY')) {
          primary += 'K'
          alternate += 'J'
          pos += 2
          break
        }

        // Italian E/I
        if (substringAt(upper, pos + 1, 'E', 'I', 'Y') ||
            substringAt(upper, pos - 1, 'AGGI', 'OGGI')) {
          if (substringAt(upper, 0, 'VAN ', 'VON ') ||
              substringAt(upper, 0, 'SCH') ||
              substringAt(upper, pos + 1, 'ET')) {
            primary += 'K'
            alternate += 'K'
          } else if (substringAt(upper, pos + 1, 'IER')) {
            primary += 'J'
            alternate += 'J'
          } else {
            primary += 'J'
            alternate += 'K'
          }
          pos += 2
          break
        }

        primary += 'K'
        alternate += 'K'
        pos += charAt(chars, pos + 1) === 'G' ? 2 : 1
        break
      }

      case 'H': {
        // H only codes if before a vowel and not after a vowel
        if (isVowel(charAt(chars, pos + 1)) && (pos === 0 || !isVowel(charAt(chars, pos - 1)))) {
          primary += 'H'
          alternate += 'H'
          pos += 2
        } else {
          pos++
        }
        break
      }

      case 'J': {
        // 'Jose', Spanish J
        if (substringAt(upper, pos, 'JOSE') || substringAt(upper, 0, 'SAN ')) {
          if ((pos === 0 && charAt(chars, pos + 4) === ' ') || substringAt(upper, 0, 'SAN ')) {
            primary += 'H'
            alternate += 'H'
          } else {
            primary += 'J'
            alternate += 'H'
          }
          pos++
          break
        }

        if (pos === 0) {
          primary += 'J'
          alternate += 'A'
        } else if (isVowel(charAt(chars, pos - 1)) && !isSlavoGermanic &&
                   (charAt(chars, pos + 1) === 'A' || charAt(chars, pos + 1) === 'O')) {
          primary += 'J'
          alternate += 'H'
        } else if (pos === last) {
          primary += 'J'
          alternate += ''
        } else if (!substringAt(upper, pos + 1, 'L', 'T', 'K', 'S', 'N', 'M', 'B', 'Z') &&
                   !substringAt(upper, pos - 1, 'S', 'K', 'L')) {
          primary += 'J'
          alternate += 'J'
        }

        pos += charAt(chars, pos + 1) === 'J' ? 2 : 1
        break
      }

      case 'K': {
        primary += 'K'
        alternate += 'K'
        pos += charAt(chars, pos + 1) === 'K' ? 2 : 1
        break
      }

      case 'L': {
        if (charAt(chars, pos + 1) === 'L') {
          // Spanish 'll'
          if ((pos === len - 3 && substringAt(upper, pos - 1, 'ILLO', 'ILLA', 'ALLE')) ||
              ((substringAt(upper, last - 1, 'AS', 'OS') ||
                substringAt(upper, last, 'A', 'O')) && substringAt(upper, pos - 1, 'ALLE'))) {
            primary += 'L'
            alternate += ''
            pos += 2
            break
          }
          pos += 2
        } else {
          pos++
        }
        primary += 'L'
        alternate += 'L'
        break
      }

      case 'M': {
        primary += 'M'
        alternate += 'M'
        // 'dumb', 'thumb'
        if (substringAt(upper, pos - 1, 'UMB') &&
            (pos + 1 === last || substringAt(upper, pos + 2, 'ER'))) {
          pos += 2
        } else {
          pos += charAt(chars, pos + 1) === 'M' ? 2 : 1
        }
        break
      }

      case 'N': {
        primary += 'N'
        alternate += 'N'
        pos += charAt(chars, pos + 1) === 'N' ? 2 : 1
        break
      }

      case 'P': {
        if (charAt(chars, pos + 1) === 'H') {
          primary += 'F'
          alternate += 'F'
          pos += 2
          break
        }
        // also PB
        primary += 'P'
        alternate += 'P'
        pos += substringAt(upper, pos + 1, 'P', 'B') ? 2 : 1
        break
      }

      case 'Q': {
        primary += 'K'
        alternate += 'K'
        pos += charAt(chars, pos + 1) === 'Q' ? 2 : 1
        break
      }

      case 'R': {
        // French ending
        if (pos === last && !isSlavoGermanic &&
            substringAt(upper, pos - 2, 'IE') &&
            !substringAt(upper, pos - 4, 'ME', 'MA')) {
          alternate += 'R'
        } else {
          primary += 'R'
          alternate += 'R'
        }
        pos += charAt(chars, pos + 1) === 'R' ? 2 : 1
        break
      }

      case 'S': {
        // 'island', 'isle', 'Carlisle'
        if (substringAt(upper, pos - 1, 'ISL', 'YSL')) {
          pos++
          break
        }

        // Special handling 'sugar'
        if (pos === 0 && substringAt(upper, pos, 'SUGAR')) {
          primary += 'X'
          alternate += 'S'
          pos++
          break
        }

        if (substringAt(upper, pos, 'SH')) {
          // Germanic 'SCH'
          if (substringAt(upper, pos + 1, 'HEIM', 'HOEK', 'HOLM', 'HOLZ')) {
            primary += 'S'
            alternate += 'S'
          } else {
            primary += 'X'
            alternate += 'X'
          }
          pos += 2
          break
        }

        // Italian/Armenian 'SIO', 'SIA'
        if (substringAt(upper, pos, 'SIO', 'SIA') || substringAt(upper, pos, 'SIAN')) {
          if (!isSlavoGermanic) {
            primary += 'S'
            alternate += 'X'
          } else {
            primary += 'S'
            alternate += 'S'
          }
          pos += 3
          break
        }

        // German/Polish 'SC' at start or followed by Z
        if ((pos === 0 && substringAt(upper, pos + 1, 'M', 'N', 'L', 'W')) ||
            substringAt(upper, pos + 1, 'Z')) {
          primary += 'S'
          alternate += 'X'
          pos += substringAt(upper, pos + 1, 'Z') ? 2 : 1
          break
        }

        if (substringAt(upper, pos, 'SC')) {
          // 'SCH' → Schiller, Schoenberg
          if (charAt(chars, pos + 2) === 'H') {
            // Dutch: 'school', 'schooner'
            if (substringAt(upper, pos + 3, 'OO', 'ER', 'EN', 'UY', 'ED', 'EM')) {
              // 'schermerhorn', 'schenker'
              if (substringAt(upper, pos + 3, 'ER', 'EN')) {
                primary += 'X'
                alternate += 'SK'
              } else {
                primary += 'SK'
                alternate += 'SK'
              }
            } else {
              if (pos === 0 && !isVowel(charAt(chars, 3)) && charAt(chars, 3) !== 'W') {
                primary += 'X'
                alternate += 'S'
              } else {
                primary += 'X'
                alternate += 'X'
              }
            }
            pos += 3
            break
          }

          if (substringAt(upper, pos + 2, 'I', 'E', 'Y')) {
            primary += 'S'
            alternate += 'S'
            pos += 3
            break
          }

          primary += 'SK'
          alternate += 'SK'
          pos += 3
          break
        }

        // French: final 'AOS', 'OIS'
        if (pos === last && substringAt(upper, pos - 2, 'AI', 'OI')) {
          alternate += 'S'
        } else {
          primary += 'S'
          alternate += 'S'
        }

        pos += substringAt(upper, pos + 1, 'S', 'Z') ? 2 : 1
        break
      }

      case 'T': {
        if (substringAt(upper, pos, 'TION') || substringAt(upper, pos, 'TIA', 'TCH')) {
          primary += 'X'
          alternate += 'X'
          pos += 3
          break
        }

        if (substringAt(upper, pos, 'TH') || substringAt(upper, pos, 'TTH')) {
          // Greek origin
          if (substringAt(upper, pos + 2, 'OM', 'AM') || substringAt(upper, 0, 'VAN ', 'VON ') ||
              substringAt(upper, 0, 'SCH')) {
            primary += 'T'
            alternate += 'T'
          } else {
            primary += '0' // theta
            alternate += 'T'
          }
          pos += 2
          break
        }

        primary += 'T'
        alternate += 'T'
        pos += substringAt(upper, pos + 1, 'T', 'D') ? 2 : 1
        break
      }

      case 'V': {
        primary += 'F'
        alternate += 'F'
        pos += charAt(chars, pos + 1) === 'V' ? 2 : 1
        break
      }

      case 'W': {
        // 'WR' → R
        if (charAt(chars, pos + 1) === 'R') {
          primary += 'R'
          alternate += 'R'
          pos += 2
          break
        }

        if (pos === 0) {
          if (isVowel(charAt(chars, pos + 1))) {
            primary += 'A'
            alternate += 'F'
          } else if (charAt(chars, pos + 1) === 'H') {
            primary += 'A'
            alternate += 'A'
          }
        }

        // Arnow, not: 'EWSKI', 'EWSKY', 'OWSKI', 'OWSKY'
        if ((pos > 0 && isVowel(charAt(chars, pos - 1))) ||
            substringAt(upper, pos - 1, 'EWSKI', 'EWSKY', 'OWSKI', 'OWSKY') ||
            substringAt(upper, 0, 'SCH')) {
          alternate += 'F'
          pos++
          break
        }

        // 'WICZ', 'WITZ'
        if (substringAt(upper, pos, 'WICZ', 'WITZ')) {
          primary += 'TS'
          alternate += 'FX'
          pos += 4
          break
        }

        pos++
        break
      }

      case 'X': {
        // French 'AUX' etc. at end
        if (!(pos === last && (substringAt(upper, pos - 3, 'IAU', 'EAU') ||
              substringAt(upper, pos - 2, 'AU', 'OU')))) {
          primary += 'KS'
          alternate += 'KS'
        }
        pos += substringAt(upper, pos + 1, 'C', 'X') ? 2 : 1
        break
      }

      case 'Z': {
        // Chinese pinyin 'ZH'
        if (charAt(chars, pos + 1) === 'H') {
          primary += 'J'
          alternate += 'J'
          pos += 2
          break
        }

        if (substringAt(upper, pos + 1, 'ZO', 'ZI', 'ZA') ||
            (isSlavoGermanic && pos > 0 && charAt(chars, pos - 1) !== 'T')) {
          primary += 'S'
          alternate += 'TS'
        } else {
          primary += 'S'
          alternate += 'S'
        }

        pos += charAt(chars, pos + 1) === 'Z' ? 2 : 1
        break
      }

      default: {
        // Ñ, Ç handled as their base letters; everything else skipped
        pos++
        break
      }
    }
  }

  // Truncate to max 4 characters
  const p = primary.slice(0, 4)
  const a = alternate.slice(0, 4)
  return [p, a.length > 0 ? a : p]
}

// ─── Utility helpers ──────────────────────────────────────────────────────────

function charAt(chars: string[], pos: number): string {
  return pos >= 0 && pos < chars.length ? chars[pos]! : ''
}

function isVowel(ch: string): boolean {
  return ch === 'A' || ch === 'E' || ch === 'I' || ch === 'O' || ch === 'U' || ch === 'Y'
}

/**
 * Returns `true` if the string at the given position starts with any of the
 * provided substrings.
 */
function startsWith(str: string, pos: number, ...prefixes: string[]): boolean {
  for (const prefix of prefixes) {
    if (str.startsWith(prefix, pos)) return true
  }
  return false
}

/**
 * Returns `true` if the string at the given position contains any of the
 * provided substrings.
 */
function substringAt(str: string, pos: number, ...substrings: string[]): boolean {
  if (pos < 0 || pos >= str.length) return false
  for (const sub of substrings) {
    if (str.startsWith(sub, pos)) return true
  }
  return false
}
