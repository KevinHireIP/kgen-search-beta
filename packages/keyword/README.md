# @kevinsearch/keyword

> BM25 keyword search engine — offline, zero dependencies beyond `@kevinsearch/core`.

[![npm](https://img.shields.io/npm/v/@kevinsearch/keyword)](https://www.npmjs.com/package/@kevinsearch/keyword)
[![License: BUSL-1.1](https://img.shields.io/badge/license-BUSL--1.1-blue.svg)](../../LICENSE)

---

## Install

```bash
npm install @kevinsearch/core @kevinsearch/keyword @kevinsearch/adapter-memory
```

---

## Pipeline Architecture

```
User query / document text
        │
        ▼
  ┌─────────────┐
  │  Tokenizer  │  Split text → token stream (Unicode-aware)
  └──────┬──────┘
         ▼
  ┌─────────────┐
  │  Normalizer │  Lowercase, accent strip, whitespace collapse
  └──────┬──────┘
         ▼
  ┌────────────────┐
  │ StopWordFilter │  Remove noise words ("the", "and", "is" …)
  └──────┬─────────┘
         ▼
  ┌─────────┐
  │ Stemmer │  Reduce "searching" → "search", "developers" → "develop"
  └────┬────┘
       │
       ├── Index path ──────────────────────────────────┐
       │                                                 ▼
       │                                      ┌──────────────────┐
       │                                      │  InvertedIndex   │
       │                                      │  + NGramIndex    │
       │                                      │  + BM25Stats     │
       │                                      └────────┬─────────┘
       │                                               │
       └── Query path ──────────────────────────────►  │
                                                       ▼
                                             ┌──────────────────┐
                                             │   BM25Scorer     │
                                             └────────┬─────────┘
                                                      ▼
                                             ┌──────────────────┐
                                             │     Ranker       │
                                             │ FieldBooster     │
                                             │ RecencyBooster   │
                                             └────────┬─────────┘
                                                      ▼
                                             ┌──────────────────┐
                                             │  Highlighter     │
                                             │  FacetAggregator │
                                             │  Paginator       │
                                             └────────┬─────────┘
                                                      ▼
                                                IResult<T>
```

---

## Quickstart

```typescript
import { KeywordEngine } from '@kevinsearch/keyword'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'

// 1. Define your schema — only 'text' fields are searched by default
const adapter = new InMemoryAdapter()
const engine = new KeywordEngine(
  {
    title:   { type: 'text', boost: 3, searchable: true },
    summary: { type: 'text', searchable: true },
    status:  { type: 'keyword', filterable: true },  // not full-text searched
  },
  adapter,
)

// 2. Index your documents
await engine.index([
  { id: '1', title: 'React Developer', summary: '3+ years React', status: 'active' },
  { id: '2', title: 'Node.js Engineer', summary: 'Backend with Node.js', status: 'active' },
])

// 3. Search — plain string shorthand
const result = await engine.search('react developer')
console.log(result.hits[0].doc.title)   // → 'React Developer'
console.log(result.metadata.took)       // → ms

// 4. OR structured query with pagination + highlights
const result2 = await engine.search({
  raw: 'node engineer',
  pagination: { type: 'offset', page: 0, size: 10 },
  options: { highlight: true },
})
console.log(result2.hits[0].highlights?.title)  // → ['Node.js <mark>Engineer</mark>']
```

---

## BM25 Scoring

### Theory

BM25 (Best Match 25) is a probabilistic ranking function from Robertson et al. (1994). It improves over TF-IDF in two critical areas:

1. **Term frequency saturation** — ten occurrences of a word is not ten times better than one. The score plateaus to prevent keyword stuffing from dominating.
2. **Document length normalization** — a document that mentions "React" twice in a 10-word title scores higher than one that mentions it twice in a 1000-word essay.

### Formula

```
score(t, d) = IDF(t) × (tf × (k1 + 1)) / (tf + k1 × (1 − b + b × (|d| / avgdl)))

IDF(t) = ln(1 + (N − df + 0.5) / (df + 0.5))
```

| Symbol | Meaning | Value |
|--------|---------|-------|
| `tf` | Term frequency in document `d` | From index |
| `\|d\|` | Document length (token count) | From index |
| `avgdl` | Average document length across corpus | Computed at index time |
| `N` | Total document count | From index |
| `df` | Documents containing term `t` | From InvertedIndex |
| `k1` | TF saturation cap (Robertson et al. standard) | **1.2** |
| `b` | Length normalization factor (Robertson et al. standard) | **0.75** |

### Plain English

*"A term that appears 3 times in a short title (5 tokens) scores higher than the same term appearing 3 times in a long document body (200 tokens) — because the title is more about that term. But doubling occurrences from 3 to 6 only increases the score by ~30%, not 100% — the `k1=1.2` cap prevents gaming."*

### Example — CV scoring for "React"

```
Corpus: 2 CVs,  avgdl = 8 tokens

CV-A: title = "React Developer"  (5 tokens)
  tf = 1, |d| = 5
  denominator = 1 + 1.2 × (1 - 0.75 + 0.75 × (5/8)) = 1.863
  score ≈ IDF × (1 × 2.2) / 1.863 = IDF × 1.18

CV-B: summary = "React skills listed across many projects"  (100 tokens)
  tf = 1, |d| = 100
  denominator = 1 + 1.2 × (0.25 + 0.75 × (100/8)) = 12.55
  score ≈ IDF × 2.2 / 12.55 = IDF × 0.175
```

CV-A wins (×1.18 vs ×0.175) because "React" is prominent in a short, focused title.

---

## Schema & Field Boosts

```typescript
const engine = new KeywordEngine(
  {
    title:       { type: 'text',    boost: 3 },    // 3× weight vs body
    skills:      { type: 'text',    boost: 2 },
    body:        { type: 'text',    boost: 1 },
    status:      { type: 'keyword', filterable: true }, // not searched, but filterable
    salary:      { type: 'number',  filterable: true }, // range filters in queries
    joinedDate:  { type: 'date',    filterable: true }, // used by RecencyBooster
  },
  adapter,
)
```

Boost multipliers apply **after** BM25 scoring. `boost: 3` means a title match is 3× more valuable than a body match for the same raw BM25 score.

---

## Filters

Narrow results with `filters` — an AST-based `FilterClause[]`:

```typescript
const result = await engine.search({
  raw: 'react developer',
  pagination: { type: 'offset', page: 0, size: 20 },
  filters: [
    { type: 'leaf', field: 'status',   operator: 'eq',  value: 'active' },
    { type: 'leaf', field: 'salary',   operator: 'gte', value: 60000 },
    { type: 'leaf', field: 'location', operator: 'in',  value: ['Hanoi', 'HCMC'] },
  ],
})
```

Supported `FilterOperator` values for Stream 1: `eq`, `neq`, `in`, `nin`, `contains`, `startsWith`, `endsWith`.

---

## Per-Query Options

```typescript
await engine.search({
  raw: 'react',
  pagination: { type: 'offset', page: 0, size: 10 },
  options: {
    fuzzy:     true,   // NGram fallback for typos — "Raect" still matches "React"
    highlight: true,   // Wrap matches in <mark> tags, returned in hits[].highlights
    boost: { title: 5, body: 1 },  // Override schema-level boost for this query only
  },
})
```

---

## Advanced: RecencyBooster — HR Preset

The default `RecencyBooster` uses `lambda = 0.05`, which decays aggressively (90 days → 1% of original score). For HR/talent use cases, candidates from the last year are still relevant.

**HR preset**: λ = `ln(1.25) / 180 ≈ 0.00124` — an 180-day-old document retains exactly **80%** of its BM25 score.

```
Decay: boostedScore = baseScore × e^(−λ × daysOld)

| Days old | λ = 0.05 (default) | λ = 0.00124 (HR preset) |
|----------|--------------------|------------------------|
| 0        | 1.000              | 1.000                  |
| 30       | 0.223              | 0.964                  |
| 90       | 0.011              | 0.894                  |
| 180      | < 0.001            | 0.800                  |
| 365      | < 0.001            | 0.638                  |
```

```typescript
import {
  KeywordEngine,
  RecencyBooster,
  RecencyBoosterAdapter,
  FieldBooster,
  FieldBoosterAdapter,
} from '@kevinsearch/keyword'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'

const HR_LAMBDA = Math.log(1.25) / 180  // ≈ 0.00124: 80% retention at 180 days

const engine = new KeywordEngine(
  {
    fullName:   { type: 'text', boost: 2 },
    skills:     { type: 'text', boost: 3 },
    experience: { type: 'text', boost: 1 },
    joinedDate: { type: 'date', filterable: true },
  },
  new InMemoryAdapter(),
  {
    recencyField:  'joinedDate',   // field containing the candidate's join date
    recencyLambda: HR_LAMBDA,      // slow decay: still relevant after 1 year
  },
)
```

> `recencyField` and `recencyLambda` are `KeywordEngineOptions` (constructor-level). They configure the **default** `RecencyBoosterAdapter`. Pass `boosters` to provide a fully custom chain.

---

## Advanced: Facets

Enable facet aggregation by listing fields in the constructor — returned on every search:

```typescript
const engine = new KeywordEngine(
  {
    title:    { type: 'text',    boost: 3 },
    location: { type: 'keyword', filterable: true },
    level:    { type: 'keyword', filterable: true },
  },
  adapter,
  {
    facetFields: ['location', 'level'],  // constructor option — applies to every search
  },
)

const result = await engine.search('react developer')
console.log(result.facets)
// → {
//     location: [{ value: 'Hanoi', count: 12 }, { value: 'HCMC', count: 8 }],
//     level:    [{ value: 'senior', count: 7 },  { value: 'mid',  count: 5 }]
//   }
```

---

## Advanced: Snapshot (Cold-Start Optimization)

For datasets > 50K documents, saving the index to disk avoids full re-indexing on every restart:

```typescript
import path from 'node:path'

const SNAP = path.resolve('./index.snap')

// On startup — load snapshot or build from scratch
try {
  await engine.loadSnapshot(SNAP)
  console.log('Index loaded from snapshot')
} catch {
  await engine.index(await fetchAllDocuments())
  await engine.saveSnapshot(SNAP)
  console.log('Index built and snapshot saved')
}

// On graceful shutdown — persist current state
process.on('SIGTERM', async () => {
  await engine.saveSnapshot(SNAP)
  process.exit(0)
})
```

Both `saveSnapshot` and `loadSnapshot` are **async** — always `await` them.

**Format:** NDJSON file with a version header (`{t:'h',v:1}`). `loadSnapshot` throws `SearchError` on version mismatch — no silent data corruption.

---

## API Reference

### `new KeywordEngine(schema, adapter, options?)`

| Parameter | Type | Description |
|-----------|------|-------------|
| `schema` | `ISchemaMap` | Field definitions — types, boost weights, filterable flags |
| `adapter` | `IDataSource<T>` | Storage adapter (InMemory, SQLite, Postgres) |
| `options` | `KeywordEngineOptions` | Optional configuration |

### `KeywordEngineOptions`

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `idField` | `string` | `'id'` | Document ID field name |
| `locale` | `string` | `'en'` | BCP-47 locale for tokenization |
| `stopWords` | `Set<string>` | `new Set()` | Words filtered before indexing |
| `boosters` | `IBooster[]` | `[FieldBoosterAdapter, RecencyBoosterAdapter]` | Custom booster chain |
| `recencyField` | `string` | `'createdAt'` | Date field for default RecencyBooster |
| `recencyLambda` | `number` | `0.05` | Decay rate λ — higher = faster decay |
| `contextWindow` | `number` | `20` | Chars before/after each match in highlights |
| `facetFields` | `string[]` | `[]` | Fields to aggregate facet counts on every search |

### Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `index` | `(docs: T[]) => Promise<void>` | Index documents. Idempotent — same ID replaces previous. |
| `search` | `(req: SearchRequest) => Promise<IResult<T>>` | Search. Accepts string or structured request. |
| `saveSnapshot` | `(path: string) => Promise<void>` | Persist index to NDJSON file. Always `await`. |
| `loadSnapshot` | `(path: string) => Promise<void>` | Restore index from NDJSON file. Always `await`. |
| `clear` | `() => Promise<void>` | Reset index and adapter. All docs must be re-indexed. |

### `SearchRequest`

```typescript
type SearchRequest =
  | string
  | {
      raw: string
      pagination?: { type: 'offset'; page: number; size: number }
                 | { type: 'cursor'; cursor: string; size: number }
      filters?: FilterClause[]
      options?: SearchOptions
    }
```

When `pagination` is omitted, defaults to `{ type: 'offset', page: 0, size: 20 }`.

---

## Named Exports

```typescript
// Engine (primary)
export { KeywordEngine }
export type { KeywordEngineOptions }

// Pipeline (advanced — composable building blocks)
export { Tokenizer, Normalizer, StopWordFilter, Stemmer }

// Index layer (advanced)
export { InvertedIndex, BM25Scorer, NGramIndex }

// Query
export { QueryParser }

// Ranking
export { FieldBooster, RecencyBooster, Ranker, FieldBoosterAdapter, RecencyBoosterAdapter }
export type { IBooster }

// Post-processing
export { Highlighter, FacetAggregator, Paginator }
```

---

## License

[Business Source License 1.1 (BUSL-1.1)](../../LICENSE)
