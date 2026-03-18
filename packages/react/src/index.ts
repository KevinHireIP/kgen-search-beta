// @kevinsearch/react — public API
// Hooks
export { useSearch } from './hooks/useSearch.js'
export type { UseSearchOptions, UseSearchState } from './hooks/useSearch.js'

export { useSearchStream } from './hooks/useSearchStream.js'
export type { UseSearchStreamOptions, UseSearchStreamState } from './hooks/useSearchStream.js'

export { useSearchHistory } from './hooks/useSearchHistory.js'
export type {
  SearchHistoryEntry,
  UseSearchHistoryOptions,
  UseSearchHistoryReturn,
} from './hooks/useSearchHistory.js'

// Components
export { SearchBox } from './components/SearchBox.js'
export type { SearchBoxProps, SearchBoxRenderProps } from './components/SearchBox.js'

export { SearchResults } from './components/SearchResults.js'
export type { SearchResultsProps } from './components/SearchResults.js'

export { SearchHighlight, sanitizeHighlight } from './components/SearchHighlight.js'
export type { SearchHighlightProps } from './components/SearchHighlight.js'
