import { SearchError } from '@kevinsearch/core'
import type { IMatcher } from '../matchers/IMatcher.js'
import type { IScanner } from './IScanner.js'

/**
 * Scans a document by traversing a dot-notation path and then delegating
 * value evaluation to an `IMatcher`.
 *
 * ### Path syntax
 * A simple dot-notation string: `'user.profile.name'`
 * Segments are split on `'.'`. Dynamic bracket notation (`[0]`) is NOT
 * supported — use dot-only paths.
 *
 * ### Array fan-out
 * If any intermediate segment (or the final segment) resolves to an `Array`,
 * `JSONPathScanner` fans out via `Array.prototype.some()`: the scan returns
 * `true` as soon as ANY element satisfies the remaining path + matcher.
 *
 * Example: path `'employees.name'`, document:
 * ```json
 * { "employees": [{ "name": "Alice" }, { "name": "Bob" }] }
 * ```
 * The array at `employees` is fanned out — for each element the remaining
 * segment `'name'` is resolved and the value is tested against the matcher.
 * If matcher matches `'Bob'`, `scan()` returns `true`.
 *
 * ### Null-safety
 * If any segment is missing or `null`/`undefined`, the scan returns `false`
 * without throwing.
 *
 * ### Type coercion for matcher
 * Only `string` and `number` values are passed to the matcher; numbers are
 * converted to their decimal string representation (`String(value)`). Any
 * other type causes `false` to be returned for that leaf.
 *
 * @example
 * ```typescript
 * const scanner = new JSONPathScanner('user.name', new ExactMatcher('Alice'))
 * scanner.scan({ user: { name: 'Alice' } }) // true
 * scanner.scan({ user: { name: 'Bob'  } }) // false
 *
 * // Array fan-out
 * const s2 = new JSONPathScanner('tags', new ExactMatcher('typescript'))
 * s2.scan({ tags: ['javascript', 'typescript'] }) // true
 * ```
 */
export class JSONPathScanner implements IScanner {
  private readonly segments: readonly string[]

  constructor(
    path: string,
    private readonly matcher: IMatcher,
  ) {
    if (!path || path.trim().length === 0) {
      throw new SearchError(
        'JSONPathScanner: path must be a non-empty string.',
        'INVALID_FILTER',
        { path },
      )
    }
    this.segments = path.split('.')
  }

  scan(doc: Record<string, unknown>): boolean {
    return this.#matchAt(doc as unknown, this.segments, 0)
  }

  /**
   * Recursively walks the value tree using segments starting at `index`.
   * Returns `true` when the matcher succeeds on a leaf; `false` otherwise.
   */
  #matchAt(current: unknown, segments: readonly string[], index: number): boolean {
    // Consumed all segments — evaluate current value against matcher.
    if (index === segments.length) {
      if (typeof current === 'string') {
        return this.matcher.match(current)
      }
      if (typeof current === 'number') {
        return this.matcher.match(String(current))
      }
      // Array at final position: fan out
      if (Array.isArray(current)) {
        return current.some(element => this.#matchAt(element, segments, index))
      }
      return false
    }

    if (current === null || current === undefined) return false

    // Array mid-path: fan out
    if (Array.isArray(current)) {
      return current.some(element => this.#matchAt(element, segments, index))
    }

    // Plain object: descend into next segment
    if (typeof current !== 'object') return false

    // Safe indexed access — result may be `undefined`
    const key = segments[index] as string
    const next = (current as Record<string, unknown>)[key]
    return this.#matchAt(next, segments, index + 1)
  }
}
