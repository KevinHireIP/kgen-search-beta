import { SearchError } from '@kevinsearch/core'
import type { IScanner } from './IScanner.js'

export interface RangeScannerOptions {
  /**
   * Inclusive lower bound.
   * - For numeric fields: compared directly.
   * - For `Date` fields: compared as milliseconds since epoch.
   * If omitted, no lower bound is applied.
   */
  min?: number
  /**
   * Inclusive upper bound.
   * - For numeric fields: compared directly.
   * - For `Date` fields: compared as milliseconds since epoch.
   * If omitted, no upper bound is applied.
   */
  max?: number
}

/**
 * Scans a document by checking whether a numeric or `Date` value at a
 * dot-notation path falls within a `[min, max]` range (both inclusive).
 *
 * ### Path syntax
 * Dot-notation: `'order.total'`, `'event.startDate'`
 *
 * ### Array fan-out
 * If the value at the path is an `Array`, the scan returns `true` if **any**
 * element satisfies the range.
 *
 * ### Supported value types
 * - `number` — compared directly.
 * - `Date` — converted to `Date.prototype.getTime()` (ms since epoch).
 * - Everything else (`string`, `boolean`, object, `null`, `undefined`) →
 *   returns `false` without throwing.
 *
 * ### Boundary semantics
 * | `min` | `max` | Condition           |
 * |-------|-------|---------------------|
 * | set   | set   | `min ≤ v ≤ max`     |
 * | set   | unset | `v ≥ min`           |
 * | unset | set   | `v ≤ max`           |
 * | unset | unset | `true` for any numeric/Date |
 *
 * @example
 * ```typescript
 * const scanner = new RangeScanner('price', { min: 10, max: 100 })
 * scanner.scan({ price: 55  }) // true
 * scanner.scan({ price: 5   }) // false
 * scanner.scan({ price: 200 }) // false
 *
 * // Date support
 * const dateScanner = new RangeScanner('created', {
 *   min: new Date('2024-01-01').getTime(),
 *   max: new Date('2024-12-31').getTime(),
 * })
 * dateScanner.scan({ created: new Date('2024-06-15') }) // true
 * ```
 */
export class RangeScanner implements IScanner {
  private readonly segments: readonly string[]
  private readonly min: number | undefined
  private readonly max: number | undefined

  constructor(path: string, options: RangeScannerOptions = {}) {
    if (!path || path.trim().length === 0) {
      throw new SearchError(
        'RangeScanner: path must be a non-empty string.',
        'INVALID_FILTER',
        { path },
      )
    }
    this.segments = path.split('.')
    this.min = options.min
    this.max = options.max
  }

  scan(doc: Record<string, unknown>): boolean {
    const value = resolvePathValue(doc as unknown, this.segments, 0)
    return this.#checkValue(value)
  }

  #checkValue(value: unknown): boolean {
    if (Array.isArray(value)) {
      return value.some(element => this.#checkValue(element))
    }

    let numeric: number
    if (typeof value === 'number') {
      if (Number.isNaN(value)) return false
      numeric = value
    } else if (value instanceof Date) {
      numeric = value.getTime()
    } else {
      return false
    }

    if (this.min !== undefined && numeric < this.min) return false
    if (this.max !== undefined && numeric > this.max) return false
    return true
  }
}

/**
 * Shared path traversal helper used by RangeScanner and ExistenceScanner.
 *
 * Returns the raw value at the resolved path (may be `undefined`, an
 * object, an array, a primitive, or `null`). Does NOT throw.
 *
 * Array fan-out at intermediate segments: if an intermediate segment
 * resolves to an Array, returns an Array of the next-segment values taken
 * from each element (recursive fan-out). The calling scanner decides what
 * to do with the resulting array.
 */
export function resolvePathValue(
  current: unknown,
  segments: readonly string[],
  index: number,
): unknown {
  if (index === segments.length) return current
  if (current === null || current === undefined) return undefined

  // Array mid-path fan-out — return array of resolved sub-values.
  if (Array.isArray(current)) {
    return current.map(element => resolvePathValue(element, segments, index))
  }

  if (typeof current !== 'object') return undefined

  const key = segments[index] as string
  const next = (current as Record<string, unknown>)[key]
  return resolvePathValue(next, segments, index + 1)
}
