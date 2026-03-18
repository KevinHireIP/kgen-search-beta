# @kevinsearch/core

> **Zero runtime dependencies. Contracts only.**

[![npm](https://img.shields.io/npm/v/@kevinsearch/core)](https://www.npmjs.com/package/@kevinsearch/core)
[![License: BUSL-1.1](https://img.shields.io/badge/license-BUSL--1.1-blue.svg)](../../LICENSE)

This package contains **only TypeScript interfaces and types**. It has no runtime code, no algorithms, no `node_modules` dependencies. Installing it adds near-zero bytes to your bundle.

Every other `@kevinsearch` package depends on `core` for its type contracts — and only on `core`. Stream packages (`keyword`, `scan`, `agent`) never import each other (P3 — Modular Isolation).

---

## Install

```bash
npm install @kevinsearch/core
```

---

## The Holy Trinity

These three interfaces are the complete contract. Any storage adapter, any engine, any React hook — all communicate exclusively through these shapes.

### 1. `ISearchEngine<T>` — The Engine Contract

```typescript
interface ISearchEngine<T> {
  index(docs: T[]): Promise<void>
  search(req: SearchRequest): Promise<IResult<T>>
  clear(): Promise<void>
}
```

`KeywordEngine`, `ScanEngine`, and `AgentEngine` all implement this interface. So does any custom engine you write. `@kevinsearch/react`'s `useSearch` hook accepts `ISearchEngine<T>` — it has no import from `keyword`, `scan`, or `agent`.

### 2. `IResult<T>` — The Result Contract

```typescript
interface IResult<T> {
  hits: Hit<T>[]          // ordered by relevance score
  total: number           // total matching docs (may be capped — check metadata.matchesCapped)
  facets?: FacetMap       // { location: [{ value: 'Hanoi', count: 12 }, ...] }
  pagination: Pagination  // echoes back the pagination strategy used
  metadata: ResultMetadata
}

interface Hit<T> {
  doc: T
  score: number           // always >= 0
  highlights?: Record<string, string[]>  // field → ['text with <mark>match</mark>']
}

type ResultMetadata = {
  stream: 1 | 2 | 3       // which stream produced this result
  took: number            // wall-clock ms
  matchesCapped?: boolean // true when ScanEngine hit maxMatches limit
  [key: string]: unknown  // open escape hatch for stream-specific metadata
}
```

### 3. `IQuery` / `SearchRequest` — The Query Contract

```typescript
// Full structured query (all fields explicit)
interface IQuery {
  raw: string             // exactly what the user typed
  filters?: FilterClause[] // field-level conditions (AND/OR/NOT AST)
  pagination: Pagination  // required on IQuery
  options?: SearchOptions // fuzzy, highlight, boost, etc.
}

// Developer-friendly input accepted by engine.search()
// A plain string is normalized to { raw: theString } by the engine
type SearchRequest =
  | string
  | (Omit<IQuery, 'pagination'> & { pagination?: Pagination })
```

**Any adapter is just a plugin.** `InMemoryAdapter`, `SQLiteAdapter`, and `PostgresAdapter` all implement `IDataSource<T>`. Pass any of them into a `KeywordEngine` or `ScanEngine` constructor — the engine doesn't care which one.

```typescript
// Same engine code, three different adapters:
const engine = new KeywordEngine(schema, new InMemoryAdapter())   // dev / < 50K docs
const engine = new KeywordEngine(schema, new SQLiteAdapter(path)) // prod / < 300K docs
const engine = new KeywordEngine(schema, new PostgresAdapter(url)) // prod / 1M–100M docs
```

---

## `FilterClause` — The Filter AST

```typescript
type FilterClause = FilterLeaf | FilterGroup

interface FilterLeaf {
  type: 'leaf'
  field: string
  operator: FilterOperator  // 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' |
                            // 'in' | 'nin' | 'exists' | 'notExists' |
                            // 'contains' | 'startsWith' | 'endsWith' |
                            // 'regex' | 'jsonpath'
  value?: unknown
}

interface FilterGroup {
  type: 'and' | 'or' | 'not'
  children: FilterClause[]
}
```

Used identically by Stream 1 (Keyword) and Stream 2 (Scan). Stream 1 supports `eq`/`in`/`nin`/`contains`/`startsWith`/`endsWith`. Stream 2 supports all 15 operators.

---

## `ISchemaMap` — The Field Type Map

```typescript
type ISchemaMap = Record<string, FieldSchema>

interface FieldSchema {
  type: 'text' | 'keyword' | 'number' | 'date' | 'boolean' | 'json' | 'vector'
  searchable?: boolean   // default true for 'text', false for others
  filterable?: boolean   // can this field appear in FilterClause?
  boost?: number         // BM25 weight multiplier (Stream 1 only)
}
```

---

## `Pagination` — Discriminated Union

```typescript
type OffsetPagination = { type: 'offset'; page: number; size: number }
type CursorPagination = { type: 'cursor'; cursor: string; size: number }
type Pagination = OffsetPagination | CursorPagination
```

Adapters switch on `type` — never duck-type. Offset is used by InMemory/SQLite. Cursor is used by Postgres/large datasets.

---

## `ILLMProvider` + `IEmbeddingProvider` — AI Contracts

Defined here in `core` so Stream 1/2 packages have zero dependency on AI infrastructure.

```typescript
interface ILLMProvider {
  complete(messages: LLMMessage[], options?: LLMOptions): Promise<string>
  stream(messages: LLMMessage[], options?: LLMOptions): AsyncIterable<string>
  functionCall(messages: LLMMessage[], tools: Tool[], opts?: LLMOptions): Promise<FunctionCallResult>
  readonly modelName: string
  readonly provider: 'claude' | 'gemini' | 'openai' | 'ollama' | 'custom'
}

interface IEmbeddingProvider {
  embed(text: string): Promise<number[]>
  embedBatch(texts: string[]): Promise<number[][]>
  readonly dimensions: number
  readonly provider: string
}
```

Implement either interface to plug in any LLM or embedding service.

---

## Named Exports

```typescript
// Query + Result
export type { IQuery, SearchRequest, IResult, Hit, FacetMap, FacetBucket, ResultMetadata }

// Filter AST
export type { FilterClause, FilterLeaf, FilterGroup, FilterOperator }

// Engine + Adapter contracts
export type { ISearchEngine, IDataSource, SearchQuery, RawResult }

// Schema
export type { ISchemaMap, FieldSchema, FieldType }

// Pagination
export type { Pagination, OffsetPagination, CursorPagination }

// Search options
export type { SearchOptions }

// AI provider contracts
export type { ILLMProvider, IEmbeddingProvider, LLMMessage, LLMOptions, LLMRole, Tool, FunctionCallResult }

// Pipeline
export type { IPipelineStep }

// Error
export { SearchError }
```

---

## License

[Business Source License 1.1 (BUSL-1.1)](../../LICENSE)
