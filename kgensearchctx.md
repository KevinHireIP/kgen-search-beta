# @kevinsearch — Universal Search Library
# Project Context Reference (CTX-01 through CTX-12)
# Updated: 2026-03-10

---

## CTX-01 — PROJECT OVERVIEW

**What it is:** Modular TypeScript search library, published as independent npm packages.
Embeddable in any product. Supports 100 records (in-memory) to 100M+ (database).

### Three Streams (core product lines)
| Stream | Name | Technology | Cost |
|--------|------|-----------|------|
| 1 | Keyword Search | Index-based, fully offline | ALWAYS FREE |
| 2 | Scan Search | Pattern/structural, live data, no pre-indexing | ALWAYS FREE |
| 3 | AI Agent Search | Embeddings + LLM, understands intent | FREE default, paid opt-in |

### Five Design Principles (recall in EVERY answer)
```
P1 — ZERO COST BY DEFAULT
     Stream 1+2: no external API calls. Stream 3: defaults to local/free providers.
     Every paid/cloud capability is behind an explicit opt-in provider interface.

P2 — GRADUAL UPGRADE
     Every expensive Stream 3 component is independently swappable.
     Start free local → upgrade to Claude Opus / Gemini Pro / GPT-4 per component.

P3 — MODULAR ISOLATION
     Each package depends ONLY on @kevinsearch/core.
     Packages do NOT depend on each other.
     Exception: agent depends on keyword + scan as optional peer deps (tool registry via ISearchEngine).

P4 — INTERFACE STABILITY
     ISearchEngine, IQuery, IResult MUST be backward compatible.
     Breaking interface change = semver MAJOR = rare and planned.

P5 — ALGORITHM CORRECTNESS
     Implement the original spec exactly — no approximations.
     Source papers/specs MUST be cited in code comments.
```

### Technology Stack (final, no debate)
- Language: TypeScript 5.x strict — NO `any`
- Build: tsup (esbuild) → ESM + CJS + .d.ts
- Monorepo: pnpm workspaces + Turborepo
- Testing: Vitest + fast-check (property-based)
- Versioning: Changesets (per-package semver). Convention: `0.x.x` pre-stable → `1.0.0` after Phase 4.
- Default LLM (dev): Ollama local — zero API cost
- Default embedding (dev): @xenova/transformers local model

---

## CTX-02 — MONOREPO LAYOUT

```
@kevinsearch/
├── packages/
│   ├── core/          ← ZERO runtime deps. Interfaces + pipeline only.
│   ├── keyword/       ← Stream 1. dep: core only.
│   ├── scan/          ← Stream 2. dep: core only.
│   ├── agent/         ← Stream 3. dep: core. peer: keyword + scan (opt-in).
│   ├── adapters/
│   │   ├── memory/    ← Phase 0. zero deps.
│   │   ├── sqlite/    ← Phase 2. better-sqlite3.
│   │   └── postgres/  ← Phase 2. pg + pgvector.
│   └── react/         ← dep: core. peer: react ≥ 17.
├── apps/
│   └── playground/    ← Developer sandbox, NOT published.
├── pnpm-workspace.yaml
├── turbo.json
└── tsconfig.base.json
```

### Install Topology
```bash
npm install @kevinsearch/core @kevinsearch/keyword  # minimal keyword search
npm install @kevinsearch/scan                        # add scan
npm install @kevinsearch/agent                       # add AI (opt-in)
npm install @kevinsearch/react                       # React integration
```

### Scale Mapping (adapter choice)
| Records | Adapter | Notes |
|---------|---------|-------|
| 0–10K | InMemoryAdapter | Zero setup, all in RAM |
| 10K–1M | SQLiteAdapter | File-based, no server |
| 1M–100M | PostgresAdapter | tsvector + pgvector |
| 100M+ | Elasticsearch / Meilisearch | External service, Phase 3+ |
| AI vectors | pgvector or Pinecone/Weaviate | Phase 2+ / Phase 3+ |

---

## CTX-03 — CORE PACKAGE (@kevinsearch/core)

**Rule:** ZERO runtime dependencies. Pure TypeScript contracts only.

### Key Interfaces (memorize — appear everywhere)

#### Primitive types — locked before any stream code is written (G1–G3)

**Pagination** — Discriminated union (G3-FIX)
```typescript
// G3: type discriminant mandatory — adapters switch on `type`, never duck-type
// OffsetPagination: InMemoryAdapter / small SQLite datasets
// CursorPagination: PostgresAdapter / large datasets (avoids offset-scan regression)
type OffsetPagination = { type: 'offset'; page: number; size: number }
type CursorPagination = { type: 'cursor'; cursor: string; size: number }
type Pagination = OffsetPagination | CursorPagination
```

**FilterClause** — AST-based filter tree (G2-FIX)
```typescript
// G2: AST, not flat { field, value } — expressive enough for all 3 streams
// eq/in → Stream 1 | range/regex/jsonpath/exists → Stream 2 | all → Stream 3
type FilterOperator =
  | 'eq'  | 'neq'                              // equality
  | 'gt'  | 'gte' | 'lt' | 'lte'              // range — RangeScanner (S2)
  | 'in'  | 'nin'                               // set membership
  | 'exists' | 'notExists'                     // field presence — ExistenceScanner (S2)
  | 'contains' | 'startsWith' | 'endsWith'     // string ops
  | 'regex'                                     // pattern — Stream 2 ⚠️ ReDoS guard required
  | 'jsonpath'                                  // nested JSON — JSONPathScanner (S2)

interface FilterLeaf {
  type: 'leaf'
  field: string
  operator: FilterOperator
  value?: unknown    // undefined only for 'exists' / 'notExists'
}

interface FilterGroup {
  type: 'and' | 'or' | 'not'
  children: FilterClause[]
}

type FilterClause = FilterLeaf | FilterGroup
```

**SearchOptions** — Typed core options + open escape hatch (G1-FIX)
```typescript
// G1: intersection type avoids TypeScript strict index-signature conflict with typed props
// S1/S2 ignore llmConfig/embeddingConfig at runtime — zero performance cost
// New stream-specific options NEVER require a breaking IQuery change
type SearchOptions = {
  // Stream 1 — Keyword
  fuzzy?: boolean
  stemming?: boolean
  boost?: Record<string, number>
  highlight?: boolean
  // Stream 2 — Scan
  scanMode?: 'strict' | 'fuzzy' | 'regex'
  maxScanDepth?: number
  // Stream 3 — Agent (P1: ignored entirely by S1/S2 at runtime)
  llmConfig?: {
    model?: string
    temperature?: number
    maxTokens?: number
    systemPrompt?: string
  }
  embeddingConfig?: {
    model?: string
    dimensions?: number
    similarity?: 'cosine' | 'euclidean' | 'dot_product'
  }
} & Record<string, unknown>    // escape hatch — new options never break this type
```

---

**ISearchEngine\<T\>**
```typescript
interface ISearchEngine<T> {
  index(docs: T[]): Promise<void>
  search(q: IQuery): Promise<IResult<T>>
  clear(): Promise<void>
}
```

**IQuery** — all 4 gotchas applied
```typescript
interface IQuery {
  raw: string               // exactly what user typed
  parsed?: ParsedQuery      // structured after parsing
  filters?: FilterClause[]  // G2: full AST filter tree
  pagination: Pagination    // G3: discriminated union — no duck-typing
  schema?: ISchemaMap       // G4: field types including 'vector' for Phase 3
  options?: SearchOptions   // G1: typed + open escape hatch for stream-specific params
}
```

**IResult\<T\>** — extensible metadata (G1-FIX)
```typescript
// G1: metadata uses intersection type for typed core fields + open escape hatch
type ResultMetadata = {
  stream: 1 | 2 | 3
  took: number               // ms — always present
  indexSize?: number
  // Stream 3 specific — undefined in S1/S2
  llmExplanation?: string
  embeddingModel?: string
} & Record<string, unknown>  // escape hatch for future stream-specific metadata

interface Hit<T> {
  doc: T
  score: number              // always >= 0
  highlights?: Record<string, string[]>   // field → matched snippet array
}

interface IResult<T> {
  hits: Hit<T>[]
  total: number
  facets?: FacetMap
  pagination: Pagination     // echoes back the strategy used
  metadata: ResultMetadata
}
```

**IPipelineStep\<Ctx\>**
```typescript
interface IPipelineStep<Ctx> {
  name: string
  execute(ctx: Ctx): Promise<Ctx>
}
```

**ISchemaMap** — Extensible field types with vector support (G4-FIX)
```typescript
// G4: 'vector' type reserved for Phase 3 — S1/S2 implementations silently ignore vector-only fields
type FieldType = 'text' | 'keyword' | 'number' | 'date' | 'boolean' | 'json' | 'vector'

interface FieldSchema {
  type: FieldType
  searchable?: boolean    // default: true for 'text', false for all others
  filterable?: boolean    // can appear in FilterClause.field
  sortable?: boolean
  boost?: number          // Stream 1 ranking weight (replaces `weight`)
  // 'vector' type only — silently ignored by S1 / S2
  dimensions?: number
  similarity?: 'cosine' | 'euclidean' | 'dot_product'
}

type ISchemaMap = Record<string, FieldSchema>
```

**IDataSource\<T\>** (defined in core, used by all adapters)
```typescript
interface IDataSource<T> {
  insert(docs: T[]): Promise<void>
  delete(ids: string[]): Promise<void>
  search(query: SearchQuery): Promise<RawResult<T>>
  count(filter?: FilterClause): Promise<number>
}
```

**SearchError** (defined in core — MUST be used for ALL thrown errors)
```typescript
class SearchError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly context?: Record<string, unknown>
  ) { super(message) }
}
```

### ILLMProvider (defined in @kevinsearch/agent)
```typescript
interface ILLMProvider {
  complete(prompt: string, options?: LLMOptions): Promise<string>
  stream(prompt: string, options?: LLMOptions): AsyncIterable<string>
  functionCall(prompt: string, tools: Tool[], opts?: LLMOptions): Promise<FunctionCallResult>
  readonly modelName: string
  readonly provider: 'claude' | 'gemini' | 'openai' | 'ollama' | 'custom'
}
```

### IEmbeddingProvider (defined in @kevinsearch/agent — mirrors ILLMProvider pattern)
```typescript
interface IEmbeddingProvider {
  embed(text: string): Promise<number[]>
  embedBatch(texts: string[]): Promise<number[][]>
  readonly dimensions: number
  readonly provider: string
}
```

### Pipeline Runner
Middleware chain (Express-style):
`Query → [step1 normalize] → [step2 tokenize] → [step3 score] → [step4 highlight] → Result`

### EventBus
Thin pub/sub: `onSearchComplete`, `onIndexUpdate`, `onError`.

---

## CTX-04 — STREAM 1: KEYWORD SEARCH (@kevinsearch/keyword)

**Mental model:** Build inverted index offline → query at runtime.

### 6 Subsystems

**A. Text Processing Pipeline** (runs at index AND query time — must be identical)
- `Tokenizer` → ["React", "Developer"] + positions
- `Normalizer` → lowercase, strip diacritics ("Phát" → "phat")
- `StopWordFilter` → configurable per language
- `Stemmer` → default: passthrough, snowball optional

**B. Index Engine**
- `InvertedIndex` → `Map<term → Map<docId → position[]>>`
- `BM25Scorer` → k1=1.2, b=0.75. Cite: Robertson et al., 1994 ("Okapi BM25")
- `NGramIndex` → character trigrams for fuzzy substring matching

**C. Query Parser** (4 modes)
- `simple` | `boolean` (AND/OR/NOT AST) | `phrase` ("exact") | `wildcard` (react*)

**D. Ranking & Scoring**
- `FieldBooster` (title weight:10 > body weight:1) | `RecencyBooster` | `Ranker`

**E. Post-Processing**
- `Highlighter` | `FacetAggregator` | `Paginator` (offset + cursor)

---

## CTX-05 — STREAM 2: SCAN SEARCH (@kevinsearch/scan)

**Mental model:** Scan at query time — NO pre-built index.

### 5 Subsystems

**A. Exact/Pattern Matchers**
- `RegexMatcher` — ⚠️ SECURITY CRITICAL: ReDoS guard MANDATORY
- `GlobMatcher` | `ExactMatcher`

**B. Fuzzy Matchers**
- `LevenshteinDistance` — Cite: Wagner-Fischer dynamic programming
- `JaroWinkler` — Cite: Jaro 1989, Winkler 1990
- `TrigramSimilarity` — Jaccard of trigram sets; MUST match pg_trgm output

**C. Phonetic Matchers**
- `Soundex` — Cite: Odell & Russell 1918
- `DoubleMetaphone` — Cite: Philips 1990

**D. Structural Scanner**
- `JSONPathScanner` | `RangeScanner` | `ExistenceScanner`

**E. CompositeScanner** — AND/OR/NOT, lazy evaluation (cheapest rule first)
```typescript
composite().and(rule1).or(rule2).evaluate(doc) // → boolean
```

---

## CTX-06 — STREAM 3: AI AGENT SEARCH (@kevinsearch/agent)

**Mental model:** Understand what user MEANS, not just what they TYPED.

### 6 Subsystems

**A. Query Understanding** (free, no API calls)
- `IntentDetector` (rule-based) | `EntityExtractor` (dictionary NER)
- `QueryClassifier` | `LanguageDetector` (franc-min, 50KB, zero API)

**B. Query Enhancement** (selective LLM)
- `SynonymExpander` (static dict) | `LLMRewriter` (only when confidence < threshold)
- `ContextAccumulator` (multi-turn)

**C. Semantic / Vector Search**
- `EmbeddingGenerator` — default: @xenova/transformers (free). Upgrade: OpenAI/Gemini/Cohere
- `VectorStore` — in-memory HNSW < 100K docs. Upgrade: pgvector/Pinecone
- `HybridScorer` — RRF. Cite: Cormack, Clarke, Buettcher — SIGIR 2009

**D. Agent Orchestrator**
- `AgentRouter` | `ToolRegistry` | `TaskDecomposer` | `ResultMerger`

**E. LLM Provider Layer** (see CTX-08)
- Every component has its own ILLMProvider instance (granular swap)

**F. Result Synthesis**
- `Reranker` (default: heuristic; upgrade: LLM cross-encoder, opt-in)
- `Summarizer` (LLM, cached, opt-in) | `ExplanationGen` (LLM, opt-in)

---

## CTX-07 — COST MODEL

| Component | Free Default | Paid Upgrade |
|-----------|-------------|--------------|
| Language detection | franc-min (local 50KB) | — (free is good enough) |
| Intent detection | Rule-based heuristics | LLM classification (opt-in) |
| Synonym expansion | Static dictionary | LLM expansion (opt-in) |
| Query rewriting | Pass-through | LLM rewrite (low confidence only) |
| Text embeddings | @xenova/transformers local | OpenAI / Gemini / Cohere |
| Vector store | In-memory HNSW | pgvector / Pinecone / Weaviate |
| Hybrid scoring (RRF) | Pure math — always free | — (no cost) |
| LLM orchestration | Ollama (local) | Claude / Gemini / GPT-4 |
| Result re-ranking | BM25-based heuristic | Cross-encoder LLM (opt-in) |
| Result summarization | Disabled / skip | LLM (cached, opt-in) |

### Cost Routing Pattern — AgentRouter (Phase 3+)
```
Simple query (high confidence)  → keyword only      → $0
Medium query                    → hybrid + local     → ~$0
Complex/ambiguous query         → full AI path       → local LLM first, cloud if needed
Premium / high-value query      → Claude Opus / Gemini Pro
```

---

## CTX-08 — LLM PROVIDER DESIGN

### Providers (cheapest to most expensive)
| Provider | Use case |
|----------|---------|
| `OllamaProvider` | Local, free. llama3/mistral/qwen. Dev + zero-cost prod. |
| `GeminiProvider` | Flash (cheap) / Pro / Ultra. Good multilingual. |
| `ClaudeProvider` | Haiku (cheap) / Sonnet / Opus. Best for complex reasoning. |
| `OpenAIProvider` | GPT-4o-mini / GPT-4o |
| `CustomProvider` | Implement `ILLMProvider` for any model |

### Granular Swap Pattern
```typescript
rewriter.provider   = ollamaProvider       // free
reranker.provider   = claudeHaikuProvider  // cheap
summarizer.provider = geminiFlashProvider  // cheap
complexRouter       = claudeOpusProvider   // only when needed
```

### Built-in Safeguards (always active)
- Rate limiter: token bucket (default 100 req/min)
- Response cache: same prompt + same model → cached result
- Fallback chain: provider fails → try next → final: keyword-only (P1 preserved)
- Cost guard: max tokens per request, configurable
- API keys: NEVER logged, stored, or in error messages

---

## CTX-09 — DATA ADAPTER LAYER

### Built-in Adapters
| Adapter | Phase | Limit | Use for |
|---------|-------|-------|---------|
| `InMemoryAdapter` | 0 | ~50K records | Dev, testing, small tools |
| `SQLiteAdapter` | 2 | ~1M records | CLI, local apps, prototypes |
| `PostgresAdapter` | 2 | 1M–100M records | Production web apps |
| `ElasticsearchAdapter` | 3+ | 100M+ records | Distributed |
| `MeilisearchAdapter` | 3+ | < 10M records | Easier than ES |

---

## CTX-10 — BUILD & PUBLISH

### package.json exports field (required)
```json
{
  ".": {
    "import": "./dist/index.mjs",
    "require": "./dist/index.js",
    "types": "./dist/index.d.ts"
  }
}
```

- `"sideEffects": false` in every package.json
- Turborepo build order: `core` → `keyword` / `scan` (parallel) → `agent` → `react`
- Version convention: `0.x.x` pre-stable, `1.0.0` after Phase 4
- NEVER publish from local machine — CI/CD only

---

## CTX-11 — TESTING STRATEGY

### Coverage Thresholds (CI hard gate)
| Package | Min Coverage |
|---------|-------------|
| core | > 90% |
| keyword | > 85% |
| scan | > 85% |
| agent | > 75% (LLM paths mocked) |
| adapters/* | > 80% |
| react | > 70% |

### Mocking Rules
| Target | Rule |
|--------|------|
| `ILLMProvider` | ALWAYS mock — deterministic strings |
| `IEmbeddingProvider` | ALWAYS mock — fixed float[] vectors |
| `IDataSource` | NEVER mock — use InMemoryAdapter |
| External HTTP | `vi.mock()` or MSW |

### Contract Test Suite (`packages/core/src/__tests__/contractTests.ts`)
ALL ISearchEngine implementations MUST pass:
- `search()` on empty index → `{ hits: [], total: 0, metadata: { stream, took: 0 } }`
- `index(docs)` then `search()` → returns matching docs
- `clear()` then `search()` → empty result
- `result.hits[].score >= 0` always
- `result.metadata.took >= 0` always
- `result.total >= result.hits.length` always

---

## CTX-12 — ACTION PLAN (4 Phases)

### Phase 0 — Foundation (Weeks 1–2) — Cost: $0
Gate: Core interfaces reviewed and locked before any stream starts.
- All primitive types locked (G1–G4): `Pagination`, `FilterClause` (AST), `SearchOptions`, `FieldType` / `FieldSchema` / `ISchemaMap`
- All engine interfaces: `ISearchEngine`, `IQuery`, `IResult`, `Hit`, `ResultMetadata`, `IPipelineStep`, `IDataSource`, `ILLMProvider`, `IEmbeddingProvider`, `SearchError`
- Pipeline runner + PipelineContext, SchemaMapper, EventBus
- InMemoryAdapter (packages/adapters/memory)
- Vitest setup + contract test harness

### Phase 1 — Keyword Stream (Weeks 3–5) — Cost: $0
Gate: BM25 scoring validates against known benchmarks.
- Tokenizer, Normalizer, StopWordFilter, Stemmer
- InvertedIndex + BM25Scorer + NGramIndex
- QueryParser (all 4 modes: simple, boolean, phrase, wildcard)
- Ranker + FieldBooster + RecencyBooster
- Highlighter + FacetAggregator + Paginator
- KeywordEngine implementing ISearchEngine\<T\>
- Coverage > 85%, property-based tests for BM25

### Phase 2 — Scan Stream + Adapters (Weeks 6–8) — Cost: ~$0
Gate: Trigram output matches PostgreSQL pg_trgm reference values.
- All matchers (Regex+ReDoS guard!, Glob, Exact, Levenshtein, JaroWinkler, Trigram, Phonetic)
- JSONPathScanner + RangeScanner + ExistenceScanner
- CompositeScanner with lazy evaluation
- ScanEngine implementing ISearchEngine\<T\>
- SQLiteAdapter (better-sqlite3) + PostgresAdapter (pg + pgvector)
- Coverage > 85%

### Phase 3 — AI Agent Stream (Weeks 9–13) — Cost: $0 during dev
Gate: Agent returns valid results with Ollama before any cloud provider tested.
- Query Understanding (rules-based, zero LLM)
- SynonymExpander + TransformersJSProvider (local embedding)
- In-memory HNSW VectorStore + HybridScorer (RRF)
- OllamaProvider + all cloud providers (Claude, Gemini, OpenAI) behind ILLMProvider
- Rate limiter + response cache + fallback chain
- AgentRouter + ToolRegistry + TaskDecomposer + ResultMerger
- AgentEngine implementing ISearchEngine\<T\>
- Coverage > 75%

### Phase 4 — React + Docs + Publish (Weeks 14+) — Cost: $0
- @kevinsearch/react: useSearch, useSearchStream, useSearchHistory
- Headless SearchBox + SearchResults + SearchHighlight
- Full README per package + Changelog (Changesets)
- GitHub Actions CI: build + test + publish
- Playground app (all 3 streams)
- Bump to 1.0.0 and publish all packages

---

## SSA-lib Review Notes (2026-03-09)

### Identified Gaps (added to Phase 0 deliverables)
1. `SearchError` typed class (with `code` field) — not explicit in CTX-03 but mandatory for DX
2. `IEmbeddingProvider` interface — implied by CTX-06 but now explicit (mirrors ILLMProvider pattern)
3. Initial version convention — use `0.1.0` pre-stable, `1.0.0` post-Phase 4
4. React 19 / Server Components compatibility — flag for Phase 4 planning

### Architecture Assessment
- Package topology: ✅ Clean, no circular deps possible with defined layer rules
- Cost model: ✅ Every paid component has an explicit free fallback
- Semver strategy: ✅ Changesets is correct choice for monorepo
- ILLMProvider abstraction: ✅ Best-in-class lock-in prevention design
- IEmbeddingProvider: ✅ Now explicitly defined, mirrors ILLMProvider pattern
