# Hướng dẫn tích hợp @kevinsearch vào Backend mới (Full Source Code)

> **Tài liệu dành cho:** Backend Developer mới, sử dụng **toàn bộ source code của @kevinsearch** (không phải cài từ npm).  
> Cập nhật: 2026-03-17 | Node.js >= 20 | pnpm >= 9

---

## Mục lục

1. [Tư duy cốt lõi — Đọc trước khi code](#1-tư-duy-cốt-lõi--đọc-trước-khi-code)
2. [Kiến trúc tổng quan](#2-kiến-trúc-tổng-quan)
3. [Thiết lập môi trường](#3-thiết-lập-môi-trường)
4. [Cấu trúc thư mục](#4-cấu-trúc-thư-mục-sau-khi-tích-hợp)
5. [Bước 1 — Khai báo Schema](#5-bước-1--khai-báo-schema)
6. [Bước 2 — Khởi tạo Engine và Adapter](#6-bước-2--khởi-tạo-engine--adapter)
7. [Bước 3 — Boot Sequence](#7-bước-3--boot-sequence)
8. [Bước 4 — Đồng bộ dữ liệu từ Database](#8-bước-4--đồng-bộ-dữ-liệu-từ-database)
9. [Bước 5 — API Endpoints](#9-bước-5--api-endpoints)
10. [Bước 6 — Graceful Shutdown](#10-bước-6--graceful-shutdown)
11. [Bước 7 — Tích hợp AI Agent Search (tùy chọn)](#11-bước-7--tích-hợp-ai-agent-search)
12. [Scale Guide](#12-scale-guide)
13. [Cảnh báo quan trọng](#13-cảnh-báo-quan-trọng)
14. [Docker và Production](#14-docker--production)
15. [Bảng tham chiếu nhanh](#15-bảng-tham-chiếu-nhanh)
16. [FAQ](#16-faq)

---

## 1. Tư duy cốt lõi — Đọc trước khi code

### @kevinsearch KHÔNG phải Elasticsearch

Đây là **Embedded Library** — cùng paradigm với SQLite. Import vào process Node.js, gọi hàm, kết quả trả về tức thì. Không có HTTP overhead, không có cluster, không có port riêng.

```
Elasticsearch:  App -> HTTP -> :9200 -> Cluster -> Shard -> Result (network hop mỗi query)
@kevinsearch:   App -> function call -> InvertedIndex in RAM -> Result (sub-millisecond)
```

### 3 Streams — 3 cách tìm kiếm

| Stream | Package | Cách hoạt động | Chi phí |
|--------|---------|----------------|---------|
| **1 — Keyword** | `@kevinsearch/keyword` | BM25 inverted index, xây offline, query realtime | **Luôn miễn phí** |
| **2 — Scan** | `@kevinsearch/scan` | Quét live data không cần index, filter logic | **Luôn miễn phí** |
| **3 — Agent** | `@kevinsearch/agent` | AI embeddings + LLM, hiểu ý nghĩa query | Mặc định miễn phí (Ollama local) |

### 5 Nguyên tắc thiết kế

- **P1 — Zero cost by default:** Stream 1+2 không gọi API bên ngoài. Stream 3 mặc định dùng Ollama local.
- **P2 — Gradual upgrade:** Từng thành phần AI swappable độc lập: local -> Claude / GPT-4 từng thứ một.
- **P3 — Modular isolation:** Mỗi package chỉ phụ thuộc `core`. Packages không import lẫn nhau.
- **P4 — Interface stability:** `ISearchEngine`, `IQuery`, `IResult` backward-compatible.
- **P5 — Algorithm correctness:** BM25 implement đúng paper gốc (Robertson et al., 1994).

---

## 2. Kiến trúc tổng quan

### Dependency Graph

```
@kevinsearch/core          <-- ZERO runtime deps. Interfaces + pipeline only.
       |
       |-- @kevinsearch/keyword    <-- Stream 1. BM25 + inverted index.
       |-- @kevinsearch/scan       <-- Stream 2. Pattern/structural scan.
       |-- @kevinsearch/agent      <-- Stream 3. AI orchestrator (optional peer: keyword + scan).
       |
       |-- @kevinsearch/adapter-memory    <-- In-memory Map (dev, < 50K docs).
       |-- @kevinsearch/adapter-sqlite    <-- SQLite file (prod, < 1M docs).
       +-- @kevinsearch/adapter-postgres  <-- PostgreSQL + JSONB (prod, < 100M docs).
```

### Luồng dữ liệu khi search (Stream 1 — Keyword)

```
User query  ->  KeywordEngine.search(query)
                    |
                    |-- QueryParser   -> parse thanh AST (simple | boolean | phrase | wildcard)
                    |-- InvertedIndex -> lookup candidates tu inverted index
                    |-- BM25Scorer    -> tinh relevance score cho moi candidate
                    |-- Ranker        -> FieldBooster (boost title > body) + RecencyBooster
                    |-- FacetAggregator -> dem facet counts
                    |-- Paginator     -> cat trang
                    +-- Highlighter   -> danh dau <mark>matched term</mark>
                    |
                    +-- IResult<T>    -> tra ve cho caller
```

### Luồng dữ liệu khi scan (Stream 2 — Scan)

```
User filters ->  ScanEngine.search({ filters: [...] })
                    |
                    |-- Adapter.cursor(500)   -> batch 500 docs tu disk/DB
                    |-- FilterClause -> IScanner pipeline (per-doc evaluation)
                    |   |-- ValueScanner, RangeOpScanner, InScanner, RegexMatcher...
                    |   +-- GroupScanner (AND/OR/NOT nesting)
                    |-- matches[] accumulate (safety cap: 10,000 default)
                    +-- Paginator -> IResult<T>
```

---

## 3. Thiết lập môi trường

### Yêu cầu hệ thống

- **Node.js** >= 20
- **pnpm** >= 9 (bắt buộc — project dùng pnpm workspaces)
- **Python + C++ toolchain** (chỉ nếu dùng SQLiteAdapter — cần build `better-sqlite3` native addon)

### Cách A: Monorepo chung (khuyến nghị)

Đặt source @kevinsearch và backend app trong cùng 1 monorepo:

```
my-project/                     <-- Root monorepo
|-- pnpm-workspace.yaml
|-- package.json
|-- tsconfig.base.json
|-- turbo.json
|
|-- apps/
|   +-- my-backend/             <-- Backend moi cua ban
|       |-- package.json
|       |-- tsconfig.json
|       +-- src/
|           |-- server.ts
|           |-- search/
|           |   |-- engine.ts
|           |   +-- sync.ts
|           +-- controllers/
|               +-- search.ts
|
+-- packages/                   <-- Copy NGUYEN XI tu @kevinsearch
    |-- core/
    |-- keyword/
    |-- scan/
    |-- agent/
    |-- types/
    +-- adapters/
        |-- memory/
        |-- sqlite/
        +-- postgres/
```

File `pnpm-workspace.yaml` o root:

```yaml
packages:
  - "packages/*"
  - "packages/adapters/*"
  - "apps/*"
```

### Cách B: Nested source (source kevinsearch nam trong subfolder)

```
my-backend/
|-- pnpm-workspace.yaml
|-- package.json
|-- kgen-search/                <-- Copy NGUYEN XI folder packages/ vao day
|   |-- core/
|   |-- keyword/
|   |-- scan/
|   |-- agent/
|   +-- adapters/
|       |-- memory/
|       |-- sqlite/
|       +-- postgres/
+-- src/
    +-- ...
```

File `pnpm-workspace.yaml`:

```yaml
packages:
  - "kgen-search/*"
  - "kgen-search/adapters/*"
```

### Cau hinh package.json cho backend app

```json
{
  "name": "my-backend",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsc",
    "start": "node dist/server.js",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@kevinsearch/core":            "workspace:*",
    "@kevinsearch/keyword":         "workspace:*",
    "@kevinsearch/scan":            "workspace:*",
    "@kevinsearch/adapter-memory":  "workspace:*",
    "@kevinsearch/adapter-sqlite":  "workspace:*",
    "express": "^5.0.0"
  },
  "devDependencies": {
    "@types/express": "^5.0.0",
    "@types/node": "^20.0.0",
    "tsx": "^4.0.0",
    "typescript": "^5.0.0"
  }
}
```

> **Luu y:** `"workspace:*"` nghia la pnpm tu link den source code local trong monorepo. Khong can publish len npm.

### Cau hinh TypeScript

File `tsconfig.json` cua backend app:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src"]
}
```

Neu monorepo root chua co `tsconfig.base.json`, copy tu @kevinsearch source:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
    "strict": true,
    "exactOptionalPropertyTypes": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "esModuleInterop": false,
    "skipLibCheck": true,
    "isolatedModules": true
  }
}
```

### Cau hinh Turborepo (tuy chon nhung khuyen nghi)

File `turbo.json` o root:

```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "typecheck": {
      "dependsOn": ["^build"]
    }
  }
}
```

### Install va Build lan dau

```bash
# Tu root monorepo
pnpm install

# Build tat ca @kevinsearch packages (theo dung thu tu dependency)
pnpm build

# Verify: test tat ca
pnpm test
```

> **Build order** (Turborepo tu quan ly): `core` -> `keyword` / `scan` / `adapters/*` -> `agent` -> `react`

---

## 4. Cấu trúc thư mục sau khi tích hợp

Cau truc goi y cho backend app cua ban:

```
apps/my-backend/src/
|-- server.ts                    <-- Express app entry point
|-- search/
|   |-- engine.ts                <-- Schema + Engine + Adapter khoi tao
|   |-- sync.ts                  <-- Dong bo data tu DB -> search engine
|   +-- types.ts                 <-- Interface cho indexed document
|-- controllers/
|   +-- search.ts                <-- API routes cho search
+-- ...                          <-- Phan con lai cua backend (auth, DB, v.v.)
```

---

## 5. Bước 1 — Khai báo Schema

### Nguyen tac anh xa tu Database Model sang ISchemaMap

`ISchemaMap` la ban do mo ta tat ca fields trong document ban muon search/filter.

| Loai field | Anh xa sang FieldSchema | Muc dich |
|-----------|------------------------|----------|
| Text dung de full-text search | `{ type: 'text', searchable: true, boost: N }` | Dua vao BM25 inverted index |
| Text dung chi de filter | `{ type: 'text', searchable: false, filterable: true }` | Filter eq/in/contains |
| Number | `{ type: 'number', filterable: true }` | Filter range (gte/lte) |
| Boolean | `{ type: 'boolean', filterable: true }` | Filter eq |
| Date (string ISO) | `{ type: 'text', searchable: false, filterable: true }` | Dung cho RecencyBooster |
| Array (string[]) | **KHONG map truc tiep** | Phai tao derived field (xem ben duoi) |

### Quy tac quan trong: Array fields

`KeywordEngine` chi xu ly `string`. Neu model co `skills: string[]`, ban **phai** tao derived field:

```typescript
// Truoc khi index
skillsText: skills.join(' ')  // "React TypeScript Node.js"
```

### Vi du cu the: He thong quan ly san pham

```typescript
// src/search/types.ts

// Model goc tu database
export interface Product {
  id: string
  name: string
  description: string
  category: string
  tags: string[]
  price: number
  stock: number
  active: boolean
  createdAt: string  // ISO 8601
}

// Indexed document = Model goc + derived fields
export type IndexedProduct = Product & {
  tagsText: string   // tags.join(' ')
}
```

```typescript
// src/search/engine.ts
import type { ISchemaMap } from '@kevinsearch/core'

export const PRODUCT_SCHEMA: ISchemaMap = {
  // -- Text fields (BM25 searchable) --
  id:          { type: 'text',    searchable: false },
  name:        { type: 'text',    searchable: true,  boost: 4 },   // ten san pham = highest relevance
  description: { type: 'text',    searchable: true,  boost: 1 },   // mo ta dai, boost thap
  tagsText:    { type: 'text',    searchable: true,  boost: 2 },   // tags gop lai
  category:    { type: 'text',    searchable: true,  boost: 2, filterable: true },

  // -- Numeric fields (filter-only) --
  price:       { type: 'number',  searchable: false, filterable: true },
  stock:       { type: 'number',  searchable: false, filterable: true },

  // -- Boolean field --
  active:      { type: 'boolean', searchable: false, filterable: true },

  // -- Date field (dung cho RecencyBooster) --
  createdAt:   { type: 'text',    searchable: false, filterable: true },
}
```

### Boost hoat dong the nao?

`boost: N` nhan he so N vao BM25 score cua field do. Vi du:
- Tu "laptop" xuat hien trong `name` (boost: 4) -> score x 4
- Tu "laptop" xuat hien trong `description` (boost: 1) -> score x 1
- **Ket qua:** Documents co "laptop" o ten se xep tren.

---

## 6. Bước 2 — Khởi tạo Engine & Adapter

### Chon Adapter theo quy mo

| Records | Adapter | Import |
|---------|---------|--------|
| 0 - 50K (dev/test/small app) | `InMemoryAdapter` | `@kevinsearch/adapter-memory` |
| 10K - 1M (production) | `SQLiteAdapter` | `@kevinsearch/adapter-sqlite` |
| 1M - 100M (large-scale) | `PostgresAdapter` | `@kevinsearch/adapter-postgres` |

### Vi du: Dung SQLiteAdapter (pho bien nhat cho production vua)

```typescript
// src/search/engine.ts
import { KeywordEngine } from '@kevinsearch/keyword'
import { ScanEngine }    from '@kevinsearch/scan'
import { SQLiteAdapter }  from '@kevinsearch/adapter-sqlite'
import { existsSync, mkdirSync } from 'node:fs'
import { join }           from 'node:path'
import { PRODUCT_SCHEMA } from './types.js'
import type { IndexedProduct } from './types.js'

// --- Paths ---
const DATA_DIR  = join(process.cwd(), 'data')
const DB_PATH   = join(DATA_DIR, 'products.db')
const SNAP_PATH = join(DATA_DIR, 'products-snapshot.ndjson')

mkdirSync(DATA_DIR, { recursive: true })

// --- Adapter: SQLite persistent storage ---
export const adapter = new SQLiteAdapter<IndexedProduct>(DB_PATH)

// --- RecencyBooster: decay config ---
// Muc tieu: Document 6 thang giu 80% score
// 0.80 = e^(-lambda * 180) -> lambda = ln(1.25) / 180 ~ 0.001240
const DECAY_LAMBDA = Math.log(1.25) / 180

// --- KeywordEngine: Stream 1 ---
export const keywordEngine = new KeywordEngine<IndexedProduct>(
  PRODUCT_SCHEMA,
  adapter,
  {
    facetFields:   ['category'],       // facet counts trong moi search result
    recencyField:  'createdAt',        // field dung cho RecencyBooster
    recencyLambda: DECAY_LAMBDA,       // decay rate
  },
)

// --- ScanEngine: Stream 2 ---
export const scanEngine = new ScanEngine<IndexedProduct>(adapter)
```

### Vi du: Dung InMemoryAdapter (dev/testing/nho)

```typescript
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'

const adapter = new InMemoryAdapter<IndexedProduct>()
const keywordEngine = new KeywordEngine<IndexedProduct>(PRODUCT_SCHEMA, adapter)
const scanEngine = new ScanEngine<IndexedProduct>(adapter)
```

### Vi du: Dung PostgresAdapter (large-scale)

```typescript
import { Pool } from 'pg'
import { PostgresAdapter } from '@kevinsearch/adapter-postgres'

const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const adapter = new PostgresAdapter<IndexedProduct>({ pool })

// Phai goi 1 lan khi startup — tao table neu chua co
await adapter.ensureTable()

const keywordEngine = new KeywordEngine<IndexedProduct>(PRODUCT_SCHEMA, adapter)
const scanEngine = new ScanEngine<IndexedProduct>(adapter)
```

> **Switch adapter khong can doi code khac.** Tat ca adapter implement cung `IDataSource<T>`.

---

## 7. Bước 3 — Boot Sequence

Khi server khoi dong, engine can duoc "warm up" — load index vao RAM. Thu tu uu tien:

1. **Thu load snapshot** (file NDJSON tu lan shutdown truoc) -> nhanh nhat (< 1 giay)
2. **Neu khong co snapshot** -> doc data tu DB -> build index -> save snapshot cho lan sau

```typescript
// src/search/engine.ts (tiep theo)
import { existsSync } from 'node:fs'

export type EngineStatus = 'warming_up' | 'ready' | 'error'
export let engineStatus: EngineStatus = 'warming_up'
export let engineError: string | null = null

export async function bootEngine(docs: IndexedProduct[]): Promise<void> {
  try {
    // Uu tien 1: Load tu snapshot (sub-second cold start)
    if (existsSync(SNAP_PATH)) {
      try {
        await keywordEngine.loadSnapshot(SNAP_PATH)
        engineStatus = 'ready'
        console.log('[search] Snapshot loaded — engine ready')
        return
      } catch {
        console.warn('[search] Snapshot stale/corrupt — rebuilding')
      }
    }

    // Uu tien 2: Build index tu data
    await adapter.insert(docs)
    await keywordEngine.index(docs)
    await keywordEngine.saveSnapshot(SNAP_PATH)
    engineStatus = 'ready'
    console.log('[search] Index built + snapshot saved')
  } catch (err) {
    engineStatus = 'error'
    engineError = (err as Error).message
    console.error('[search] Boot failed:', engineError)
  }
}
```

### Tai sao can snapshot?

| Khong co snapshot | Co snapshot |
|-------------------|-------------|
| Moi lan restart: doc toan bo DB -> tokenize -> build inverted index | Load file NDJSON -> deserialize |
| 50K docs ~ 5-10 giay cold start | 50K docs < 1 giay |
| Trong thoi gian build, API tra 503 | Gan nhu instant ready |

---

## 8. Bước 4 — Đồng bộ dữ liệu từ Database

### Full Reindex (lan dau / rebuild)

```typescript
// src/search/sync.ts
import { keywordEngine, adapter } from './engine.js'
import type { IndexedProduct, Product } from './types.js'

// --- Transform: DB model -> Indexed document ---
function toIndexedProduct(raw: Product): IndexedProduct {
  return {
    ...raw,
    tagsText: raw.tags.join(' '),  // derived field cho KeywordEngine
  }
}

// --- Full reindex tu DB ---
// Goi khi: first boot, snapshot corrupt, admin action "rebuild"
export async function fullReindex(
  fetchAllProducts: () => Promise<Product[]>,
): Promise<void> {
  await keywordEngine.clear()

  const rawProducts = await fetchAllProducts()
  const docs = rawProducts.map(toIndexedProduct)

  await keywordEngine.index(docs)
  console.log(`[sync] Full reindex complete: ${docs.length} docs`)
}

// --- Incremental sync (1 document) ---
// Goi khi: product created/updated (webhook, event, CRUD handler)
// index() la idempotent: re-index cung ID se REPLACE, khong duplicate.
export async function syncOne(product: Product): Promise<void> {
  await keywordEngine.index([toIndexedProduct(product)])
}

// --- Batch sync ---
// Goi khi: bulk import
export async function syncBatch(products: Product[]): Promise<void> {
  const docs = products.map(toIndexedProduct)
  await keywordEngine.index(docs)
}

// --- Delete ---
// Xoa document khoi adapter storage.
// Luu y: KeywordEngine inverted index can full reindex de xoa hoan toan.
// Workaround: danh dau status = 'deleted' va filter o query time.
export async function removeOne(productId: string): Promise<void> {
  await adapter.delete([productId])
}
```

### Tich hop voi ORM cu the

**Prisma:**

```typescript
import { prisma } from './db/prisma.js'

async function fetchAllProducts(): Promise<Product[]> {
  return prisma.product.findMany()
}

// Incremental: goi sau moi create/update
app.post('/api/products', async (req, res) => {
  const product = await prisma.product.create({ data: req.body })
  await syncOne(product)  // <-- cap nhat search index
  res.json(product)
})
```

**TypeORM / Knex / raw SQL:** Tuong tu — chi can truyen dung interface `Product` vao `toIndexedProduct()`.

---

## 9. Bước 5 — API Endpoints

### Middleware: Guard engine readiness

```typescript
// src/controllers/search.ts
import { Router } from 'express'
import type { Request, Response } from 'express'
import type { FilterClause } from '@kevinsearch/core'
import { keywordEngine, scanEngine, engineStatus } from '../search/engine.js'

export const searchRouter = Router()

function guardReady(_req: Request, res: Response, next: () => void): void {
  if (engineStatus !== 'ready') {
    res.status(503).json({
      error: 'Search engine warming up. Retry in a moment.',
    })
    return
  }
  next()
}
```

### GET /api/search — Full-text keyword search (Stream 1)

```typescript
searchRouter.get('/', guardReady, async (req: Request, res: Response) => {
  const {
    q        = '',
    page     = '0',
    size     = '20',
    minPrice,
    maxPrice,
    category,
    active,
  } = req.query as Record<string, string | undefined>

  // Input validation
  const pageNum = Math.max(0, parseInt(page) || 0)
  const sizeNum = Math.min(100, Math.max(1, parseInt(size) || 20))

  // Build FilterClause AST (chi them filter neu param duoc truyen)
  const filterLeaves: FilterClause[] = []

  if (minPrice !== undefined) {
    filterLeaves.push({
      type: 'leaf', field: 'price', operator: 'gte', value: Number(minPrice),
    })
  }
  if (maxPrice !== undefined) {
    filterLeaves.push({
      type: 'leaf', field: 'price', operator: 'lte', value: Number(maxPrice),
    })
  }
  if (category !== undefined) {
    filterLeaves.push({
      type: 'leaf', field: 'category', operator: 'eq', value: category,
    })
  }
  if (active !== undefined) {
    filterLeaves.push({
      type: 'leaf', field: 'active', operator: 'eq', value: active === 'true',
    })
  }

  // Gop thanh AND group
  const filters: FilterClause[] | undefined =
    filterLeaves.length === 0 ? undefined :
    filterLeaves.length === 1 ? filterLeaves :
    [{ type: 'and', children: filterLeaves }]

  try {
    const result = await keywordEngine.search({
      raw: q,
      ...(filters ? { filters } : {}),
      pagination: { type: 'offset', page: pageNum, size: sizeNum },
      options: {
        highlight: true,  // tra ve <mark>matched</mark> trong highlights
        fuzzy: false,     // true neu muon typo tolerance
      },
    })

    res.json({
      hits:   result.hits,
      total:  result.total,
      page:   pageNum,
      size:   sizeNum,
      facets: result.facets,
      took:   result.metadata.took,
    })
  } catch (err) {
    console.error('[search] Error:', err)
    res.status(500).json({ error: 'Internal search error' })
  }
})
```

**Vi du goi API:**

```
GET /api/search?q=laptop+gaming&minPrice=500&maxPrice=2000&category=Electronics
```

**Response mau:**

```json
{
  "hits": [
    {
      "doc": { "id": "1", "name": "Gaming Laptop Pro", "price": 1299 },
      "score": 12.45,
      "highlights": {
        "name": ["<mark>Gaming</mark> <mark>Laptop</mark> Pro"]
      }
    }
  ],
  "total": 42,
  "page": 0,
  "size": 20,
  "facets": { "category": [{ "value": "Electronics", "count": 42 }] },
  "took": 3
}
```

### POST /api/scan — Filter/structural search (Stream 2)

```typescript
searchRouter.post('/scan', guardReady, async (req: Request, res: Response) => {
  const body = req.body as {
    filters?: FilterClause[]
    page?: number
    size?: number
  }

  if (!Array.isArray(body.filters) || body.filters.length === 0) {
    res.status(400).json({ error: '"filters" array is required.' })
    return
  }

  const pageNum = Math.max(0, body.page ?? 0)
  const sizeNum = Math.min(100, Math.max(1, body.size ?? 50))

  try {
    const result = await scanEngine.search({
      raw: '',
      filters: body.filters,
      pagination: { type: 'offset', page: pageNum, size: sizeNum },
    })

    res.json({
      hits:  result.hits,
      total: result.total,
      page:  pageNum,
      size:  sizeNum,
      took:  result.metadata.took,
      ...(result.metadata.matchesCapped
        ? { warning: 'Result set was capped at maxMatches limit.' }
        : {}),
    })
  } catch (err) {
    console.error('[scan] Error:', err)
    res.status(500).json({ error: 'Internal scan error' })
  }
})
```

**Vi du goi API:**

```json
{
  "filters": [
    {
      "type": "and",
      "children": [
        { "type": "leaf", "field": "price", "operator": "gte", "value": 100 },
        { "type": "leaf", "field": "price", "operator": "lte", "value": 500 },
        { "type": "leaf", "field": "active", "operator": "eq", "value": true }
      ]
    }
  ],
  "page": 0,
  "size": 20
}
```

### GET /api/health — Health check

```typescript
app.get('/api/health', (_req, res) => {
  res.json({
    status: engineStatus,
    memUsageMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
    ...(engineError ? { error: engineError } : {}),
  })
})
```

### Dang ky routes vao Express

```typescript
// src/server.ts
import express from 'express'
import { searchRouter } from './controllers/search.js'
import { bootEngine, shutdownEngine } from './search/engine.js'

const app = express()
app.use(express.json())
app.use('/api/search', searchRouter)

const PORT = 3001
const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
})

// Boot search engine sau khi server listen
void (async () => {
  const allProducts = await fetchAllProductsFromDB()
  await bootEngine(allProducts.map(toIndexedProduct))
})()
```

---

## 10. Bước 6 — Graceful Shutdown

**Bat buoc** — neu khong save snapshot, lan restart tiep theo phai rebuild index tu dau.

```typescript
// src/search/engine.ts (them vao)
export async function shutdownEngine(): Promise<void> {
  try {
    if (engineStatus === 'ready') {
      await keywordEngine.saveSnapshot(SNAP_PATH)
      console.log('[search] Snapshot saved')
    }
    // Neu dung SQLiteAdapter:
    adapter.close()
    // Neu dung PostgresAdapter:
    // await adapter.close()
  } catch {
    console.warn('[search] Snapshot save failed — next boot will rebuild')
  }
}
```

```typescript
// src/server.ts (them vao)
const MAX_SHUTDOWN_MS = 10_000

async function shutdown(signal: string): Promise<void> {
  console.log(`[shutdown] ${signal} received`)
  server.close()

  const timer = setTimeout(() => process.exit(1), MAX_SHUTDOWN_MS)
  timer.unref()

  await shutdownEngine()
  clearTimeout(timer)
  process.exit(0)
}

process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT',  () => void shutdown('SIGINT'))
```

---

## 11. Bước 7 — Tích hợp AI Agent Search (tùy chọn)

> **Dieu kien:** Can Ollama chay local (`brew install ollama && ollama serve && ollama pull llama3`) hoac API key cho cloud provider.

```typescript
import {
  AgentEngine,
  OllamaProvider,
  LLMRewriter,
} from '@kevinsearch/agent'

const agentEngine = new AgentEngine<IndexedProduct>({
  keywordEngine,
  scanEngine,
  idExtractor: (doc) => doc.id,
  rewriter: new LLMRewriter(
    new OllamaProvider(),  // mien phi — local
  ),
})

// Agent tu classify query intent va route toi keyword/scan/vector phu hop
const result = await agentEngine.search('affordable gaming laptops under 1000')
// result.metadata.stream === 3
```

### Cost model

| Component | Cach mac dinh | Tra phi (opt-in) |
|-----------|---------------|-------------------|
| QueryClassifier | Pure regex — $0 | — |
| LLMRewriter | Ollama local — $0 | OpenAI / Claude / Gemini |
| EmbeddingGenerator | @xenova/transformers — $0 | OpenAI / Cohere |
| Vector search | Brute-force cosine — $0 | pgvector / Pinecone |

### Swap sang cloud provider

```typescript
// Chi doi 1 dong — khong doi gi khac
const rewriter = new LLMRewriter(
  new OllamaProvider()                                  // <-- free
  // new MyOpenAIProvider(process.env.OPENAI_API_KEY!)  // <-- swap sang cloud
)
```

### Tu viet custom LLM provider (vi du OpenAI)

```typescript
import type {
  ILLMProvider,
  LLMMessage,
  LLMOptions,
  FunctionCallResult,
  Tool,
} from '@kevinsearch/core'

class OpenAIProvider implements ILLMProvider {
  readonly provider = 'openai' as const
  readonly modelName = 'gpt-4o-mini'

  constructor(private readonly apiKey: string) {}

  async complete(
    messages: LLMMessage[],
    opts?: LLMOptions,
  ): Promise<string> {
    const res = await fetch(
      'https://api.openai.com/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.modelName,
          messages,
          max_tokens: opts?.maxTokens ?? 256,
          temperature: opts?.temperature ?? 0.2,
        }),
      },
    )
    const data = (await res.json()) as {
      choices: Array<{ message: { content: string } }>
    }
    return data.choices[0]?.message.content ?? ''
  }

  async *stream(
    messages: LLMMessage[],
    opts?: LLMOptions,
  ): AsyncIterable<string> {
    yield await this.complete(messages, opts)
  }

  async functionCall(
    _messages: LLMMessage[],
    _tools: Tool[],
    _opts?: LLMOptions,
  ): Promise<FunctionCallResult> {
    throw new Error('Not implemented')
  }
}
```

---

## 12. Scale Guide

### Bang chon adapter

| Records | Adapter | RAM | Cold start | Ghi chu |
|---------|---------|-----|-----------|---------|
| 0 - 50K | `InMemoryAdapter` | ~50 MB | Phai rebuild moi restart | Dev, test, tools nho |
| 10K - 300K | `SQLiteAdapter` + snapshot | 50-300 MB | < 1s (snapshot) | Production vua |
| 300K - 1M | `SQLiteAdapter` + `--max-old-space-size=2048` | 300MB-1GB | < 2s | Monitor RAM |
| 1M - 100M | `PostgresAdapter` | Tuy | < 5s | Production lon |
| 100M+ | Elasticsearch / Meilisearch | External | External | Ngoai pham vi lib nay |

### Khi nao dung KeywordEngine vs ScanEngine?

| Tinh huong | Dung | Ly do |
|-----------|------|-------|
| User go text tim kiem ("react developer") | `KeywordEngine` | BM25 relevance ranking |
| Filter theo field (`price >= 100`) | `ScanEngine` | Condition-based, khong can index |
| Regex / pattern match | `ScanEngine` | RegexMatcher, GlobMatcher |
| Live data chua index | `ScanEngine` | Khong can goi index() truoc |
| Ket hop ca text + filter | `KeywordEngine` voi `filters` param | BM25 + post-filter |
| Dataset lon, filter phuc tap | `ScanEngine` + cursor streaming | O(1) RAM per batch |

---

## 13. Cảnh báo quan trọng

### RAM — Inverted Index nam hoan toan trong RAM

`KeywordEngine` giu toan bo inverted index trong heap memory. Uoc tinh:

| Records | RAM uoc tinh | Node.js flag goi y |
|---------|-------------|-------------------|
| < 50K | < 50 MB | Default du |
| 50K-200K | 50-300 MB | `--max-old-space-size=1024` |
| 200K-500K | 300MB-1GB | `--max-old-space-size=2048` |
| > 500K | > 1 GB | Can nhac PostgresAdapter + chi dung ScanEngine |

```json
{
  "scripts": {
    "start": "node --max-old-space-size=2048 dist/server.js"
  }
}
```

### Cold Start — Luon save snapshot khi shutdown

Khong co snapshot -> moi restart phai rebuild index. 50K docs = 5-10 giay server tra 503.

### Bao mat

1. **Regex filter (operator: 'regex')**: ScanEngine co ReDoS guard, nhung nen validate regex input tu user.
2. **FilterClause tu client**: Khong de user truyen truc tiep FilterClause JSON ma khong validate. Xay filter o server side tu query params.
3. **PostgresAdapter tableName**: Chi chap nhan `[a-zA-Z_][a-zA-Z0-9_]*` — tu dong guard SQL injection.
4. **Rate limiting**: Them rate limiter cho search endpoint (30 req/min/IP la muc hop ly cho dev).

### ScanEngine matchesCapped

ScanEngine co safety cap mac dinh 10,000 matches. Luon check `result.metadata.matchesCapped`:

```typescript
if (result.metadata.matchesCapped) {
  // result.total = 10,000 (capped), KHONG phai tong that
  // -> them filter chat hon hoac tang maxMatches
}
```

---

## 14. Docker & Production

### Dockerfile co ban

```dockerfile
FROM node:22-alpine AS builder

# Native deps cho better-sqlite3
RUN apk add --no-cache python3 make g++

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/ packages/
COPY apps/my-backend/ apps/my-backend/

RUN corepack enable && pnpm install --frozen-lockfile
RUN pnpm build

FROM node:22-alpine AS runtime
RUN apk add --no-cache libstdc++
WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/*/dist ./packages/
COPY --from=builder /app/apps/my-backend/dist ./dist

ENV NODE_ENV=production
ENV NODE_OPTIONS="--max-old-space-size=2048"

EXPOSE 3001
CMD ["node", "dist/server.js"]
```

### Kubernetes graceful shutdown

```yaml
spec:
  template:
    spec:
      terminationGracePeriodSeconds: 15
      containers:
        - name: my-backend
          livenessProbe:
            httpGet:
              path: /api/health
              port: 3001
          readinessProbe:
            httpGet:
              path: /api/health
              port: 3001
```

### Environment Variables

```bash
# Neu dung PostgresAdapter
DATABASE_URL=postgresql://user:pass@host:5432/dbname

# Neu dung Agent (Ollama)
OLLAMA_HOST=http://localhost:11434

# Node.js
NODE_OPTIONS="--max-old-space-size=2048"
```

---

## 15. Bảng tham chiếu nhanh

### FilterOperator — Tat ca operators

| Operator | Mo ta | Stream 1 | Stream 2 | Vi du value |
|----------|-------|----------|----------|-------------|
| `eq` | Bang | Yes | Yes | `'active'` |
| `neq` | Khong bang | Yes | Yes | `'deleted'` |
| `gt` | Lon hon | No | Yes | `100` |
| `gte` | Lon hon hoac bang | No | Yes | `100` |
| `lt` | Nho hon | No | Yes | `5` |
| `lte` | Nho hon hoac bang | No | Yes | `10` |
| `in` | Nam trong tap | Yes | Yes | `['A', 'B']` |
| `nin` | Khong nam trong tap | Yes | Yes | `['deleted']` |
| `exists` | Field ton tai | No | Yes | *(no value)* |
| `notExists` | Field khong ton tai | No | Yes | *(no value)* |
| `contains` | Chua substring | Yes | Yes | `'Pro'` |
| `startsWith` | Bat dau bang | Yes | Yes | `'PRD-'` |
| `endsWith` | Ket thuc bang | Yes | Yes | `'@gmail.com'` |
| `regex` | Regex match | No | Yes | `'^[A-Z]{3}'` |
| `jsonpath` | JSONPath query | No | Yes | `'$.tags[0]'` |

### Filter AST — Ket hop AND / OR / NOT

```typescript
// (price >= 100 AND price <= 500) AND (category = 'A' OR category = 'B')
const filters: FilterClause[] = [
  {
    type: 'and',
    children: [
      { type: 'leaf', field: 'price', operator: 'gte', value: 100 },
      { type: 'leaf', field: 'price', operator: 'lte', value: 500 },
      {
        type: 'or',
        children: [
          { type: 'leaf', field: 'category', operator: 'eq', value: 'A' },
          { type: 'leaf', field: 'category', operator: 'eq', value: 'B' },
        ],
      },
    ],
  },
]
```

### ISearchEngine — Interface chung

```typescript
interface ISearchEngine<T> {
  index(docs: T[]): Promise<void>                      // Them/cap nhat (idempotent)
  search(req: SearchRequest): Promise<IResult<T>>      // Tim kiem
  clear(): Promise<void>                               // Xoa toan bo index
}
```

### IResult — Response format

```typescript
interface IResult<T> {
  hits: Hit<T>[]         // Ket qua sap xep theo score giam dan
  total: number          // Tong so matching docs
  facets?: FacetMap      // { fieldName: [{ value: 'X', count: 10 }] }
  pagination: Pagination // Echo back pagination strategy da dung
  metadata: {
    stream: 1 | 2 | 3   // Engine nao tra ket qua
    took: number         // Thoi gian search (ms)
    matchesCapped?: boolean  // ScanEngine: true neu hit safety cap
  }
}
```

---

## 16. FAQ

**Q: Co can chay `pnpm build` moi lan sua code khong?**
A: Trong development, `tsx` chay truc tiep `.ts` files. Chi can build khi deploy production hoac khi sua code ben trong `packages/`.

**Q: Su dung ca KeywordEngine va ScanEngine cho cung adapter co duoc khong?**
A: Co. Ca hai co the dung chung 1 adapter instance. KeywordEngine xay inverted index trong RAM, ScanEngine quet data truc tiep tu adapter.

**Q: index() co can goi lai moi lan restart khong?**
A: Neu co snapshot -> `loadSnapshot()` thay the `index()`, nhanh hon nhieu. Neu khong co snapshot -> phai `index()` lai.

**Q: Lam sao biet khi nao nen dung KeywordEngine vs ScanEngine?**
A: User go text tim kiem -> KeywordEngine. Filter theo dieu kien cu the -> ScanEngine. Ca hai -> dung KeywordEngine voi `filters` param, hoac AgentEngine de tu route.

**Q: Co the dung voi framework khac ngoai Express khong?**
A: Co. @kevinsearch la pure library — khong phu thuoc framework. Dung duoc voi Fastify, Koa, Hono, NestJS, hoac bat ky framework nao chay tren Node.js. Chi can goi `engine.search()`.

**Q: Co ho tro tieng Viet khong?**
A: Co. Tokenizer xu ly Unicode-aware, Normalizer strip diacritics ("Phat" -> "phat"). BM25 scoring hoat dong tot voi tieng Viet. Mock data trong playground da bao gom data tieng Viet.

**Q: InvertedIndex co persist xuong disk khong?**
A: Khong truc tiep. InvertedIndex nam trong RAM. Dung `saveSnapshot()` de serialize ra file NDJSON, va `loadSnapshot()` de restore. Raw documents persist qua adapter (SQLite/Postgres).

**Q: Toi can sua code ben trong packages/ co duoc khong?**
A: Duoc, vi ban dang dung full source. Nhung nen hieu ro architecture truoc. Moi package co test suite rieng — chay `pnpm test` sau khi sua de dam bao khong break contract.

---

## Tom tat toan bo luong — Tu A den Z

```
1. Copy source @kevinsearch vao monorepo
2. pnpm install && pnpm build
3. Tao schema (ISchemaMap) tu database model
4. Chon adapter (Memory / SQLite / Postgres)
5. Khoi tao KeywordEngine + ScanEngine
6. Boot: loadSnapshot() || (index() + saveSnapshot())
7. Expose API endpoints (GET /search, POST /scan, GET /health)
8. Graceful shutdown: saveSnapshot() + adapter.close()
9. (Tuy chon) Them AgentEngine cho AI search
```