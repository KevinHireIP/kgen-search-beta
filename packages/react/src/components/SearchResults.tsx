import { type ReactElement, type ReactNode } from 'react'
import type { Hit, IResult } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface SearchResultsProps<T extends object> {
  /** Search result from `useSearch` or `useSearchStream`. */
  results: IResult<T> | null
  /** Individual hits array — use this with `useSearchStream` instead of `results`. */
  hits?: Hit<T>[]
  /** True while a search request is in-flight. */
  loading?: boolean
  /** Error from the search engine, if any. */
  error?: Error | null
  /**
   * Render-prop for each hit.
   * @param hit  The individual hit (document + metadata).
   * @param index  Zero-based position in the results list.
   */
  renderItem: (hit: Hit<T>, index: number) => ReactNode
  /** Renders when there are no results and `loading` is false. Default: null */
  renderEmpty?: () => ReactNode
  /** Renders while `loading` is true. Default: null */
  renderLoading?: () => ReactNode
  /** Renders when `error` is truthy. Default: null */
  renderError?: (error: Error) => ReactNode
}

// ─────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────

/**
 * `SearchResults` — Headless results list component.
 *
 * Handles all state permutations (loading / error / empty / data) and
 * delegates every rendering decision to the consumer via render-props.
 *
 * Architecture rules enforced:
 * - NO CSS, NO Tailwind classes, NO inline styles (headless pattern)
 * - NO engine import — consumes `IResult<T>` interface from core
 * - Generic over `T extends object` — works for any document shape
 * - `'use client'` declared: used in client contexts with hooks
 *
 * @example
 * ```tsx
 * <SearchResults
 *   results={results}
 *   loading={loading}
 *   error={error}
 *   renderItem={(hit, index) => <div key={index}>{String(hit.doc.title)}</div>}
 *   renderLoading={() => <span>Searching…</span>}
 *   renderEmpty={() => <span>No results found.</span>}
 *   renderError={(e) => <span>Error: {e.message}</span>}
 * />
 * ```
 */
export function SearchResults<T extends object>({
  results,
  hits: hitsProp,
  loading = false,
  error = null,
  renderItem,
  renderEmpty,
  renderLoading,
  renderError,
}: SearchResultsProps<T>): ReactElement | null {
  if (loading) {
    return renderLoading != null ? (renderLoading() as ReactElement) : null
  }

  if (error != null) {
    return renderError != null ? (renderError(error) as ReactElement) : null
  }

  // Prefer explicit `hits` prop (streaming) over `results.hits`
  const hits: Hit<T>[] = hitsProp ?? results?.hits ?? []

  if (hits.length === 0) {
    // Only show empty state when a search has actually been attempted
    const hasQuery = results !== null || hitsProp !== undefined
    if (!hasQuery) return null
    return renderEmpty != null ? (renderEmpty() as ReactElement) : null
  }

  return (
    <>
      {hits.map((hit, index) => renderItem(hit, index))}
    </>
  )
}
