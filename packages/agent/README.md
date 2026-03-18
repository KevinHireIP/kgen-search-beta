# @kevinsearch/agent

> Stream 3: AI-powered intent search — understands meaning, not just keywords. Zero cost by default (local Ollama). Paid providers are explicit opt-in.

[![npm](https://img.shields.io/npm/v/@kevinsearch/agent)](https://www.npmjs.com/package/@kevinsearch/agent)
[![License: BUSL-1.1](https://img.shields.io/badge/license-BUSL--1.1-blue.svg)](../../LICENSE)

---

## Cost Model — Brutally Honest

| Component | Cost | Provider |
|-----------|------|----------|
| `QueryClassifier` (intent routing) | **Always free** | Pure regex — no LLM call |
| `LLMRewriter` with Ollama | **Always free** | Local model (Llama 3 8B) |
| `EmbeddingGenerator` with Transformers.js | **Always free** | Local ONNX model |
| `LLMRewriter` with OpenAI / Claude / Gemini | **Paid opt-in** | Your API key, your bill |
| `EmbeddingGenerator` with cloud providers | **Paid opt-in** | Your API key, your bill |

**Default is always free.** Stream 3 only costs money when you explicitly pass a cloud provider.

---

## Install

```bash
# Agent engine + local Ollama provider (free)
npm install @kevinsearch/core @kevinsearch/agent
npm install @kevinsearch/keyword @kevinsearch/scan  # peer deps (required for routing)

# Prerequisites: Ollama server running locally
# brew install ollama && ollama serve && ollama pull llama3
```

---

## Router Architecture

```
User Query ("find senior react devs in Hanoi earning 3k+")
        │
        ▼
┌──────────────────────────────────────────────────────────────────────┐
│  QueryClassifier  (rule-based, ZERO cost — no LLM call)              │
│                                                                       │
│  Intent detection:                                                    │
│  ┌─────────────────────────────────────────────────────────────────┐ │
│  │ keyword  → "find senior react devs"    → KeywordEngine ($0)     │ │
│  │ filter   → "salary > 3000"             → ScanEngine   ($0)      │ │
│  │ temporal → "joined last 30 days"       → ScanEngine   ($0)      │ │
│  │ semantic → "docs about architecture"   → VectorStore  ($0 local)│ │
│  │ aggregate→ "how many devs in Hanoi"    → LLM decompose (cheap)  │ │
│  │ unclear  → (low confidence)            → LLMRewriter  (cheap)   │ │
│  └─────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────┘
        │
        ▼  RouteDecision { primaryRoute, estimatedCost, shouldUseLLM }
        │
        ├─ keyword/filter/temporal ──────────────────────────────────────────►
        │                                                                      │
        │         ┌──────────────────────────────────────────────────────┐   │
        │         │ LLMRewriter (optional, cheap)                        │   │
        │         │ Ollama → ["react developer", "reactjs engineer", ...] │   │
        │         └──────────────────────────────────────────────────────┘   │
        │                     │                                               │
        │                     ▼                                               │
        │         ┌──────────────────────────────────────────────────────┐   │
        │         │  KeywordEngine  /  ScanEngine  /  VectorStore        │◄──┘
        │         └────────────────────────────┬─────────────────────────┘
        │                                       │
        │                                       ▼
        │                       ┌──────────────────────────────┐
        └──────────────────────►│  RRF Hybrid Scorer (k=60)    │
                                │  Merge keyword + vector hits  │
                                └──────────────┬───────────────┘
                                               │
                                               ▼
                                         IResult<T>
                                    metadata.stream = 3
```

---

## Quickstart — Zero Cost (Ollama local)

```typescript
import { AgentEngine, OllamaProvider, LLMRewriter } from '@kevinsearch/agent'
import { KeywordEngine } from '@kevinsearch/keyword'
import { ScanEngine } from '@kevinsearch/scan'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'

// Stream 1 — keyword engine
const keywordEngine = new KeywordEngine(
  {
    title:    { type: 'text', boost: 3 },
    skills:   { type: 'text', boost: 2 },
    summary:  { type: 'text', boost: 1 },
    salary:   { type: 'number', filterable: true },
    location: { type: 'keyword', filterable: true },
  },
  new InMemoryAdapter(),
)

// Stream 2 — scan engine (same adapter or different)
const scanEngine = new ScanEngine(new InMemoryAdapter())

// Stream 3 — orchestrator with free local LLM
const agentEngine = new AgentEngine({
  keywordEngine,
  scanEngine,
  idExtractor: (doc: any) => doc.id,
  rewriter: new LLMRewriter(new OllamaProvider()),   // free — local Ollama
})

await keywordEngine.index([
  { id: '1', title: 'React Developer', skills: 'React TypeScript', summary: 'Senior', salary: 3500, location: 'Hanoi' },
  { id: '2', title: 'Node.js Engineer', skills: 'Node.js PostgreSQL', summary: 'Backend', salary: 2000, location: 'Remote' },
])

// Natural language query — classifier routes to keyword automatically
const result = await agentEngine.search('senior react developer')
console.log(result.metadata.stream)     // → 3
console.log(result.hits[0].doc.title)   // → 'React Developer'
```

---

## Zero Cost By Default — Why Ollama?

`OllamaProvider` talks to a local Ollama server (`http://localhost:11434`). No external API call. No API key. No bill.

```typescript
// All these are free — runs on your machine
const provider = new OllamaProvider()                               // llama3, localhost:11434
const provider = new OllamaProvider({ modelName: 'mistral' })       // different model
const provider = new OllamaProvider({ baseUrl: 'http://10.0.0.5:11434' }) // remote Ollama
```

The `QueryClassifier` — which routes every query to the right engine — is **purely rule-based regex**. Zero LLM calls. Zero cost. Even `'aggregate'` and `'unclear'` intents only call the LLM for query _rewriting_ (Ollama = still free).

---

## Provider Swap — Upgrading to Cloud

The entire provider system follows a single interface: `ILLMProvider` (from `@kevinsearch/core`). Swapping from free to paid is changing **1 line** at the injection point.

No built-in OpenAI provider ships with `@kevinsearch/agent` yet — you write a small adapter once (~20 lines), then inject it:

```typescript
import type { ILLMProvider, LLMMessage, LLMOptions, FunctionCallResult, Tool } from '@kevinsearch/core'

// STEP 1: Implement ILLMProvider for any cloud provider (~20 lines, write once)
class OpenAIProvider implements ILLMProvider {
  readonly provider = 'openai' as const
  readonly modelName = 'gpt-4o-mini'

  constructor(private readonly apiKey: string) {}

  async complete(messages: LLMMessage[], opts?: LLMOptions): Promise<string> {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.modelName,
        messages,
        max_tokens: opts?.maxTokens ?? 256,
        temperature: opts?.temperature ?? 0.2,
      }),
    })
    const data = await res.json() as { choices: Array<{ message: { content: string } }> }
    return data.choices[0]?.message.content ?? ''
  }

  async *stream(messages: LLMMessage[], opts?: LLMOptions): AsyncIterable<string> {
    yield await this.complete(messages, opts)  // simplify: wrap complete() or implement SSE
  }

  async functionCall(messages: LLMMessage[], tools: Tool[], opts?: LLMOptions): Promise<FunctionCallResult> {
    throw new Error('Not implemented — use structured outputs instead')
  }
}

// STEP 2: Swap is 1 line at injection
const provider = new OllamaProvider()                                      // ← free, local
const provider = new OpenAIProvider(process.env.OPENAI_API_KEY!)           // ← paid, swap this 1 line

const rewriter = new LLMRewriter(provider)
// Everything else — AgentEngine, classifier, vectorStore — stays identical
```

---

## Graceful Degradation — The Safety Net

Two mechanisms ensure the system never crashes when a cloud provider fails:

### Level 1 — FallbackChain (LLM layer)

`FallbackChain` wraps multiple `ILLMProvider` implementations. If the primary provider throws (timeout, rate limit, network error), it silently falls through to the next:

```typescript
import { FallbackChain, OllamaProvider, LLMRewriter, AgentEngine } from '@kevinsearch/agent'

const cloudProvider = new OpenAIProvider(process.env.OPENAI_API_KEY!)
const localProvider = new OllamaProvider()  // always available

// FallbackChain itself implements ILLMProvider — 1-line injection still works
const safeProvider = new FallbackChain([
  cloudProvider,   // try first — fast and capable
  localProvider,   // fallback — always available, always free
])

const agentEngine = new AgentEngine({
  keywordEngine,
  scanEngine,
  idExtractor: (doc: any) => doc.id,
  rewriter: new LLMRewriter(safeProvider),  // if OpenAI is down → silently uses Ollama
})
```

### Level 2 — AgentEngine graceful degradation (engine layer)

All `AgentEngine` AI components are optional. When absent, the engine falls back automatically:

| Missing component | Behavior |
|------------------|----------|
| No `classifier` | All queries route to `'keyword'` intent — $0, pure BM25 |
| No `rewriter` | Keyword search runs on raw query directly — $0 |
| No `vectorStore` | `'semantic'` intent falls back to keyword search — $0 |
| No `decomposer` | `'aggregate'` intent falls back to keyword search — $0 |

```typescript
// Minimal — zero AI cost, pure routing
const agentEngine = new AgentEngine({
  keywordEngine,
  scanEngine,
  idExtractor: (doc: any) => doc.id,
  // No classifier, no rewriter, no vectorStore
  // → behaves exactly like KeywordEngine but returns stream: 3 metadata
})

// Gradual upgrade — add components one at a time
const agentEngine = new AgentEngine({
  keywordEngine,
  scanEngine,
  idExtractor: (doc: any) => doc.id,
  rewriter: new LLMRewriter(new OllamaProvider()),  // Step 1: add free query expansion
  // vectorStore: ...,                              // Step 2: add semantic when needed
  // classifier: new QueryClassifier(),             // Step 3: add smart routing
})
```

---

## QueryClassifier — Zero Cost Routing Table

The classifier is purely rule-based — no LLM, no API call:

| User says... | Detected `IntentType` | Routes to | Cost |
|-------------|----------------------|-----------|------|
| "react developer" | `keyword` | KeywordEngine | $0 |
| "salary > 2000" | `filter` | ScanEngine | $0 |
| "documents about microservices" | `semantic` | VectorStore → fallback to Keyword | $0 |
| "joined last 30 days" | `temporal` | ScanEngine RangeScanner | $0 |
| "how many engineers in Hanoi" | `aggregate` | LLM decompose | cheap |
| (low confidence) | `unclear` | LLMRewriter → Keyword | cheap |

```typescript
import { AgentEngine, OllamaProvider, LLMRewriter } from '@kevinsearch/agent'
import { QueryClassifier } from '@kevinsearch/agent/understanding'  // if exported separately

// Or pass classifier to AgentEngine options:
const agentEngine = new AgentEngine({
  keywordEngine,
  scanEngine,
  idExtractor: (doc: any) => doc.id,
  classifier: new QueryClassifier(),
  rewriter: new LLMRewriter(new OllamaProvider()),
})
```

---

## API Reference

### `new AgentEngine(options)`

| Option | Type | Required | Description |
|--------|------|----------|-------------|
| `keywordEngine` | `ISearchEngine<T>` | ✅ | Stream 1 engine for keyword/filter/temporal routing |
| `scanEngine` | `ISearchEngine<T>` | ✅ | Stream 2 engine for structural scan routing |
| `idExtractor` | `(doc: T) => string` | ✅ | Extracts stable unique ID from document |
| `classifier` | `QueryClassifier` | optional | Routes by intent — omit to always use keyword |
| `rewriter` | `LLMRewriter` | optional | Expands query via LLM before keyword search |
| `vectorStore` | `VectorStore` | optional | Enables semantic/vector search path |
| `embeddingGenerator` | `EmbeddingGenerator` | optional | Generates embeddings for vector store |
| `hybridScorer` | `HybridScorer<T>` | optional | Merges keyword + vector results via RRF |
| `decomposer` | `TaskDecomposer` | optional | Decomposes aggregate queries |
| `systemPrompt` | `string` | optional | Injected into rewriter + decomposer |

### `new OllamaProvider(options?)`

| Option | Default | Description |
|--------|---------|-------------|
| `baseUrl` | `'http://localhost:11434'` | Ollama server URL |
| `modelName` | `'llama3'` | Model name as recognised by Ollama |

### `new LLMRewriter(provider, options?)`

| Parameter | Description |
|-----------|-------------|
| `provider` | Any `ILLMProvider` — `OllamaProvider`, `FallbackChain`, or custom |
| `options.systemPrompt` | Optional domain system prompt injected before user query |

### `new FallbackChain(providers)`

Wraps `ILLMProvider[]` — tries each in order, falls through silently on error. Itself implements `ILLMProvider` (drop-in swap). Throws `SearchError('PROVIDER_NOT_CONFIGURED')` if array is empty.

---

## Named Exports

```typescript
// Engine
export { AgentEngine }
export type { AgentEngineOptions }

// Providers
export { OllamaProvider, TransformersJSProvider }
export type { OllamaProviderOptions, TransformersJSProviderOptions }

// Safeguards
export { FallbackChain, RateLimiter, ResponseCache }
export type { RateLimiterOptions, ResponseCacheOptions }

// Vector
export { EmbeddingGenerator, VectorStore, HybridScorer }
export type { EmbeddingGeneratorOptions, VectorSearchResult, HybridScorerOptions }
```

---

## License

[Business Source License 1.1 (BUSL-1.1)](../../LICENSE)
