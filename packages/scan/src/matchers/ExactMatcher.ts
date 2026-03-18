import type { IMatcher } from './IMatcher.js'

export interface ExactMatcherOptions {
  /**
   * When `false`, comparison is case-insensitive.
   * Default: `true` (case-sensitive), which is the most predictable behaviour
   * for "exact" matching — typing 'Hello' will NOT match 'hello'.
   */
  caseSensitive?: boolean
}

/**
 * Tests whether the entire text equals the configured pattern.
 *
 * ### Default: case-sensitive
 * `new ExactMatcher('Hello').match('hello')` → `false`
 * `new ExactMatcher('Hello', { caseSensitive: false }).match('hello')` → `true`
 *
 * ### Algorithm
 * The normalised pattern (`pattern.toLowerCase()` when case-insensitive) is
 * computed once at construction and reused across `match()` calls — O(n)
 * construction, O(n) matching.
 *
 * @example
 * ```typescript
 * const m = new ExactMatcher('typescript', { caseSensitive: false })
 * m.match('TypeScript') // true
 * m.match('typescript') // true
 * m.match('java')       // false
 * ```
 */
export class ExactMatcher implements IMatcher {
  private readonly normalizedPattern: string
  private readonly caseInsensitive: boolean

  constructor(
    private readonly pattern: string,
    options: ExactMatcherOptions = {},
  ) {
    this.caseInsensitive = options.caseSensitive === false
    this.normalizedPattern = this.caseInsensitive ? pattern.toLowerCase() : pattern
  }

  match(text: string): boolean {
    const normalized = this.caseInsensitive ? text.toLowerCase() : text
    return normalized === this.normalizedPattern
  }
}
