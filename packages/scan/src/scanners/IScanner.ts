/**
 * Core interface for all document-level scanners in Stream 2.
 *
 * A Scanner is different from a Matcher in scope:
 * - `IMatcher.match(text: string)` — operates on a single extracted string value.
 * - `IScanner.scan(doc: Record<string, unknown>)` — operates on the full
 *   document object. It is responsible for path traversal, type coercion,
 *   and delegating to an `IMatcher` (or performing its own comparison).
 *
 * Design intent: Scanners are the "outer" layer that navigates to a value
 * inside a document; Matchers are the "inner" layer that evaluate that value.
 *
 * @example
 * ```typescript
 * // JSONPathScanner delegates to IMatcher after extracting the value
 * const scanner: IScanner = new JSONPathScanner('user.name', new ExactMatcher('Alice'))
 * scanner.scan({ user: { name: 'Alice' } }) // true
 * scanner.scan({ user: { name: 'Bob'   } }) // false
 *
 * // ExistenceScanner performs its own check — no IMatcher required
 * const exists: IScanner = new ExistenceScanner('user.email')
 * exists.scan({ user: { email: 'a@b.com' } }) // true
 * exists.scan({ user: {} })                    // false
 * ```
 */
export interface IScanner {
  /**
   * Returns `true` if the document satisfies the scanner's condition.
   *
   * @param doc  The document to evaluate. Values at any depth may be
   *             `null`, `undefined`, primitives, objects, or arrays.
   *             Scanners MUST NOT throw for missing or null fields —
   *             return `false` instead.
   */
  scan(doc: Record<string, unknown>): boolean
}
