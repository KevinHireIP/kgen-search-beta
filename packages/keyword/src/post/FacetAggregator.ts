import type { FacetMap, FacetBucket } from '@kevinsearch/core'

/**
 * Aggregates field values across a document collection to produce facet counts.
 *
 * ### What it does
 * For each requested field, `FacetAggregator` iterates every document and
 * tallies how many times each distinct value appears. The result is a `FacetMap`
 * (imported from `@kevinsearch/core`) that drives sidebar filter UI.
 *
 * ### Supported value types
 * - `string` — stored as-is.
 * - `number` — stored as-is (preserves numeric ordering in the UI).
 * - `string[] | number[]` — each element is counted individually (fan-out).
 *   Enables `skills: ['React', 'Node.js']` to contribute to both skill buckets.
 * - All other types (object, boolean, null, undefined) are skipped.
 *
 * ### Output ordering
 * Buckets are sorted **count descending**, then **value ascending** (locale-
 * aware string comparison for stability). This matches what users expect: the
 * most common categories appear first.
 *
 * ### Important: run BEFORE pagination
 * Facets must be computed on the FULL result set, not on the paginated slice.
 * `KeywordEngine` will call this after scoring but before `Paginator`.
 *
 * @example
 * ```typescript
 * const agg = new FacetAggregator()
 * const facets = agg.aggregate(docs, ['category', 'status'])
 * // → {
 * //   category: [{ value: 'news', count: 5 }, { value: 'tech', count: 2 }],
 * //   status:   [{ value: 'active', count: 6 }, { value: 'draft', count: 1 }],
 * // }
 * ```
 */
export class FacetAggregator {
  /**
   * Computes facet buckets for the requested fields.
   *
   * @param docs         Full (un-paginated) document array.
   * @param facetFields  Field names to aggregate.
   * @returns            `FacetMap` — one bucket array per field, sorted by count desc.
   */
  aggregate(docs: Record<string, unknown>[], facetFields: string[]): FacetMap {
    if (facetFields.length === 0 || docs.length === 0) {
      const empty: FacetMap = {}
      for (const field of facetFields) empty[field] = []
      return empty
    }

    // field → (value → count)
    // Use a Map<string | number, number> keyed by the actual value.
    // Strings and numbers are both directly usable as Map keys.
    const counters = new Map<string, Map<string | number, number>>()
    for (const field of facetFields) {
      counters.set(field, new Map())
    }

    for (const doc of docs) {
      for (const field of facetFields) {
        const raw = doc[field]
        if (raw === null || raw === undefined) continue

        // Array fan-out: each string/number element counted individually.
        // Enables multi-value fields like skills: ['React', 'Node.js'].
        if (Array.isArray(raw)) {
          const counter = counters.get(field)!
          for (const item of raw) {
            if (typeof item === 'string' || typeof item === 'number') {
              counter.set(item, (counter.get(item) ?? 0) + 1)
            }
          }
          continue
        }

        // Only scalar string / number values are facetable in Stream 1
        if (typeof raw !== 'string' && typeof raw !== 'number') continue

        const counter = counters.get(field)!
        counter.set(raw, (counter.get(raw) ?? 0) + 1)
      }
    }

    const result: FacetMap = {}
    for (const field of facetFields) {
      const counter = counters.get(field)!
      const buckets: FacetBucket[] = []
      for (const [value, count] of counter) {
        buckets.push({ value, count })
      }
      // Count descending; stable tie-break: value ascending (locale-aware for strings)
      buckets.sort((a, b) => {
        const countDiff = b.count - a.count
        if (countDiff !== 0) return countDiff
        return String(a.value).localeCompare(String(b.value))
      })
      result[field] = buckets
    }
    return result
  }
}
