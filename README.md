# @kevinsearch

> Modular TypeScript search library — from 100 records to 100 million, zero cost by default.

[![License: BUSL-1.1](https://img.shields.io/badge/license-BUSL--1.1-blue.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue)](https://www.typescriptlang.org/)
[![pnpm](https://img.shields.io/badge/pnpm-workspace-orange)](https://pnpm.io/)

---

## Three Streams

| Stream | Package | Technology | Cost |
|--------|---------|-----------|------|
| 1 — Keyword | `@kevinsearch/keyword` | BM25 inverted index, fully offline | **Always free** |
| 2 — Scan | `@kevinsearch/scan` | Pattern/structural, scans live data, no pre-indexing | **Always free** |
| 3 — Agent | `@kevinsearch/agent` | Embeddings + LLM, understands intent | Free by default (local Ollama); paid providers opt-in |

Every component is independently swappable. Start free → upgrade per component as you go.

---

## Install

```bash
# Minimal keyword search
npm install @kevinsearch/core @kevinsearch/keyword @kevinsearch/adapter-memory

# Add pattern scanning
npm install @kevinsearch/scan

# Add AI-powered intent search (opt-in)
npm install @kevinsearch/agent

# React hooks + components
npm install @kevinsearch/react
```

---

## Quickstart — 60-second example

```typescript
import { KeywordEngine } from '@kevinsearch/keyword'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'

const adapter = new InMemoryAdapter()
const engine = new KeywordEngine(
  {
    title: { type: 'text', boost: 3, searchable: true },
    body:  { type: 'text', searchable: true },
  },
  adapter,
)

await engine.index([
  { id: '1', title: 'React Developer', body: 'Looking for 3+ years of React experience' },
  { id: '2', title: 'Node.js Engineer', body: 'Backend role with Node.js and PostgreSQL' },
  { id: '3', title: 'Full-Stack Developer', body: 'React and Node.js required' },
])

const result = await engine.search('react developer')
console.log(result.hits[0].doc.title)     // → 'React Developer'
console.log(result.metadata.took)         // → e.g. 2  (ms)
```

---

## Scale Guide

| Records | Adapter | Command |
|---------|---------|---------|
| 0 – 50K | `@kevinsearch/adapter-memory` | `npm install @kevinsearch/adapter-memory` |
| 50K – 300K | `@kevinsearch/adapter-sqlite` + snapshot | `npm install @kevinsearch/adapter-sqlite` |
| 300K – 100M | `@kevinsearch/adapter-postgres` | `npm install @kevinsearch/adapter-postgres` |
| 100M+ | Elasticsearch / Meilisearch | External service |
| AI vectors | `@kevinsearch/adapter-postgres` (pgvector) | Phase 3+ |

---

## Packages

| Package | Version | Description |
|---------|---------|-------------|
| [`@kevinsearch/core`](./packages/core/) | `0.1.0` | Interfaces + pipeline contracts. Zero runtime deps. |
| [`@kevinsearch/keyword`](./packages/keyword/) | `0.1.0` | Stream 1: BM25 keyword search engine. |
| [`@kevinsearch/scan`](./packages/scan/) | `0.1.0` | Stream 2: Pattern/structural scanner. |
| [`@kevinsearch/agent`](./packages/agent/) | `0.1.0` | Stream 3: AI-powered semantic search. |
| [`@kevinsearch/adapter-memory`](./packages/adapters/memory/) | `0.1.0` | In-memory storage (dev / small datasets). |
| [`@kevinsearch/adapter-sqlite`](./packages/adapters/sqlite/) | `0.1.0` | SQLite storage with hot snapshot. |
| [`@kevinsearch/adapter-postgres`](./packages/adapters/postgres/) | `0.1.0` | PostgreSQL + pgvector storage. |
| [`@kevinsearch/react`](./packages/react/) | `0.1.0` | React hooks and headless components. |
| [`@kevinsearch/types`](./packages/types/) | `0.1.0` | Shared TypeScript types. |

---

## Design Principles

**P1 — Zero cost by default.** Streams 1+2 make no external API calls. Stream 3 defaults to local Ollama/Transformers.js.

**P2 — Gradual upgrade.** Swap any Stream 3 component independently: local → Claude Opus / GPT-4 one piece at a time.

**P3 — Modular isolation.** Each package depends only on `@kevinsearch/core`. No inter-package coupling (except `agent` which treats `keyword` + `scan` as optional peer deps via tool registry).

**P4 — Interface stability.** `ISearchEngine`, `IQuery`, `IResult` are backward-compatible. A breaking change = semver MAJOR.

**P5 — Algorithm correctness.** BM25 implements Robertson et al. (1994) exactly, including the IDF floor guard. All source papers cited in code comments.

---

## Development

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run all tests
pnpm test

# Start playground
pnpm dev
```

Requires **Node.js ≥ 18** and **pnpm ≥ 8**.

---

## License

[Business Source License 1.1 (BUSL-1.1)](./LICENSE) — free for internal, non-production, and non-competitive use. Converts to Apache 2.0 on Change Date 2030. See [DISTRIBUTION_GUIDE.md](./DISTRIBUTION_GUIDE.md) for full usage rules.
