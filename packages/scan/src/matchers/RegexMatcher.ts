import type { IMatcher } from './IMatcher.js'
import { SearchError } from '@kevinsearch/core'

export interface RegexMatcherOptions {
  /**
   * RegExp flags string, e.g. `'i'` for case-insensitive or `'m'` for multiline.
   * Do NOT pass `'g'` (global) — `lastIndex` state could cause incorrect results
   * across multiple `match()` calls; this class manages `lastIndex` internally.
   */
  flags?: string
}

/**
 * Tests a string against a user-supplied regular expression pattern.
 *
 * ⚠️ SECURITY CRITICAL — OWASP A03 (Injection): ReDoS Guard
 * ─────────────────────────────────────────────────────────────
 * JavaScript's regex engine uses backtracking. Certain patterns (e.g. `(a+)+`)
 * can cause **catastrophic backtracking** — an O(2^n) time complexity that
 * takes the event loop hostage. Because Node.js has no built-in regex timeout,
 * the guard runs BEFORE `new RegExp(pattern)` is called.
 *
 * ### Two-layer ReDoS protection
 *
 * **Layer 1 — Construction time** (`assertSafeRegex`):
 * - Rejects patterns longer than 500 characters.
 * - Rejects patterns containing nested quantifiers:
 *   a group that itself contains a `+`, `*`, or `{n,}` quantifier AND is
 *   followed by another `+`, `*`, or `{n,}` quantifier on the group.
 *   Examples blocked: `(a+)+`, `(.+)+`, `(a*b*)+`, `(?:x+)+`.
 * - Rejects malformed patterns by catching `SyntaxError` from `new RegExp()`.
 *
 * **Layer 2 — Match time** (`match()`):
 * - Rejects input text longer than 5 000 characters. Even a safe pattern can
 *   take significant time on very long strings.
 *
 * Both layers throw `SearchError` with code `'INVALID_QUERY'` so callers can
 * handle them uniformly.
 *
 * @example
 * ```typescript
 * // Safe usage
 * const m = new RegexMatcher('^hello\\s+world$', { flags: 'i' })
 * m.match('Hello   World') // true
 *
 * // ReDoS pattern — throws at construction
 * new RegexMatcher('(a+)+')  // throws SearchError
 *
 * // Long input — throws at match time
 * m.match('x'.repeat(6000)) // throws SearchError
 * ```
 */
export class RegexMatcher implements IMatcher {
  private readonly compiled: RegExp

  constructor(pattern: string, options: RegexMatcherOptions = {}) {
    assertSafeRegex(pattern)
    try {
      this.compiled = new RegExp(pattern, options.flags ?? '')
    } catch (err) {
      throw new SearchError(
        `Invalid regex syntax: ${err instanceof Error ? err.message : String(err)}`,
        'INVALID_QUERY',
        { pattern },
      )
    }
  }

  match(text: string): boolean {
    if (text.length > MAX_INPUT_LENGTH) {
      throw new SearchError(
        `RegexMatcher: input text length ${text.length} exceeds the ${MAX_INPUT_LENGTH}-character ` +
          'safety limit (ReDoS protection). Truncate the input before calling match().',
        'INVALID_QUERY',
        { inputLength: text.length, maxLength: MAX_INPUT_LENGTH },
      )
    }
    // Reset lastIndex before each test to handle patterns with `g` or `y` flags
    // correctly when the same RegexMatcher instance is reused across multiple calls.
    this.compiled.lastIndex = 0
    return this.compiled.test(text)
  }
}

// ── Constants ────────────────────────────────────────────────────────────────

const MAX_PATTERN_LENGTH = 500
const MAX_INPUT_LENGTH = 5_000

/**
 * Detects nested quantifiers that cause catastrophic backtracking.
 *
 * Matches a group `(...)` or non-capturing `(?:...)` where:
 * - the group body contains a `+`, `*`, or `{` quantifier, AND
 * - the group itself is followed by a `+`, `*`, or `{` quantifier.
 *
 * Examples matched (all dangerous): `(a+)+`, `(.+)+`, `(a*b)+`, `(?:x+)+`.
 * False positives are intentional — we prefer over-rejection to security risk.
 */
const NESTED_QUANTIFIER_RE = /\(\??\:?[^()]*[+*{][^()]*\)[+*{]/

/**
 * Asserts that a regex pattern is safe to compile and run.
 * Throws `SearchError` at the first violation found.
 */
export function assertSafeRegex(pattern: string): void {
  // Guard 1: Pattern length
  if (pattern.length > MAX_PATTERN_LENGTH) {
    throw new SearchError(
      `RegexMatcher: pattern length ${pattern.length} exceeds the ${MAX_PATTERN_LENGTH}-character ` +
        'limit (ReDoS protection).',
      'INVALID_QUERY',
      { patternLength: pattern.length, maxLength: MAX_PATTERN_LENGTH },
    )
  }

  // Guard 2: Nested quantifiers → catastrophic backtracking
  if (NESTED_QUANTIFIER_RE.test(pattern)) {
    throw new SearchError(
      'RegexMatcher: pattern contains nested quantifiers which may cause catastrophic ' +
        'backtracking (ReDoS). Example of blocked patterns: (a+)+, (.+)+, (a*b*)+. ' +
        'Rewrite the pattern to avoid quantifiers inside quantified groups.',
      'INVALID_QUERY',
      { pattern },
    )
  }
}
