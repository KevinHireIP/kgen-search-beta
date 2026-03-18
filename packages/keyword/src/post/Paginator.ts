import type { Hit, Pagination } from '@kevinsearch/core'
import { SearchError } from '@kevinsearch/core'

/**
 * Slices a ranked `Hit<T>[]` array according to the requested pagination strategy.
 *
 * ### Supported strategies
 * | Strategy | Support | Notes |
 * |----------|---------|-------|
 * | `OffsetPagination` | ✅ | `page × size` slice into the array |
 * | `CursorPagination` | ❌ | Throws `SearchError` — offline index has no cursor support |
 *
 * ### Why cursor is unsupported in Stream 1
 * Cursor-based pagination requires a stable server-side sort key that can be
 * encoded into the cursor token (e.g. a database row ID or timestamp). An
 * in-memory BM25 ranking changes every time the index is updated, so there is
 * no stable cursor position. Use `PostgresAdapter` (Phase 2) with a
 * `CursorPagination` query for large datasets that require cursor support.
 *
 * ### Page / size contract
 * - `page` is 0-indexed: `page = 0` returns the first page.
 * - `size` is the maximum number of hits per page.
 * - Returns an empty array if `page × size ≥ hits.length` (past the last page).
 * - Never throws for out-of-range `page` — returns empty array instead.
 *
 * @example
 * ```typescript
 * const paginator = new Paginator()
 * const page0 = paginator.paginate(allHits, { type: 'offset', page: 0, size: 10 })
 * // → allHits[0..9]
 * const page1 = paginator.paginate(allHits, { type: 'offset', page: 1, size: 10 })
 * // → allHits[10..19]
 * ```
 */
export class Paginator {
  /**
   * Slices `hits` according to `pagination`.
   *
   * @param hits        Ranked and sorted `Hit<T>[]` — the FULL result set before pagination.
   * @param pagination  Pagination strategy. Only `OffsetPagination` is supported.
   * @returns           The requested page slice of `hits`.
   * @throws {SearchError} With code `'INVALID_QUERY'` when `CursorPagination` is provided.
   */
  paginate<T>(hits: Hit<T>[], pagination: Pagination): Hit<T>[] {
    if (pagination.type === 'cursor') {
      throw new SearchError(
        'Stream 1 (keyword) does not support CursorPagination for offline in-memory index. ' +
          'Use OffsetPagination, or switch to a PostgresAdapter (Phase 2) for cursor support.',
        'INVALID_QUERY',
        { paginationType: 'cursor', stream: 1 },
      )
    }

    const { page, size } = pagination
    const start = page * size
    return hits.slice(start, start + size)
  }
}
