import { SearchError } from '@kevinsearch/core'
import { resolvePathValue } from './RangeScanner.js'
import type { IScanner } from './IScanner.js'

/**
 * Scans a document by checking whether a value **exists** at a dot-notation
 * path — i.e., the resolved value is neither `null` nor `undefined`.
 *
 * ### Path syntax
 * Dot-notation: `'user.profile.bio'`, `'order.shippedAt'`
 *
 * ### Array semantics
 * If the path resolves through an Array, `ExistenceScanner` uses the same
 * fan-out as `RangeScanner` via `resolvePathValue`. The resulting array from
 * fan-out is itself considered "existing" if it has at least one element that
 * is not `null`/`undefined`.
 *
 * ### When to use
 * - Check whether an optional field is populated: `new ExistenceScanner('user.avatar')`
 * - Drive `FilterClause` operators `'exists'` and `'notExists'` by combining
 *   with a logical inversion wrapper when needed.
 *
 * @example
 * ```typescript
 * const scanner = new ExistenceScanner('user.email')
 * scanner.scan({ user: { email: 'a@b.com' } }) // true  — value present
 * scanner.scan({ user: { email: null }       }) // false — null means absent
 * scanner.scan({ user: {} })                    // false — key missing
 * scanner.scan({ orders: [] })                  // false — wrong path
 * ```
 */
export class ExistenceScanner implements IScanner {
  private readonly segments: readonly string[]

  constructor(path: string) {
    if (!path || path.trim().length === 0) {
      throw new SearchError(
        'ExistenceScanner: path must be a non-empty string.',
        'INVALID_FILTER',
        { path },
      )
    }
    this.segments = path.split('.')
  }

  scan(doc: Record<string, unknown>): boolean {
    const value = resolvePathValue(doc as unknown, this.segments, 0)
    return this.#exists(value)
  }

  #exists(value: unknown): boolean {
    if (value === null || value === undefined) return false
    // Fan-out array: true if any element exists
    if (Array.isArray(value)) {
      return value.some(element => this.#exists(element))
    }
    return true
  }
}
