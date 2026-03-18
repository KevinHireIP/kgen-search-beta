# PHASE 3 ROADMAP — @kevinsearch/agent
## AI Agent Search Stream — Chi tiết kế hoạch từng bước

> **Version 2 — Đã qua SSA Architecture Review (2026-03-10)**
> 3 cạm bẫy kiến trúc đã được phát hiện và điều chỉnh trước khi code. Xem mục bên dưới.

---

## ⚠️ ARCHITECTURAL CORRECTIONS (Review Round 1)

Ba vấn đề sau đây đã được phát hiện trong Draft v1 và phải được tuân thủ nghiêm ngặt khi implement:

### Correction 1 — VectorStore: KHÔNG tự code HNSW (CRITICAL)
**Vấn đề gốc:** Draft v1 đề xuất implement HNSW thuần TypeScript.
**Verdict SSA:** ❌ REJECTED. Viết HNSW bằng pure TypeScript = code đồ thị phức tạp, dễ rò rỉ bộ nhớ, chậm hơn C++ native 10–100x. Đây là việc của native library/database extension, không phải application code.
**Quyết định chốt:** `VectorStore` implement **Brute-force Cosine Similarity** dùng `Float32Array`. Brute-force xử lý < 10.000 vectors trong vài ms trên Node.js — đủ dùng. Khi vượt 10K, trách nhiệm HNSW/IVFFlat thuộc về **PostgresAdapter + pgvector** (C extension của Postgres), không phải code của ta.

### Correction 2 — TransformersJSProvider: `localModelPath` là MANDATORY (CRITICAL)
**Vấn đề gốc:** Draft v1 không đề cập cách load model.
**Verdict SSA:** ❌ GẬP BẪY. `@xenova/transformers` mặc định gọi HuggingFace Hub để download model (~22MB) khi khởi động. Trên Vercel/Edge serverless (timeout 10–30 giây), điều này gây **crash timeout**. Trên server thường, nó block cold start và phụ thuộc internet.
**Quyết định chốt:** `TransformersJSProvider` BẮT BUỘC nhận `localModelPath` là required config. Model phải được bake vào container image (Docker COPY) khi build, không download runtime.

### Correction 3 — franc-min: Dynamic Import thay vì Static (LOW, nhưng nên làm)
**Vấn đề gốc:** Draft v1 để `import` franc-min theo cách thông thường.
**Verdict SSA:** ⚠️ LOW RISK (agent là server-side package), nhưng dynamic import là practice đúng. Ai không dùng Agent sẽ không bị phình bundle. `LanguageDetector` phải dùng `await import('franc-min')`, không phải static import ở top of file.

---

## 0. BIG PICTURE — Tổng quan trước khi bắt đầu

**Những gì đã có (Phase 0–2, sẵn sàng dùng ngay):**
- `ISearchEngine<T>` — interface chuẩn mà `AgentEngine` sẽ implement
- `IQuery`, `IResult`, `FilterClause`, `SearchOptions` (đã có `llmConfig` + `embeddingConfig` built-in)
- `ISchemaMap` với `FieldType: 'vector'` — core đã chuẩn bị cho Phase 3
- `InMemoryAdapter`, `SQLiteAdapter`, `PostgresAdapter` — sẽ là tools cho Agent
- `KeywordEngine`, `ScanEngine` — sẽ register vào ToolRegistry
- 733 tests pass, 0 compile errors — codebase clean

**Những gì Phase 3 phải xây dựng hoàn toàn mới trong `packages/agent/src/`:**
6 subsystem theo CTX-06, cộng với `AgentEngine.ts` là điểm tích hợp cuối cùng.

---

## 1. DEPENDENCY GRAPH — Cái gì phụ thuộc cái gì

Đây là lý do tại sao thứ tự quan trọng:

```
Task 3.0 ─ Interfaces (ILLMProvider, IEmbeddingProvider, types)
              ↙                    ↘
Task 3.1A                       Task 3.1B
Query Understanding          Provider Infrastructure
(franc-min, rule-based)      (Ollama, TransformersJS, safeguards)
No LLM deps at all           Wraps ILLMProvider + IEmbeddingProvider
              ↘                    ↙
              Task 3.2 — Vector Search
              (EmbeddingGenerator → HNSW VectorStore → HybridScorer/RRF)
              needs IEmbeddingProvider ← from 3.1B
                         ↓
              Task 3.3 — Query Enhancement
              (SynonymExpander, LLMRewriter, ContextAccumulator)
              needs ILLMProvider ← from 3.1B
              needs IntentDetector output ← from 3.1A
                         ↓
              Task 3.4 — Agent Orchestrator
              (AgentRouter, ToolRegistry, TaskDecomposer, ResultMerger)
              needs EVERYTHING above
                         ↓
              Task 3.5 — Result Synthesis
              (Reranker, Summarizer, ExplanationGen)
              needs results to exist — depends on 3.4
                         ↓
              Task 3.6 — AgentEngine
              implements ISearchEngine<T>
              passes 10-contract test harness
                         ↓
              Task 3.7 — Cloud Providers (optional upgrade)
              (GeminiProvider, ClaudeProvider, OpenAIProvider)
                         ↓
              Task 3.8 — External Adapters (optional, Phase 3+)
              (ElasticsearchAdapter, MeilisearchAdapter)
```

---

## TASK 3.0 — Interfaces & Types
**Làm trước tiên. Không có cái này thì không ai viết được gì.**

**Files cần tạo:**
```
packages/agent/src/
├── interfaces/
│   ├── ILLMProvider.ts     ← complete interface + LLMOptions, Tool, FunctionCallResult
│   ├── IEmbeddingProvider.ts
│   └── types.ts            ← AgentContext, IntentType, RouteDecision, CostBucket...
```

**Nội dung ILLMProvider theo CTX-03:**
```typescript
interface ILLMProvider {
  complete(prompt: string, options?: LLMOptions): Promise<string>
  stream(prompt: string, options?: LLMOptions): AsyncIterable<string>
  functionCall(prompt: string, tools: Tool[], opts?: LLMOptions): Promise<FunctionCallResult>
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

**Tại sao trước tiên:**
- Tất cả 7 task còn lại đều import từ đây
- Nếu `ILLMProvider` thay đổi sau khi đã implement OllamaProvider → phải sửa tất cả consumer
- Lock interfaces trước = P4 (Interface Stability) ngay từ đầu
- Chỉ mất ~1 giờ nhưng tiết kiệm 10 giờ refactor sau

**Risk:** Thấp. Đây chỉ là TypeScript interfaces, không có runtime logic.

---

## TASK 3.1A — Query Understanding (Subsystem A từ CTX-06)
**Song song với 3.1B — chạy độc lập, không cần LLM.**

**Files cần tạo:**
```
packages/agent/src/understanding/
├── LanguageDetector.ts     ← franc-min (50KB npm, zero API)
├── IntentDetector.ts       ← rule-based heuristics
├── EntityExtractor.ts      ← regex + dictionary NER
├── QueryClassifier.ts      ← combine outputs → RouteDecision
└── __tests__/
    ├── LanguageDetector.test.ts
    ├── IntentDetector.test.ts
    ├── EntityExtractor.test.ts
    └── QueryClassifier.test.ts
```

**Gói npm cần thêm:**
```bash
pnpm --filter @kevinsearch/agent add franc-min
```
`franc-min` = language detection library cực nhỏ (50KB), zero HTTP calls, supports 400+ languages — đúng chuẩn P1.

> **Architectural note:** `@kevinsearch/agent` là server-side package (LLM calls, embeddings không chạy trên browser), nên 50KB không phải "death trap" ở mức độ nghiêm trọng. Tuy nhiên để đảm bảo tree-shaking sạch và phòng trường hợp ai dùng agent trong universal bundle, `LanguageDetector` PHẢI dùng dynamic import:
```typescript
// LanguageDetector.ts — MUST use dynamic import, không static import franc-min
// Đảm bảo: ai không dùng Agent sẽ không bị thêm 50KB vào bundle
async detect(text: string): Promise<DetectionResult> {
  const { franc } = await import('franc-min')  // ← dynamic, không static
  // ...
}
```

**Logic từng file:**

**`LanguageDetector.ts`** — Wrap `franc-min`:
```typescript
// Input: "hello world" | "xin chào" | "bonjour"
// Output: { lang: 'en' | 'vi' | 'fr' | ..., confidence: 0.0–1.0 }
```

**`IntentDetector.ts`** — Rule-based pattern matching:
```typescript
// "price > 1000" → intent: 'filter'
// "docs about React" → intent: 'semantic'
// "user created yesterday" → intent: 'temporal'
// "all files" → intent: 'scan'
// Default → intent: 'keyword'
```
Intent types: `'keyword' | 'semantic' | 'scan' | 'filter' | 'temporal' | 'aggregate' | 'unclear'`

**`EntityExtractor.ts`** — Dict-based NER (no LLM):
- Date patterns: "yesterday", "last week", ISO dates
- Number ranges: "between 10 and 20", "> 500"
- Field references: nếu schema được pass vào, detect field names trong query

**`QueryClassifier.ts`** — Combine mọi thứ thành `RouteDecision`:
```typescript
interface RouteDecision {
  primaryRoute: 'keyword' | 'scan' | 'vector' | 'hybrid' | 'agent'
  confidence: number        // 0.0–1.0
  entities: ExtractedEntity[]
  language: string
  intent: IntentType
  shouldUseEmbedding: boolean   // vector search worth calling?
  shouldUseLLM: boolean         // LLM rewrite worth calling?
  estimatedCost: 'free' | 'cheap' | 'expensive'
}
```

**Tại sao làm sớm (song song với 3.1B):**
- `QueryClassifier` là bộ não của `AgentRouter` (Task 3.4) — nếu không có này, Router không biết route đi đâu
- Rule-based = deterministic = dễ test với property-based tests (không cần mock LLM)
- 80% queries thực tế sẽ được xử lý ở đây mà không cần gọi LLM — P1 compliance proof
- Nếu `estimatedCost: 'free'` → Router sẽ KHÔNG gọi LLMProvider → tiết kiệm hoàn toàn

**Risk:** Thấp. Không có side effects, dễ test, dễ extend sau.

---

## TASK 3.1B — Provider Infrastructure (Subsystem E từ CTX-06)
**Song song với 3.1A. Đây là "ống nước" của toàn bộ Phase 3.**

**Files cần tạo:**
```
packages/agent/src/providers/
├── OllamaProvider.ts           ← local LLM (llama3, mistral, qwen...)
├── TransformersJSProvider.ts   ← local embeddings (@xenova/transformers)
├── safeguards/
│   ├── RateLimiter.ts          ← token bucket (100 req/min default)
│   ├── ResponseCache.ts        ← same prompt → cached result
│   └── FallbackChain.ts        ← provider fails → try next → keyword fallback
└── __tests__/
    ├── OllamaProvider.test.ts
    ├── TransformersJSProvider.test.ts
    └── safeguards/...
```

**Gói npm cần thêm:**
```bash
pnpm --filter @kevinsearch/agent add @xenova/transformers
```
(Ollama gọi qua HTTP localhost → không cần npm package riêng)

> ⚠️ **Lưu ý production bắt buộc:** `@xenova/transformers` mặc định sẽ gọi HuggingFace Hub để download model (~22MB) mỗi lần khởi động server lần đầu. Trên Vercel/Edge serverless (timeout 10–30 giây) điều này sẽ gây **timeout crash**. `TransformersJSProvider` PHẢI được implement với `localModelPath` là config bắt buộc, không optional.

**`OllamaProvider.ts`** — HTTP client đến Ollama local:
```typescript
// Default: POST http://localhost:11434/api/generate
// Implements: ILLMProvider
// provider: 'ollama', modelName: configurable (default: 'llama3')
// complete() → string
// stream() → AsyncIterable<string> (uses Ollama streaming API)
// functionCall() → simple JSON prompt + parse (Ollama không native tool-call)
```

**`TransformersJSProvider.ts`** — Local embedding model:
```typescript
// Model: 'Xenova/all-MiniLM-L6-v2' (22MB, 384 dimensions)
// Implements: IEmbeddingProvider
// embed() và embedBatch() — runs fully offline
// dimensions: 384 (MiniLM-L6) hoặc configurable
//
// ⚠️ BẮT BUỘC: localModelPath phải là required config, không phải optional.
// Nếu không set, transformers.js sẽ call HuggingFace Hub download model khi khởi động.
// Production setup đúng:
//   const provider = new TransformersJSProvider({
//     localModelPath: '/opt/models/all-MiniLM-L6-v2',  ← path đến model đã download sẵn
//     dimensions: 384,
//   })
// Model path nên được bài vào container image khi build (Docker COPY), không download runtime.
```

**`RateLimiter.ts`** — Token bucket algorithm:
```typescript
// CTX-08: "default 100 req/min"
// Wraps any ILLMProvider/IEmbeddingProvider call
// Throws SearchError('RATE_LIMIT_EXCEEDED') if bucket empty
```

**`ResponseCache.ts`** — Simple Map-based cache:
```typescript
// Key: hash(prompt + modelName + temperature)
// Prevents duplicate LLM calls for identical queries (e.g., autocomplete)
// TTL configurable (default: 5 min)
```

**`FallbackChain.ts`** — Critical P1 safety net:
```typescript
// [ollamaProvider, geminiFlashProvider, claudeHaikuProvider]
// On error/timeout → try next
// If all LLM providers fail → fallback to keyword-only search
// P1 guarantee NEVER breaks — user always gets results
```

**Tại sao cần safeguards ngay từ đây:**
- Nếu code LLM calls TRƯỚC khi có RateLimiter → trong quá trình dev có thể vô tình gửi hàng nghìn requests đến Ollama (memory leak/hang)
- ResponseCache phải wrap providers từ đầu, không phải thêm vào sau (tốn refactor)
- FallbackChain = P1 dưới lớp code → nếu build sau thì phải test lại toàn bộ

**Mocking rule từ CTX-11:**
```typescript
// Trong tests: ALWAYS mock ILLMProvider và IEmbeddingProvider
// → deterministic, không cần Ollama chạy khi CI
const mockLLM: ILLMProvider = {
  complete: vi.fn().mockResolvedValue('mocked response'),
  stream: vi.fn(),
  functionCall: vi.fn(),
  modelName: 'mock',
  provider: 'ollama'
}
```

**Risk:** Trung bình. OllamaProvider cần Ollama chạy local để integration test — nhưng unit tests đều mock.

---

## TASK 3.2 — Vector Search (Subsystem C từ CTX-06)
**Làm sau 3.1B vì cần `IEmbeddingProvider`.**

**Files cần tạo:**
```
packages/agent/src/vector/
├── EmbeddingGenerator.ts   ← wraps IEmbeddingProvider, handles batch + caching
├── VectorStore.ts          ← in-memory HNSW < 100K docs, cosine similarity
├── HybridScorer.ts         ← RRF algorithm
└── __tests__/
    ├── EmbeddingGenerator.test.ts
    ├── VectorStore.test.ts
    └── HybridScorer.test.ts
```

**`EmbeddingGenerator.ts`** — Smart batching:
```typescript
// Wraps IEmbeddingProvider
// embed(texts: string[]) → batch nếu provider support
// Cache embeddings by text hash (expensive to recompute)
// Normalize vectors (L2 norm) before storage
```

**`VectorStore.ts`** — In-memory vector database:
```typescript
// ⚠️ KIẾN TRÚC ĐÃ XÁC NHẬN: KHÔNG implement HNSW thuần TypeScript — đây là "nhiệm vụ tự sát".
// HNSW bằng pure TypeScript = code graph phức tạp, dễ rò rỉ bộ nhớ, chậm hơn C++ native 10–100x.
//
// IMPLEMENTATION THỰC TẾ: Brute-force Cosine Similarity với Float32Array
// Float32Array cosine scan trên Node.js xử lý ~10.000 vectors trong < 5ms → đủ dùng.
// Threshold: < 10.000 vectors → brute-force này. >= 10.000 → upgrade lên pgvector.
//
// similarity(a, b): number — dot product của 2 L2-normalized vectors = cosine similarity
// search(queryVec: Float32Array, topK: number): Array<{id: string, score: number}>
// Methods: insert(id, vector), search(query, topK), delete(id), clear(), get size()
//
// Upgrade path (khi vượt 10K docs):
//   → PostgresAdapter + pgvector (IVFFlat / HNSW index handled by Postgres, not us)
//   → pgvector chạy HNSW bằng C extension — đây mới là nơi đúng để có HNSW
```

**`HybridScorer.ts`** — RRF (Reciprocal Rank Fusion):
```typescript
// Cite: Cormack, Clarke, Buettcher — SIGIR 2009
// "Reciprocal Rank Fusion Outperforms Condorcet and Individual Rank Learning Methods"
// RRF score: Σ 1 / (k + rank_i) where k=60 (standard constant)
// Input: keyword results (from KeywordEngine) + vector results (from VectorStore)
// Output: merged, re-ranked list
// Pure math — ALWAYS FREE, no LLM needed
// Được dùng bởi ElasticSearch, Azure Cognitive Search, Pinecone — đây là industry standard
```

**Tại sao Vector Search TRƯỚC Query Enhancement:**
- HybridScorer (RRF) là deliverable cốt lõi của Phase 3 — nó là thứ biến search engine thành "AI search"
- RRF không cần LLM gì cả — chỉ cần 2 ranked lists và math
- Nếu bạn validate RRF works trước khi build LLM plumbing, bạn biết sớm rằng "AI search value" đến từ vector matching + fusion, không chỉ từ LLM
- Embedding generation cũng cần test isolation — mock IEmbeddingProvider, test HybridScorer với fixed vectors
- Brute-force implementation dễ test với known vectors, dễ verify correctness bằng tay

**Quan trọng — pgvector extension (scale path):**
Khi dataset vượt ngưỡng ~10K docs, VectorStore in-memory nhường chỗ cho PostgresAdapter + pgvector:
```sql
-- Thêm vào PostgresAdapter schema setup:
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE documents ADD COLUMN embedding vector(384);
-- Đây là nơi HNSW/IVFFlat thực sự chạy — bởi C extension của Postgres, không phải code của ta
CREATE INDEX ON documents USING hnsw (embedding vector_cosine_ops);
-- hoặc: USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
```
Đây là MINOR semver bump cho `@kevinsearch/adapter-postgres` (new feature, không breaking).

**Risk:** Trung bình (đã hạ từ Cao sau khi điều chỉnh kiến trúc). Brute-force Float32Array là code đơn giản, dễ test, dễ verify. Không còn risk HNSW nữa.

---

## TASK 3.3 — Query Enhancement (Subsystem B từ CTX-06)
**Làm sau 3.1A + 3.1B. Dùng cả IntentDetector output và ILLMProvider.**

**Files cần tạo:**
```
packages/agent/src/enhancement/
├── SynonymExpander.ts      ← static dictionary, zero LLM
├── LLMRewriter.ts          ← calls ILLMProvider chỉ khi confidence thấp
├── ContextAccumulator.ts   ← multi-turn conversation memory
└── __tests__/...
```

**`SynonymExpander.ts`** — Hoàn toàn offline:
```typescript
// Static synonym dictionary (JSON file bundled)
// "cheap" → ["affordable", "budget", "low-cost", "inexpensive"]
// "fast" → ["quick", "rapid", "speedy", "swift"]
// Configurable: user can inject custom domain dictionary
// Language-aware: different dict per lang (LanguageDetector output)
// Zero cost always
```

**`LLMRewriter.ts`** — Chỉ gọi LLM khi cần:
```typescript
// Input: raw query + RouteDecision (from QueryClassifier)
// Gate: if confidence > 0.8 → return raw query unchanged (no LLM call!)
// Gate: if intent === 'keyword' → return raw query unchanged
// Only rewrite when intent === 'unclear' OR confidence < threshold
// Prompt template: "Rewrite this search query to be more precise: {query}"
// Uses: ResponseCache (same query → same rewrite, cached)
```

**`ContextAccumulator.ts`** — Multi-turn memory:
```typescript
// Mở rộng queries theo context previous turns
// "show me React docs" → next query "filter by date"
// → ContextAccumulator expands to "filter React docs by date"
// Storage: in-memory circular buffer (last N turns, configurable)
// No LLM needed — pure text accumulation + substitution
```

**Tại sao Queue Enhancement sau Vector Search:**
- `LLMRewriter` output feeds vào embedding generation — nếu query được rewrite, bạn muốn embed cái already-rewritten query, không phải raw query
- Flow: raw query → Rewriter → enhanced query → EmbeddingGenerator → VectorStore
- Nếu build Rewriter trước VectorStore, bạn không biết nơi output của Rewriter đi

**Risk:** Thấp-Trung. `SynonymExpander` là dict lookup. `LLMRewriter` risk chính là viết prompt tốt.

---

## TASK 3.4 — Agent Orchestrator (Subsystem D từ CTX-06)
**Core của toàn bộ Phase 3. Làm sau khi 3.1A, 3.2, 3.3 đều xong.**

**Files cần tạo:**
```
packages/agent/src/orchestrator/
├── AgentRouter.ts          ← decision engine: route to which tools
├── ToolRegistry.ts         ← register ISearchEngine instances as tools
├── TaskDecomposer.ts       ← break complex queries into sub-tasks
├── ResultMerger.ts         ← merge results from multiple tools
└── __tests__/...
```

**`ToolRegistry.ts`** — Đây là cách Phase 3 dùng Phase 1+2:
```typescript
// Implements keyword + scan integration (P3 rule exception ← CTX-01)
// Tool = { name: string; description: string; engine: ISearchEngine<unknown> }
// registry.register('keyword', keywordEngine, 'Fast full-text search')
// registry.register('scan',    scanEngine,    'Pattern-based structural search')
// registry.register('vector',  vectorEngine,  'Semantic similarity search')
// Key: tools depend on ISearchEngine interface ONLY — not on keyword/scan packages directly
// → P3 modular isolation preserved (no direct import of @kevinsearch/keyword)
```

**`AgentRouter.ts`** — Decision tree:
```typescript
// Input: IQuery + RouteDecision (from QueryClassifier) + registered tools
// CTX-07 routing logic:
// RouteDecision.primaryRoute === 'keyword'   → KeywordEngine only       → $0
// RouteDecision.primaryRoute === 'scan'      → ScanEngine only          → $0
// RouteDecision.primaryRoute === 'vector'    → VectorStore search        → $0 (Ollama)
// RouteDecision.primaryRoute === 'hybrid'    → keyword + vector + RRF   → $0
// RouteDecision.primaryRoute === 'agent'     → full pipeline + LLM      → cheap/expensive
// Fallback: if all fail → keyword search      → always $0 (P1 guarantee)
```

**`TaskDecomposer.ts`** — Parallel sub-queries:
```typescript
// "find React tutorials published in 2024 with more than 100 likes"
// → Task 1: keyword search "React tutorials"
// → Task 2: filter WHERE date >= 2024-01-01
// → Task 3: filter WHERE likes > 100
// → ResultMerger: intersect results
// Optional: LLM decomposition for very complex queries
```

**`ResultMerger.ts`** — Intelligent merge:
```typescript
// Merge results from multiple tools
// Strategy: RRF for ranking (same HybridScorer from 3.2)
// Dedup: same doc ID → keep highest score
// Type-safe: IResult<T> → IResult<T> merge preserves type
```

**Tại sao 3.4 phải sau TẤT CẢ trước đó:**
- `AgentRouter` cần `QueryClassifier` output (3.1A) để biết route → phải có 3.1A
- `AgentRouter` cần `ToolRegistry` → cần tools được register → cần VectorStore (3.2) sẵn sàng
- `AgentRouter` có thể trigger `LLMRewriter` (3.3) cho query enhancement trước khi route
- Nếu build Router sớm → toàn bộ là stub, không test được thực sự

**Risk:** Trung bình. `AgentRouter` là state machine — phức tạp nhưng test được với mock tools.

---

## TASK 3.5 — Result Synthesis (Subsystem F từ CTX-06)
**Làm sau 3.4. Cần results để làm việc với.**

**Files cần tạo:**
```
packages/agent/src/synthesis/
├── Reranker.ts             ← heuristic default, LLM cross-encoder opt-in
├── Summarizer.ts           ← LLM summary, disabled by default (opt-in)
├── ExplanationGen.ts       ← "why this result?" — LLM, opt-in
└── __tests__/...
```

**`Reranker.ts`** — Two modes:
```typescript
// Mode 1 (default, free): Heuristic reranking
//   Combine: BM25 score × field boost × recency boost × semantic similarity
//   No LLM call — always P1 compliant
// Mode 2 (opt-in, paid): LLM cross-encoder
//   Query-document pair scoring via LLM
//   Only activate when: SearchOptions.reranker === 'llm'
```

**`Summarizer.ts`** — Opt-in only:
```typescript
// Default: disabled (returns undefined in IResult.metadata)
// When enabled: LLM generates 1-2 sentence summary of top results
// ResponseCache: same query + same top-docs → same summary (no repeat calls)
// CTX-12 mentions "LLM, cached, opt-in" — implement exactly this
```

**`ExplanationGen.ts`** — "Why this result?":
```typescript
// Default: disabled
// Generates IResult.metadata.llmExplanation
// "This document matches because it mentions React components in the context of..."
// Expensive — only use when SearchOptions.explain === true
```

**Tại sao 3.5 sau 3.4:**
- Reranker cần kết quả đã có → phải có ResultMerger (3.4) output
- Logic: `[all results] → ResultMerger → [merged] → Reranker → [final order] → Summarizer → [metadata]`
- Summarizer và ExplanationGen input là documents từ kết quả cuối — không có results thì không làm gì được

**Risk:** Thấp. `Reranker` heuristic = math. `Summarizer`/`ExplanationGen` = prompt engineering. LLM paths đều mock trong tests.

---

## TASK 3.6 — AgentEngine + Contract Tests
**Điểm tích hợp cuối cùng. Làm sau khi tất cả subsystems ready.**

**Files cần tạo:**
```
packages/agent/src/
├── AgentEngine.ts              ← implements ISearchEngine<T>
└── __tests__/
    ├── AgentEngine.contract.test.ts   ← 10 CTX-11 contracts MUST pass
    └── AgentEngine.integration.test.ts
```

**`AgentEngine.ts`** — Full pipeline:
```typescript
class AgentEngine<T extends object = Record<string, unknown>>
  implements ISearchEngine<T> {

  constructor(
    private readonly dataSource: IDataSource<T>,
    private readonly schema: ISchemaMap,
    private readonly tools: ToolRegistry,
    private readonly options: AgentEngineOptions = {}
  ) {}

  async index(docs: T[]): Promise<void> {
    await this.dataSource.insert(docs)
    // Also embed all docs: EmbeddingGenerator → VectorStore
    const embeddings = await this.embeddingGen.embedBatch(docs.map(extractText))
    await this.vectorStore.insertBatch(docs.map((doc, i) => ({ id: getId(doc), vector: embeddings[i] })))
  }

  async search(q: IQuery): Promise<IResult<T>> {
    const start = Date.now()
    // 1. Understand query
    const decision = await this.queryClassifier.classify(q)
    // 2. (Optional) Enhance query
    const enhanced = await this.queryEnhancer.enhance(q, decision)
    // 3. Route + execute
    const rawResults = await this.router.route(enhanced, decision)
    // 4. Synthesize
    const final = await this.synthesizer.synthesize(rawResults, q)
    final.metadata.took = Date.now() - start
    return final
  }

  async clear(): Promise<void> {
    await this.dataSource.delete([])
    await this.vectorStore.clear()
  }
}
```

**Contract Tests (CTX-11 — tất cả 10 tests PHẢI pass):**
Dùng lại `runEngineContractTests` từ `@kevinsearch/core/testing` — giống như KeywordEngine đã làm.

**Gate từ CTX-12:**
> "Agent returns valid results with **Ollama** before any cloud provider tested"

Nghĩa là: viết integration test với `OllamaProvider` (local), confirm kết quả hợp lệ → rồi mới qua Task 3.7.

**Risk:** Test coverage > 75% là CTX-11 requirement. LLM paths mock → coverage đạt được. Integration tests cần Ollama running.

---

## TASK 3.7 — Cloud Providers (Optional Upgrade)
**Chỉ làm sau khi 3.6 gate pass.**

**Files cần tạo:**
```
packages/agent/src/providers/
├── GeminiProvider.ts       ← gemini-flash (cheap) / gemini-pro
├── ClaudeProvider.ts       ← claude-haiku (cheap) / sonnet / opus
└── OpenAIProvider.ts       ← gpt-4o-mini / gpt-4o
```

Tất cả implement `ILLMProvider` → drop-in replacements — không cần thay đổi gì ở AgentEngine.

**Thêm deps:**
```bash
pnpm --filter @kevinsearch/agent add @anthropic-ai/sdk @google/generative-ai openai
```

Safeguards apply tự động vì tất cả providers đều được wrap bởi `FallbackChain` + `RateLimiter` + `ResponseCache` từ 3.1B.

**Tại sao để cuối:**
- Nếu 3.6 fail với Ollama → cloud providers cũng sẽ fail (kiến trúc sai) → tốn tiền API
- P1 validation: confirm rằng hệ thống hoạt động hoàn toàn free trước khi test paid paths
- API keys không bao giờ có trong dev cycle sớm → giảm security risk

---

## TASK 3.8 — External Adapters (Optional, Phase 3+)
**Không blocking. Có thể làm song song với 3.7 hoặc sau Phase 3.**

```
packages/adapters/
├── elasticsearch/   ← @kevinsearch/adapter-elasticsearch
│   ├── package.json
│   └── src/ElasticsearchAdapter.ts   ← dep: @elastic/elasticsearch + @kevinsearch/core
└── meilisearch/     ← @kevinsearch/adapter-meilisearch
    ├── package.json
    └── src/MeilisearchAdapter.ts     ← dep: meilisearch npm + @kevinsearch/core
```

Cả hai đều implement `IDataSource<T>` → drop-in với mọi engine.
P3 modular isolation giữ nguyên — chỉ depend on `@kevinsearch/core`.

---

## 2. TÓM TẮT THỨ TỰ VÀ LÝ DO

| Task | Subsystem | Song song? | Lý do thứ tự |
|------|-----------|-----------|--------------|
| 3.0 | Interfaces | — (đầu tiên) | Lock hợp đồng trước khi ai build gì → P4 |
| 3.1A | Query Understanding | Song song 3.1B | Zero deps, test được ngay, là "não" của Router |
| 3.1B | Provider Infrastructure | Song song 3.1A | Safeguards phải có trước khi bất kỳ LLM call nào |
| 3.2 | Vector Search | Sau 3.1B | Cần IEmbeddingProvider. RRF là deliverable cốt lõi |
| 3.3 | Query Enhancement | Sau 3.1A + 3.1B | Rewriter output → vào embedding pipeline → phải có 3.2 trước |
| 3.4 | Agent Orchestrator | Sau 3.1A + 3.2 + 3.3 | Router cần tất cả tools + decisions sẵn sàng |
| 3.5 | Result Synthesis | Sau 3.4 | Reranker cần results để rerank |
| 3.6 | AgentEngine | Sau tất cả | Integration point — validate với Ollama trước |
| 3.7 | Cloud Providers | Sau 3.6 | P1 gate: local works first → thêm paid |
| 3.8 | External Adapters | Sau 3.6 (optional) | IDataSource contract đủ để swap in bất kỳ lúc nào |

---

## 3. CẤU TRÚC FILE DỰ KIẾN CUỐI PHASE 3

```
packages/agent/src/
├── interfaces/
│   ├── ILLMProvider.ts
│   ├── IEmbeddingProvider.ts
│   └── types.ts
├── understanding/
│   ├── LanguageDetector.ts
│   ├── IntentDetector.ts
│   ├── EntityExtractor.ts
│   └── QueryClassifier.ts
├── providers/
│   ├── OllamaProvider.ts
│   ├── TransformersJSProvider.ts
│   ├── GeminiProvider.ts        (3.7)
│   ├── ClaudeProvider.ts        (3.7)
│   ├── OpenAIProvider.ts        (3.7)
│   └── safeguards/
│       ├── RateLimiter.ts
│       ├── ResponseCache.ts
│       └── FallbackChain.ts
├── vector/
│   ├── EmbeddingGenerator.ts
│   ├── VectorStore.ts
│   └── HybridScorer.ts
├── enhancement/
│   ├── SynonymExpander.ts
│   ├── LLMRewriter.ts
│   └── ContextAccumulator.ts
├── orchestrator/
│   ├── AgentRouter.ts
│   ├── ToolRegistry.ts
│   ├── TaskDecomposer.ts
│   └── ResultMerger.ts
├── synthesis/
│   ├── Reranker.ts
│   ├── Summarizer.ts
│   └── ExplanationGen.ts
├── AgentEngine.ts
└── index.ts                     ← barrel export tất cả public API
```

---

## 4. DEPENDENCIES MỚI (agent package.json)

```json
{
  "dependencies": {
    "@kevinsearch/core": "workspace:*",
    "franc-min": "^6.0.0",
    "@xenova/transformers": "^2.0.0"
  },
  "devDependencies": {
    "@anthropic-ai/sdk": "^0.20.0",
    "@google/generative-ai": "^0.1.0",
    "openai": "^4.0.0"
  },
  "peerDependencies": {
    "@kevinsearch/keyword": ">=0.1.0",
    "@kevinsearch/scan": ">=0.1.0"
  },
  "peerDependenciesMeta": {
    "@kevinsearch/keyword": { "optional": true },
    "@kevinsearch/scan": { "optional": true }
  }
}
```

**Lưu ý:** Cloud provider SDKs là `devDependencies` — hoặc optional peer deps. Không ai bị force install `@anthropic-ai/sdk` nếu họ chỉ dùng Ollama.

---

## 5. PHASE 3 GATE CHECK (từ CTX-12)

> **"Agent returns valid results with Ollama before any cloud provider tested"**

Trước khi kết thúc Phase 3 và bắt đầu Phase 4, phải đạt:

| Check | Điều kiện |
|-------|-----------|
| ✅ Contract tests | `AgentEngine` pass 10/10 CTX-11 contracts |
| ✅ Coverage | > 75% toàn `@kevinsearch/agent` |
| ✅ P1 compliance | `QueryClassifier` route 80%+ queries mà không gọi LLM |
| ✅ P1 compliance | Ollama integration test pass với model local |
| ✅ RRF validation | HybridScorer output có thể verify bằng tay với known vectors |
| ✅ FallbackChain | Khi tắt Ollama mid-query → tự động fallback keyword, không crash |
| ✅ 0 compile errors | `get_errors` toàn workspace clean |
| ✅ 733+ tests pass | Không regression nào trong Phase 0–2 tests |
