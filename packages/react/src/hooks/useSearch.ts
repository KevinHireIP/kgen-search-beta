'use client'

import { useCallback, useEffect, useReducer, useRef } from 'react'
import type { IQuery, IResult, ISearchEngine } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface UseSearchOptions {
  /** Debounce delay in ms before firing a search. Default: 300. */
  debounceMs?: number
  /** Page size for offset pagination. Default: 20. */
  pageSize?: number
  /**
   * Called when search throws. If not provided, error is stored in state only.
   * Receives a SearchError (or any Error thrown by the engine implementation).
   */
  onError?: (err: Error) => void
}

export interface UseSearchState<T> {
  results: IResult<T> | null
  loading: boolean
  /** Last error thrown by the engine, or null if the last search succeeded. */
  error: Error | null
}

type Action<T> =
  | { type: 'SEARCH_START' }
  | { type: 'SEARCH_SUCCESS'; payload: IResult<T> }
  | { type: 'SEARCH_ERROR'; payload: Error }
  | { type: 'RESET' }

// ─────────────────────────────────────────────────────────────
// Reducer — pure, easy to test without React
// ─────────────────────────────────────────────────────────────

function reducer<T>(state: UseSearchState<T>, action: Action<T>): UseSearchState<T> {
  switch (action.type) {
    case 'SEARCH_START':
      return { ...state, loading: true, error: null }
    case 'SEARCH_SUCCESS':
      return { results: action.payload, loading: false, error: null }
    case 'SEARCH_ERROR':
      return { ...state, loading: false, error: action.payload }
    case 'RESET':
      return { results: null, loading: false, error: null }
  }
}

const initialState = <T>(): UseSearchState<T> => ({
  results: null,
  loading: false,
  error: null,
})

// ─────────────────────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────────────────────

/**
 * `useSearch` — Core search hook for @kevinsearch.
 *
 * Accepts any `ISearchEngine<T>` — KeywordEngine, ScanEngine, AgentEngine, or
 * any custom implementation. The hook is engine-agnostic (P3 — Modular Isolation).
 *
 * Features:
 * - Debounced search on `query` change (default 300 ms)
 * - AbortController — prior in-flight search is cancelled when a new query arrives
 * - Idiomatic reducer state — no race conditions between success/error dispatches
 * - Stable `search` function reference (useCallback) — safe as useEffect dependency
 *
 * @example
 * ```tsx
 * const engine = useMemo(() => new KeywordEngine(adapter), [adapter])
 * const { results, loading, error } = useSearch(engine, query)
 * ```
 */
export function useSearch<T extends object>(
  engine: ISearchEngine<T> | null | undefined,
  query: string,
  options: UseSearchOptions = {},
): UseSearchState<T> {
  const { debounceMs = 300, pageSize = 20, onError } = options

  const [state, dispatch] = useReducer(reducer<T>, undefined, initialState<T>)

  // Stable refs so callbacks don't close over stale values
  const engineRef = useRef(engine)
  const onErrorRef = useRef(onError)
  useEffect(() => { engineRef.current = engine }, [engine])
  useEffect(() => { onErrorRef.current = onError }, [onError])

  const search = useCallback(
    async (rawQuery: string, signal: AbortSignal): Promise<void> => {
      const currentEngine = engineRef.current
      if (!currentEngine || rawQuery.trim() === '') {
        dispatch({ type: 'RESET' })
        return
      }

      dispatch({ type: 'SEARCH_START' })

      const q: IQuery = {
        raw: rawQuery,
        pagination: { type: 'offset', page: 0, size: pageSize },
      }

      try {
        const result = await currentEngine.search(q)
        if (signal.aborted) return
        dispatch({ type: 'SEARCH_SUCCESS', payload: result })
      } catch (err: unknown) {
        if (signal.aborted) return
        const error = err instanceof Error ? err : new Error(String(err))
        dispatch({ type: 'SEARCH_ERROR', payload: error })
        onErrorRef.current?.(error)
      }
    },
    [pageSize],
  )

  useEffect(() => {
    const controller = new AbortController()

    if (query.trim() === '') {
      dispatch({ type: 'RESET' })
      return
    }

    const timerId = setTimeout(() => {
      void search(query, controller.signal)
    }, debounceMs)

    return () => {
      clearTimeout(timerId)
      controller.abort()
    }
  }, [query, debounceMs, search])

  return state
}
