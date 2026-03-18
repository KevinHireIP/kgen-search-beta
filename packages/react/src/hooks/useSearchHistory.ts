'use client'

import { useCallback, useEffect, useState } from 'react'

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface SearchHistoryEntry {
  query: string
  /** Unix timestamp (ms) when the query was added. */
  timestamp: number
}

export interface UseSearchHistoryOptions {
  /** localStorage key. Default: 'kevinsearch:history'. */
  storageKey?: string
  /** Maximum entries to retain. Oldest entries are evicted. Default: 20. */
  maxItems?: number
}

export interface UseSearchHistoryReturn {
  history: SearchHistoryEntry[]
  /** Prepend a query to the history. Deduplicates: existing entry is removed and re-added at top. */
  addEntry: (query: string) => void
  /** Remove a specific query from the history. */
  removeEntry: (query: string) => void
  /** Clear all history. */
  clearHistory: () => void
}

// ─────────────────────────────────────────────────────────────
// localStorage helpers — all wrapped in try/catch
// (localStorage throws in private browsing / SSR / some browser extensions)
// ─────────────────────────────────────────────────────────────

function readStorage(key: string): SearchHistoryEntry[] {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    // Validate shape of each entry — discard malformed entries silently
    return parsed.filter(
      (item): item is SearchHistoryEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Record<string, unknown>)['query'] === 'string' &&
        typeof (item as Record<string, unknown>)['timestamp'] === 'number',
    )
  } catch {
    return []
  }
}

function writeStorage(key: string, entries: SearchHistoryEntry[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(entries))
  } catch {
    // Quota exceeded or storage blocked — fail silently
  }
}

// ─────────────────────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────────────────────

/**
 * `useSearchHistory` — Persists search query history in localStorage.
 *
 * All localStorage reads/writes are wrapped in try/catch to handle:
 * - SSR environments (localStorage not available on server)
 * - Private/incognito browsing (storage may be blocked)
 * - Storage quota exceeded
 * - Malformed existing data from other versions
 *
 * @example
 * ```tsx
 * const { history, addEntry, clearHistory } = useSearchHistory({ maxItems: 10 })
 *
 * // After user submits a search:
 * addEntry(query)
 * ```
 */
export function useSearchHistory(
  options: UseSearchHistoryOptions = {},
): UseSearchHistoryReturn {
  const { storageKey = 'kevinsearch:history', maxItems = 20 } = options

  const [history, setHistory] = useState<SearchHistoryEntry[]>(() =>
    readStorage(storageKey),
  )

  // Keep localStorage in sync whenever state changes
  useEffect(() => {
    writeStorage(storageKey, history)
  }, [storageKey, history])

  const addEntry = useCallback(
    (query: string): void => {
      const trimmed = query.trim()
      if (trimmed === '') return

      setHistory(prev => {
        // Remove existing duplicate (case-sensitive) so it floats to top
        const deduped = prev.filter(e => e.query !== trimmed)
        const next: SearchHistoryEntry[] = [
          { query: trimmed, timestamp: Date.now() },
          ...deduped,
        ]
        // Evict oldest entries when maxItems is exceeded
        return next.slice(0, maxItems)
      })
    },
    [maxItems],
  )

  const removeEntry = useCallback((query: string): void => {
    setHistory(prev => prev.filter(e => e.query !== query))
  }, [])

  const clearHistory = useCallback((): void => {
    setHistory([])
  }, [])

  return { history, addEntry, removeEntry, clearHistory }
}
