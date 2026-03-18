'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Hit, IQuery, ISearchEngine } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface UseSearchStreamOptions {
  /** Page size for the initial query. Default: 20. */
  pageSize?: number
  /** Called when the stream throws. */
  onError?: (err: Error) => void
}

export interface UseSearchStreamState<T> {
  /** Hits accumulated so far from the stream. */
  hits: Hit<T>[]
  /** True while the stream is open and yielding chunks. */
  streaming: boolean
  /** Set when the stream ends with an error. */
  error: Error | null
}

// ─────────────────────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────────────────────

/**
 * `useSearchStream` — Consumes an `AsyncIterable<Hit<T>>` from an engine that
 * supports streaming results (e.g. `AgentEngine` when configured with a
 * streaming LLM provider).
 *
 * The hook progressively appends hits to `state.hits` as they arrive, enabling
 * real-time streaming UIs without waiting for the full result set.
 *
 * Engine contract: the engine's `search()` method MUST return an `IResult<T>`
 * whose `metadata` contains a `stream: AsyncIterable<Hit<T>>` key when streaming
 * is supported, or fall back to emitting the complete `hits` array at once.
 *
 * P3 compliance: accepts only `ISearchEngine<T>` — no direct AgentEngine import.
 *
 * @example
 * ```tsx
 * const { hits, streaming, error } = useSearchStream(agentEngine, query)
 * ```
 */
export function useSearchStream<T extends object>(
  engine: ISearchEngine<T> | null | undefined,
  query: string,
  options: UseSearchStreamOptions = {},
): UseSearchStreamState<T> {
  const { pageSize = 20, onError } = options

  const [hits, setHits] = useState<Hit<T>[]>([])
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const engineRef = useRef(engine)
  const onErrorRef = useRef(onError)
  useEffect(() => { engineRef.current = engine }, [engine])
  useEffect(() => { onErrorRef.current = onError }, [onError])

  const startStream = useCallback(
    async (rawQuery: string, signal: AbortSignal): Promise<void> => {
      const currentEngine = engineRef.current
      if (!currentEngine || rawQuery.trim() === '') {
        setHits([])
        setStreaming(false)
        return
      }

      setHits([])
      setError(null)
      setStreaming(true)

      const q: IQuery = {
        raw: rawQuery,
        pagination: { type: 'offset', page: 0, size: pageSize },
        options: { stream: true },
      }

      try {
        const result = await currentEngine.search(q)
        if (signal.aborted) return

        // Detect streaming: engine may expose AsyncIterable<Hit<T>> in metadata
        const streamIterable = result.metadata['hitStream'] as
          | AsyncIterable<Hit<T>>
          | undefined

        if (streamIterable != null) {
          for await (const hit of streamIterable) {
            if (signal.aborted) break
            setHits(prev => [...prev, hit])
          }
        } else {
          // Non-streaming fallback: emit all hits at once
          if (!signal.aborted) {
            setHits(result.hits)
          }
        }
      } catch (err: unknown) {
        if (signal.aborted) return
        const error = err instanceof Error ? err : new Error(String(err))
        setError(error)
        onErrorRef.current?.(error)
      } finally {
        if (!signal.aborted) {
          setStreaming(false)
        }
      }
    },
    [pageSize],
  )

  useEffect(() => {
    if (query.trim() === '') {
      setHits([])
      setStreaming(false)
      setError(null)
      return
    }

    const controller = new AbortController()
    void startStream(query, controller.signal)

    return () => {
      controller.abort()
    }
  }, [query, startStream])

  return { hits, streaming, error }
}
