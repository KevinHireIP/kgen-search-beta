/**
 * Core interface for all scan matchers in Stream 2.
 *
 * Every matcher encapsulates a single matching strategy applied to a plain
 * string value. Matchers are stateless with respect to the text being tested —
 * all configuration (pattern, threshold, options) is supplied at construction
 * time, not at match time.
 *
 * @example
 * ```typescript
 * const m: IMatcher = new ExactMatcher('hello')
 * m.match('hello') // true
 * m.match('world') // false
 * ```
 */
export interface IMatcher {
  /**
   * Returns `true` if `text` satisfies the matcher's condition.
   *
   * @param text  The field value to test. Must be a string — callers are
   *              responsible for coercing non-string field values before calling.
   * @throws {SearchError} Some matchers (e.g. RegexMatcher) may throw when
   *                       the input exceeds safety limits.
   */
  match(text: string): boolean
}
