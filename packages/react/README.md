# @kevinsearch/react

> React hooks and headless components for `@kevinsearch` — engine-agnostic, zero UI opinions.

[![npm](https://img.shields.io/npm/v/@kevinsearch/react)](https://www.npmjs.com/package/@kevinsearch/react)
[![License: BUSL-1.1](https://img.shields.io/badge/license-BUSL--1.1-blue.svg)](../../LICENSE)

---

## Install

```bash
npm install @kevinsearch/react @kevinsearch/core
# peer deps:
npm install react react-dom
```

---

## `useSearch` — Core Search Hook

### Signature

```typescript
useSearch<T>(
  engine: ISearchEngine<T> | null | undefined,
  query: string,
  options?: UseSearchOptions,
): UseSearchState<T>
```

| Parameter | Type | Description |
|-----------|------|-------------|
| `engine` | `ISearchEngine<T> \| null \| undefined` | Any engine — `KeywordEngine`, `ScanEngine`, `AgentEngine`, or null during init |
| `query` | `string` | Raw search string — hook debounces internally (default 300 ms) |
| `options.debounceMs` | `number` | Debounce delay in ms. Default: `300` |
| `options.pageSize` | `number` | Results per page. Default: `20` |
| `options.onError` | `(err: Error) => void` | Optional error callback |

### Quickstart

```tsx
import { useMemo, useState } from 'react'
import { KeywordEngine } from '@kevinsearch/keyword'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'
import { useSearch, SearchHighlight } from '@kevinsearch/react'

// Build the engine once outside the component (or in a context/provider)
const adapter = new InMemoryAdapter()
const engine = new KeywordEngine(
  { title: { type: 'text', boost: 3 }, summary: { type: 'text' } },
  adapter,
)
await engine.index(myDocuments)

function SearchUI() {
  const [query, setQuery] = useState('')
  const { results, loading, error } = useSearch(engine, query)

  return (
    <div>
      <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search..." />

      {loading && <p>Searching...</p>}
      {error  && <p>Error: {error.message}</p>}

      {results?.hits.map(hit => (
        <div key={(hit.doc as any).id}>
          <SearchHighlight text={hit.highlights?.title?.[0] ?? (hit.doc as any).title} />
          <p>Score: {hit.score.toFixed(3)}</p>
        </div>
      ))}

      {results && <p>Total: {results.total} results in {results.metadata.took}ms</p>}
    </div>
  )
}
```

### State shape

```typescript
interface UseSearchState<T> {
  results: IResult<T> | null
  loading: boolean
  error: Error | null
}
```

---

## ⚠️ Pagination is 0-indexed — Frontend Trap

```
⚠️ WARNING: Page 0 = Page 1 in UI
```

The engine uses **0-based page indexing** (`page: 0` is the first page). `useSearch` always starts at `page: 0` internally. When you build pagination UI buttons (e.g. "Page 1", "Page 2"), you must subtract 1 before passing to the engine:

```tsx
// ❌ WRONG — skips the first 20 results for page 1
const page = currentUiPage           // UI shows "1" → sends page: 1 → returns results 21–40

// ✅ CORRECT
const page = currentUiPage - 1       // UI shows "1" → sends page: 0 → returns results 1–20
```

`useSearch` manages its own `page: 0` state for the initial query. For multi-page navigation, call the engine directly:

```tsx
import type { IQuery } from '@kevinsearch/core'

async function fetchPage(uiPage: number) {
  const query: IQuery = {
    raw: searchTerm,
    pagination: { type: 'offset', page: uiPage - 1, size: 20 },  // ← uiPage - 1
  }
  const result = await engine.search(query)
  return result
}
```

---

## `SearchHighlight` — XSS-Safe Highlight Renderer

The engine returns `hits[].highlights` as strings containing raw `<mark>` tags:
```
"Found <mark>React</mark> Developer in Hanoi"
```

**Never use `dangerouslySetInnerHTML` directly with engine output.** The `SearchHighlight` component sanitizes the string first — entity-escaping all HTML then restoring only `<mark>`/`</mark>`.

```tsx
import { SearchHighlight } from '@kevinsearch/react'

// ✅ SAFE — whitelist sanitizer runs before dangerouslySetInnerHTML
<SearchHighlight text={hit.highlights?.title?.[0] ?? hit.doc.title} />

// ❌ UNSAFE — raw engine output directly into DOM
<span dangerouslySetInnerHTML={{ __html: hit.highlights?.title?.[0] ?? '' }} />
```

### Sanitizer logic

```
Input:  "<img onerror=alert(1)> <mark>React</mark> Dev"
  Step 1 — escape all HTML:
          "&lt;img onerror=alert(1)&gt; &lt;mark&gt;React&lt;/mark&gt; Dev"
  Step 2 — restore only <mark>:
          "&lt;img onerror=alert(1)&gt; <mark>React</mark> Dev"
Output: injection neutralised, highlight preserved ✅
```

You can also use the exported `sanitizeHighlight(raw)` function directly for custom rendering.

```tsx
import { sanitizeHighlight } from '@kevinsearch/react'

const safe = sanitizeHighlight(rawHighlightString)
<div dangerouslySetInnerHTML={{ __html: safe }} />
```

---

## `SearchBox` — Headless Input Component

A controlled input with built-in debounce and clear button — no styling imposed.

```tsx
import { SearchBox } from '@kevinsearch/react'

<SearchBox
  value={query}
  onChange={setQuery}
  placeholder="Search candidates..."
  debounceMs={300}
/>
```

---

## `SearchResults` — Headless Results List

```tsx
import { SearchResults } from '@kevinsearch/react'

<SearchResults
  results={results}
  loading={loading}
  renderHit={(hit) => (
    <div key={(hit.doc as any).id}>
      <SearchHighlight text={hit.highlights?.title?.[0] ?? (hit.doc as any).title} />
    </div>
  )}
  renderEmpty={() => <p>No results found.</p>}
  renderLoading={() => <p>Searching...</p>}
/>
```

---

## `useSearchHistory` — Search History Hook

```tsx
import { useSearchHistory } from '@kevinsearch/react'

const { history, addEntry, clearHistory } = useSearchHistory({ maxEntries: 10 })
```

---

## Named Exports

```typescript
// Hooks
export { useSearch, useSearchStream, useSearchHistory }
export type { UseSearchOptions, UseSearchState }
export type { UseSearchStreamOptions, UseSearchStreamState }
export type { SearchHistoryEntry, UseSearchHistoryOptions, UseSearchHistoryReturn }

// Components
export { SearchBox, SearchResults, SearchHighlight, sanitizeHighlight }
export type { SearchBoxProps, SearchBoxRenderProps, SearchResultsProps, SearchHighlightProps }
```

---

## License

[Business Source License 1.1 (BUSL-1.1)](../../LICENSE)
