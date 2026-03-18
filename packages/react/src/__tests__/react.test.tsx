/**
 * Unit tests for @kevinsearch/react
 *
 * Coverage targets (CTX-11): >70% lines
 *
 * Test plan:
 * - sanitizeHighlight (pure function — exhaustive)
 * - SearchHighlight component (rendering, XSS guard)
 * - SearchBox component (render-prop, debounce, submit, clear)
 * - SearchResults component (loading/error/empty/data states)
 * - useSearch hook (debounce, success, error, empty-query reset)
 * - useSearchHistory hook (add/remove/clear, dedup, overflow, localStorage)
 */

import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
// React is imported as namespace to satisfy strict NodeNext + no esModuleInterop
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Hit, IQuery, IResult, ISearchEngine } from '@kevinsearch/core'

import { SearchBox } from '../components/SearchBox.js'
import { SearchHighlight, sanitizeHighlight } from '../components/SearchHighlight.js'
import { SearchResults } from '../components/SearchResults.js'
import { useSearch } from '../hooks/useSearch.js'
import { useSearchHistory } from '../hooks/useSearchHistory.js'

// ─────────────────────────────────────────────────────────────
// localStorage stub (jsdom 28 file-backed localStorage is not always callable)
// ─────────────────────────────────────────────────────────────
function createLocalStorageMock(): Storage {
  let store = new Map<string, string>()
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v) },
    removeItem: (k: string) => { store.delete(k) },
    clear: () => { store = new Map() },
    get length() { return store.size },
    key: (i: number) => [...store.keys()][i] ?? null,
  } as Storage
}

// ─────────────────────────────────────────────────────────────
// Test utilities
// ─────────────────────────────────────────────────────────────

function makeHit<T extends object>(doc: T): Hit<T> {
  return { doc, score: 1 }
}

function makeResult<T extends object>(hits: Hit<T>[]): IResult<T> {
  return {
    hits,
    total: hits.length,
    pagination: { type: 'offset', page: 0, size: 20 },
    metadata: { stream: 1, took: 0 },
  }
}

function makeMockEngine<T extends object>(
  overrides: Partial<ISearchEngine<T>> = {},
): ISearchEngine<T> {
  return {
    index: vi.fn().mockResolvedValue(undefined),
    search: vi.fn().mockResolvedValue(makeResult([])),
    clear: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } as unknown as ISearchEngine<T>
}

beforeEach(() => {
  vi.stubGlobal('localStorage', createLocalStorageMock())
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// ─────────────────────────────────────────────────────────────
// sanitizeHighlight
// ─────────────────────────────────────────────────────────────

describe('sanitizeHighlight', () => {
  it('passes through plain text unchanged', () => {
    expect(sanitizeHighlight('hello world')).toBe('hello world')
  })

  it('preserves <mark> tags', () => {
    expect(sanitizeHighlight('foo <mark>bar</mark> baz')).toBe('foo <mark>bar</mark> baz')
  })

  it('preserves <mark> case-insensitively', () => {
    const result = sanitizeHighlight('foo <MARK>bar</MARK> baz')
    expect(result).toBe('foo <mark>bar</mark> baz')
  })

  it('entity-escapes <script> tags', () => {
    const result = sanitizeHighlight('<script>alert("xss")</script>')
    expect(result).not.toContain('<script>')
    expect(result).toContain('&lt;script&gt;')
  })

  it('entity-escapes <img onerror> payloads', () => {
    const result = sanitizeHighlight('<img src=x onerror=alert(1)>')
    expect(result).not.toContain('<img')
    expect(result).toContain('&lt;img')
  })

  it('entity-escapes & ampersands', () => {
    expect(sanitizeHighlight('A & B')).toBe('A &amp; B')
  })

  it('entity-escapes double quotes', () => {
    expect(sanitizeHighlight('"hello"')).toBe('&quot;hello&quot;')
  })

  it('entity-escapes single quotes', () => {
    expect(sanitizeHighlight("it's")).toBe('it&#x27;s')
  })

  it('handles multiple <mark> tags', () => {
    const result = sanitizeHighlight('<mark>a</mark> and <mark>b</mark>')
    expect(result).toBe('<mark>a</mark> and <mark>b</mark>')
  })

  it('does not allow <mark> attributes to pass through as raw HTML', () => {
    // The sanitizer entity-escapes the full string and only restores bare <mark>/<\/mark>.
    // `<mark class="evil" onclick>` does NOT match the bare `<mark>` pattern so
    // the opening tag stays ENTITY-ENCODED (safe, renders as text, not as HTML).
    const result = sanitizeHighlight('<mark class="evil" onclick="xss()">text</mark>')
    // Raw HTML with attributes must NOT appear
    expect(result).not.toContain('<mark class=')
    expect(result).not.toContain('<mark ')
    // The value stays as entity-encoded text — onclick= is present only in its safe form
    expect(result).toContain('&lt;mark class=')
    expect(result).toContain('onclick=&quot;')
  })

  it('handles empty string', () => {
    expect(sanitizeHighlight('')).toBe('')
  })
})

// ─────────────────────────────────────────────────────────────
// SearchHighlight
// ─────────────────────────────────────────────────────────────

describe('SearchHighlight', () => {
  it('renders plain text in a span', () => {
    render(<SearchHighlight text="hello world" />)
    expect(screen.getByText('hello world')).toBeTruthy()
  })

  it('renders <mark> tags inside the span', () => {
    const { container } = render(<SearchHighlight text="foo <mark>bar</mark> baz" />)
    const mark = container.querySelector('mark')
    expect(mark).toBeTruthy()
    expect(mark?.textContent).toBe('bar')
  })

  it('does NOT render script tags — XSS guard', () => {
    const { container } = render(
      <SearchHighlight text={'<script>window.__xss=1</script>'} />,
    )
    expect(container.querySelector('script')).toBeNull()
  })

  it('renders with custom `as` element', () => {
    const { container } = render(<SearchHighlight as="p" text="hello" />)
    expect(container.querySelector('p')).toBeTruthy()
  })

  it('forwards className and style', () => {
    const { container } = render(
      <SearchHighlight text="hi" className="my-class" style={{ fontWeight: 'bold' }} />,
    )
    const el = container.firstChild as HTMLElement
    expect(el.className).toBe('my-class')
    expect(el.style.fontWeight).toBe('bold')
  })
})

// ─────────────────────────────────────────────────────────────
// SearchBox
// ─────────────────────────────────────────────────────────────

describe('SearchBox', () => {
  it('renders children with initial empty value', () => {
    render(
      <SearchBox onQueryChange={vi.fn()}>
        {({ value, inputProps, onChange, onSubmit, onClear }) => (
          <form onSubmit={onSubmit}>
            <input data-testid="input" value={value} onChange={onChange} {...inputProps} />
            <button type="button" onClick={onClear} data-testid="clear">clear</button>
          </form>
        )}
      </SearchBox>,
    )
    const input = screen.getByTestId('input') as HTMLInputElement
    expect(input.value).toBe('')
  })

  it('calls onQueryChange after debounce', () => {
    vi.useFakeTimers()
    const onChange = vi.fn()

    render(
      <SearchBox onQueryChange={onChange} debounceMs={300}>
        {({ value, onChange: handleChange, inputProps, onSubmit }) => (
          <form onSubmit={onSubmit}>
            <input data-testid="input" value={value} onChange={handleChange} {...inputProps} />
          </form>
        )}
      </SearchBox>,
    )

    const input = screen.getByTestId('input')
    fireEvent.change(input, { target: { value: 'hello' } })
    expect(onChange).not.toHaveBeenCalled()

    act(() => { vi.advanceTimersByTime(300) })
    expect(onChange).toHaveBeenCalledWith('hello')
  })

  it('calls onSubmit immediately on form submit', () => {
    vi.useFakeTimers()
    const onQueryChange = vi.fn()
    const onSubmit = vi.fn()

    render(
      <SearchBox onQueryChange={onQueryChange} onSubmit={onSubmit} debounceMs={500}>
        {({ value, onChange, onSubmit: handleSubmit, inputProps }) => (
          <form onSubmit={handleSubmit} data-testid="form">
            <input data-testid="input" value={value} onChange={onChange} {...inputProps} />
          </form>
        )}
      </SearchBox>,
    )

    const input = screen.getByTestId('input')
    fireEvent.change(input, { target: { value: 'react' } })
    fireEvent.submit(screen.getByTestId('form'))

    expect(onQueryChange).toHaveBeenCalledWith('react')
    expect(onSubmit).toHaveBeenCalledWith('react')
  })

  it('clears input when onClear is called', () => {
    vi.useFakeTimers()
    const onQueryChange = vi.fn()

    render(
      <SearchBox onQueryChange={onQueryChange} debounceMs={100}>
        {({ value, onChange, onClear, inputProps, onSubmit }) => (
          <form onSubmit={onSubmit}>
            <input data-testid="input" value={value} onChange={onChange} {...inputProps} />
            <button type="button" data-testid="clear" onClick={onClear}>✕</button>
          </form>
        )}
      </SearchBox>,
    )

    const input = screen.getByTestId('input') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'typescript' } })
    fireEvent.click(screen.getByTestId('clear'))

    expect(input.value).toBe('')
    expect(onQueryChange).toHaveBeenLastCalledWith('')
  })

  it('syncs when controlled value changes', () => {
    const { rerender } = render(
      <SearchBox value="first" onQueryChange={vi.fn()}>
        {({ value, onChange, inputProps, onSubmit }) => (
          <form onSubmit={onSubmit}>
            <input data-testid="input" value={value} onChange={onChange} {...inputProps} />
          </form>
        )}
      </SearchBox>,
    )
    const input = screen.getByTestId('input') as HTMLInputElement
    expect(input.value).toBe('first')

    rerender(
      <SearchBox value="second" onQueryChange={vi.fn()}>
        {({ value, onChange, inputProps, onSubmit }) => (
          <form onSubmit={onSubmit}>
            <input data-testid="input" value={value} onChange={onChange} {...inputProps} />
          </form>
        )}
      </SearchBox>,
    )
    expect(input.value).toBe('second')
  })
})

// ─────────────────────────────────────────────────────────────
// SearchResults
// ─────────────────────────────────────────────────────────────

describe('SearchResults', () => {
  it('renders nothing when results is null (no search yet)', () => {
    const { container } = render(
      <SearchResults
        results={null}
        renderItem={(_hit, index) => <div key={index} />}
      />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('renders loading state', () => {
    render(
      <SearchResults
        results={null}
        loading={true}
        renderItem={() => null}
        renderLoading={() => <span data-testid="loading">Loading…</span>}
      />,
    )
    expect(screen.getByTestId('loading')).toBeTruthy()
  })

  it('renders error state', () => {
    render(
      <SearchResults
        results={null}
        error={new Error('engine failure')}
        renderItem={() => null}
        renderError={(e) => <span data-testid="error">{e.message}</span>}
      />,
    )
    expect(screen.getByTestId('error').textContent).toBe('engine failure')
  })

  it('renders empty state for zero results', () => {
    render(
      <SearchResults
        results={makeResult([])}
        renderItem={() => null}
        renderEmpty={() => <span data-testid="empty">No results</span>}
      />,
    )
    expect(screen.getByTestId('empty')).toBeTruthy()
  })

  it('renders hits via renderItem', () => {
    type Doc = { id: string; title: string }
    const hits = [makeHit<Doc>({ id: '1', title: 'TypeScript' }), makeHit<Doc>({ id: '2', title: 'React' })]
    const result = makeResult(hits)

    render(
      <SearchResults
        results={result}
        renderItem={(hit, index) => (
          <div key={index} data-testid={`hit-${hit.doc.id}`}>{hit.doc.title}</div>
        )}
      />,
    )
    expect(screen.getByTestId('hit-1').textContent).toBe('TypeScript')
    expect(screen.getByTestId('hit-2').textContent).toBe('React')
  })

  it('prefers `hits` prop over results.hits for streaming', () => {
    type Doc = { id: string; name: string }
    const streamHits = [makeHit<Doc>({ id: 's1', name: 'stream-hit' })]

    render(
      <SearchResults
        results={makeResult([makeHit<Doc>({ id: 'r1', name: 'result-hit' })])}
        hits={streamHits}
        renderItem={(hit, index) => (
          <div key={index} data-testid={`hit-${hit.doc.id}`}>{hit.doc.name}</div>
        )}
      />,
    )
    expect(screen.queryByTestId('hit-r1')).toBeNull()
    expect(screen.getByTestId('hit-s1').textContent).toBe('stream-hit')
  })

  it('loading takes priority over error', () => {
    render(
      <SearchResults
        results={null}
        loading={true}
        error={new Error('ignored')}
        renderItem={() => null}
        renderLoading={() => <span data-testid="loading" />}
        renderError={() => <span data-testid="error" />}
      />,
    )
    expect(screen.getByTestId('loading')).toBeTruthy()
    expect(screen.queryByTestId('error')).toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────
// useSearch
// ─────────────────────────────────────────────────────────────

describe('useSearch', () => {
  // Use fake timers per test to avoid cross-test interference.
  // vi.runAllTimersAsync() is used to advance the debounce timer AND
  // flush the resulting async engine.search() promise in one step.

  it('starts in idle state', () => {
    const engine = makeMockEngine<{ name: string }>()
    const { result } = renderHook(() => useSearch(engine, '', { debounceMs: 0 }))
    expect(result.current.loading).toBe(false)
    expect(result.current.results).toBeNull()
    expect(result.current.error).toBeNull()
  })

  it('does not search on empty query', async () => {
    vi.useFakeTimers()
    const engine = makeMockEngine<{ name: string }>()
    renderHook(() => useSearch(engine, '', { debounceMs: 0 }))
    await act(async () => { await vi.runAllTimersAsync() })
    expect(engine.search).not.toHaveBeenCalled()
  })

  it('searches after debounce delay', async () => {
    vi.useFakeTimers()
    type Doc = { name: string }
    const hits = [makeHit<Doc>({ name: 'alpha' })]
    const engine = makeMockEngine<Doc>({ search: vi.fn().mockResolvedValue(makeResult(hits)) })

    const { result } = renderHook(() =>
      useSearch(engine, 'alpha', { debounceMs: 200 }),
    )

    expect(result.current.loading).toBe(false)

    // Advance past debounce AND flush the async search promise
    await act(async () => {
      vi.advanceTimersByTime(200)
      await vi.runAllTimersAsync()
    })

    expect(engine.search).toHaveBeenCalledOnce()
    // noUncheckedIndexedAccess: access via index returns T|undefined; cast is safe here
    expect(result.current.results?.hits[0]?.doc.name).toBe('alpha')
  })

  it('passes correct IQuery to engine', async () => {
    vi.useFakeTimers()
    type Doc = { name: string }
    const engine = makeMockEngine<Doc>()

    renderHook(() => useSearch(engine, 'hello', { debounceMs: 0, pageSize: 10 }))
    await act(async () => { await vi.runAllTimersAsync() })

    expect(engine.search).toHaveBeenCalled()
    const query = (engine.search as ReturnType<typeof vi.fn>).mock.calls[0]![0] as IQuery
    expect(query.raw).toBe('hello')
    expect((query.pagination as { type: string; page: number; size: number }).size).toBe(10)
  })

  it('stores engine errors in state', async () => {
    vi.useFakeTimers()
    const error = new Error('index not ready')
    const engine = makeMockEngine<{ name: string }>({
      search: vi.fn().mockRejectedValue(error),
    })

    const { result } = renderHook(() => useSearch(engine, 'x', { debounceMs: 0 }))
    await act(async () => { await vi.runAllTimersAsync() })

    expect(result.current.error?.message).toBe('index not ready')
    expect(result.current.loading).toBe(false)
  })

  it('calls onError callback on failure', async () => {
    vi.useFakeTimers()
    const onError = vi.fn()
    const engine = makeMockEngine<{ name: string }>({
      search: vi.fn().mockRejectedValue(new Error('fail')),
    })

    renderHook(() => useSearch(engine, 'x', { debounceMs: 0, onError }))
    await act(async () => { await vi.runAllTimersAsync() })

    expect(onError).toHaveBeenCalled()
    expect((onError.mock.calls[0]![0] as Error).message).toBe('fail')
  })

  it('resets state when query becomes empty', async () => {
    vi.useFakeTimers()
    type Doc = { name: string }
    const engine = makeMockEngine<Doc>({
      search: vi.fn().mockResolvedValue(makeResult([makeHit({ name: 'x' })])),
    })

    const { result, rerender } = renderHook(
      ({ q }) => useSearch(engine, q, { debounceMs: 0 }),
      { initialProps: { q: 'hello' } },
    )

    await act(async () => { await vi.runAllTimersAsync() })
    expect(result.current.results).not.toBeNull()

    rerender({ q: '' })
    await act(async () => { await vi.runAllTimersAsync() })
    expect(result.current.results).toBeNull()
  })

  it('handles null engine gracefully', async () => {
    vi.useFakeTimers()
    const { result } = renderHook(() =>
      useSearch<{ name: string }>(null, 'query', { debounceMs: 0 }),
    )
    await act(async () => { await vi.runAllTimersAsync() })
    expect(result.current.results).toBeNull()
    expect(result.current.loading).toBe(false)
  })
})

// ─────────────────────────────────────────────────────────────
// useSearchHistory
// ─────────────────────────────────────────────────────────────

describe('useSearchHistory', () => {
  it('starts with empty history', () => {
    const { result } = renderHook(() => useSearchHistory())
    expect(result.current.history).toEqual([])
  })

  it('adds an entry', () => {
    const { result } = renderHook(() => useSearchHistory())
    act(() => { result.current.addEntry('typescript') })
    expect(result.current.history[0]?.query).toBe('typescript')
  })

  it('deduplicates: re-adds existing entry at top', () => {
    const { result } = renderHook(() => useSearchHistory())
    act(() => {
      result.current.addEntry('first')
      result.current.addEntry('second')
      result.current.addEntry('first') // should move to top
    })
    expect(result.current.history[0]?.query).toBe('first')
    expect(result.current.history).toHaveLength(2)
  })

  it('removes an entry', () => {
    const { result } = renderHook(() => useSearchHistory())
    act(() => {
      result.current.addEntry('alpha')
      result.current.addEntry('beta')
    })
    act(() => { result.current.removeEntry('alpha') })
    expect(result.current.history.find((e) => e.query === 'alpha')).toBeUndefined()
    expect(result.current.history.find((e) => e.query === 'beta')).toBeDefined()
  })

  it('clears all history', () => {
    const { result } = renderHook(() => useSearchHistory())
    act(() => {
      result.current.addEntry('a')
      result.current.addEntry('b')
    })
    act(() => { result.current.clearHistory() })
    expect(result.current.history).toEqual([])
  })

  it('evicts oldest entries when maxItems is exceeded', () => {
    const { result } = renderHook(() => useSearchHistory({ maxItems: 3 }))
    act(() => {
      result.current.addEntry('a')
      result.current.addEntry('b')
      result.current.addEntry('c')
      result.current.addEntry('d') // 'a' should be evicted
    })
    expect(result.current.history).toHaveLength(3)
    expect(result.current.history.find((e) => e.query === 'a')).toBeUndefined()
    expect(result.current.history[0]?.query).toBe('d')
  })

  it('persists to localStorage', () => {
    const { result } = renderHook(() => useSearchHistory({ storageKey: 'test:history' }))
    act(() => { result.current.addEntry('persist-me') })

    const stored = localStorage.getItem('test:history')
    expect(stored).not.toBeNull()
    const parsed = JSON.parse(stored as string) as { query: string }[]
    expect(parsed[0]?.query).toBe('persist-me')
  })

  it('loads from localStorage on mount', () => {
    const existing = [{ query: 'preloaded', timestamp: Date.now() }]
    localStorage.setItem('test:history', JSON.stringify(existing))

    const { result } = renderHook(() => useSearchHistory({ storageKey: 'test:history' }))
    expect(result.current.history[0]?.query).toBe('preloaded')
  })

  it('handles corrupt localStorage gracefully', () => {
    localStorage.setItem('test:history', 'NOT_JSON{{{')
    const { result } = renderHook(() => useSearchHistory({ storageKey: 'test:history' }))
    expect(result.current.history).toEqual([])
  })

  it('discards entries with wrong shape', () => {
    const corrupt = [{ wrong: 'shape' }, { query: 'valid', timestamp: 123 }]
    localStorage.setItem('test:history', JSON.stringify(corrupt))
    const { result } = renderHook(() => useSearchHistory({ storageKey: 'test:history' }))
    expect(result.current.history).toHaveLength(1)
    expect(result.current.history[0]?.query).toBe('valid')
  })
})
