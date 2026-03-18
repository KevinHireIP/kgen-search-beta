# Tích hợp @kevinsearch vào Backend hiện tại

> **Tài liệu nội bộ** — Dựa trên Source Code thực tế tại `packages/` và `apps/playground/src/`.  
> Cập nhật: 2026-03-14 | Áp dụng cho: Express + bất kỳ ORM/DB nào có async query.

---

## Tư duy quan trọng trước khi bắt đầu

**@kevinsearch KHÔNG PHẢI Elasticsearch.** Không có port 9200, không có HTTP overhead, không có cluster.  
Nó là một **Embedded Library** — cùng paradigm với SQLite: import vào process, gọi hàm, kết quả trả về tức thì.

```
Elasticsearch:  HTTP → 9200 → Cluster → Shard → Result (network hop mỗi query)
@kevinsearch:   function call → InvertedIndex in RAM → Result (nanoseconds)
```

Hệ quả thực tế:
- `engine.index(docs)` → xây inverted index trong RAM, persistent xuống SQLite  
- `engine.search(query)` → BM25 scoring + filter hoàn toàn local, **không có mạng**  
- `engine.saveSnapshot(path)` → serialize index ra `.ndjson`, cold start < 1 giây thay vì rebuild

---

## BƯỚC 1 — Setup Workspace (Môi trường)

### Option A: Monorepo (bạn có quyền kiểm soát cả hai repo)

Cấu hình `pnpm-workspace.yaml` ở root của monorepo mới:

```yaml
# pnpm-workspace.yaml (root của project tích hợp)
packages:
  - "apps/*"         # backend, frontend...
  - "packages/*"     # kevinsearch packages
```

Thêm dependency vào `package.json` của backend app:

```json
{
  "dependencies": {
    "@kevinsearch/core":             "workspace:*",
    "@kevinsearch/keyword":          "workspace:*",
    "@kevinsearch/scan":             "workspace:*",
    "@kevinsearch/adapter-sqlite":   "workspace:*"
  }
}
```

```bash
pnpm install
```

### Option B: Local package link (hai repo riêng biệt)

```bash
# Từ thư mục @kevinsearch, build tất cả packages
cd /path/to/kevinsearch
pnpm build

# Trong repo backend của bạn
pnpm add /path/to/kevinsearch/packages/core
pnpm add /path/to/kevinsearch/packages/keyword
pnpm add /path/to/kevinsearch/packages/scan
pnpm add /path/to/kevinsearch/packages/adapter-sqlite
```

### Option C: Từ NPM (sau khi publish v1.0.0)

```bash
pnpm add @kevinsearch/core @kevinsearch/keyword @kevinsearch/scan @kevinsearch/adapter-sqlite
pnpm add better-sqlite3          # peer dep của adapter-sqlite
pnpm add -D @types/better-sqlite3
```

---

## BƯỚC 2 — Khai báo Schema (The Mapping)

### Nguyên tắc ánh xạ từ Model sang ISchemaMap

Đây là audit thực tế từ `MockCV` → `IndexedCV` trong playground:

| Field Model | Kiểu dữ liệu | Ánh xạ sang FieldSchema | Lý do |
|-------------|-------------|------------------------|-------|
| `name: string` | text | `{ type: 'text', searchable: true, boost: 3 }` | BM25 tìm theo tên |
| `title: string` | text | `{ type: 'text', searchable: true, boost: 4 }` | Highest boost — title match = most relevant |
| `skills: string[]` | **Array** | ❌ Không map trực tiếp | KeywordEngine chỉ đọc `string`, bỏ qua array |
| `skillsText: string` | text (derived) | `{ type: 'text', searchable: true, boost: 2 }` | Join array → string trước khi index |
| `summary: string` | text | `{ type: 'text', searchable: true, boost: 1 }` | Nội dung dài, boost thấp |
| `location: string` | text | `{ type: 'text', searchable: true, filterable: true }` | Cả tìm lẫn filter |
| `salary: number` | number | `{ type: 'number', filterable: true }` | Filter `gte/lte`, không search text |
| `experience: number` | number | `{ type: 'number', filterable: true }` | Filter range |
| `status: string` (enum) | keyword | `{ type: 'text', searchable: false, filterable: true }` | Chỉ filter eq/in, không BM25 |
| `remote: boolean` | boolean | `{ type: 'boolean', filterable: true }` | Filter eq |
| `joinedDate: string` (ISO) | text | `{ type: 'text', searchable: false, filterable: true }` | Dùng cho RecencyBooster |
| `id: string` | text | `{ type: 'text', searchable: false }` | ID không cần search |

> **Quy tắc Array (quan trọng):**  
> `skills: string[]` → KeywordEngine **bỏ qua hoàn toàn** vì cần giá trị `string`.  
> Giải pháp: thêm field `skillsText = skills.join(' ')` vào document trước khi index.  
> ScanEngine filter vẫn dùng `skills` array gốc với operator `contains`.

### File: `src/search/engine.ts`

```typescript
import { KeywordEngine }  from '@kevinsearch/keyword'
import { ScanEngine }     from '@kevinsearch/scan'
import { SQLiteAdapter }  from '@kevinsearch/adapter-sqlite'
import { existsSync, mkdirSync } from 'node:fs'
import { join }           from 'node:path'
import type { ISchemaMap } from '@kevinsearch/core'

// ─── 1. Định nghĩa interface Document của bạn ────────────────────────────────
//
// IndexedDoc = Model gốc của bạn + các derived fields cho text search.
// Ví dụ dưới dùng Candidate (HR system) — thay bằng model thực tế của bạn.

export interface Candidate {
  id:          string
  name:        string
  title:       string
  skills:      string[]   // array gốc từ DB — dùng cho ScanEngine filter
  summary:     string
  location:    string
  industry:    string
  salary:      number
  experience:  number
  status:      'active' | 'pending' | 'hired'
  remote:      boolean
  joinedDate:  string     // ISO 8601, e.g. "2024-07-01"
  rating:      number
}

// IndexedCandidate = Candidate + derived field cho KeywordEngine
export type IndexedCandidate = Candidate & {
  skillsText: string      // skills.join(' ') — KeywordEngine cần string, không đọc được array
}

// ─── 2. Schema Map ────────────────────────────────────────────────────────────
//
// Quy tắc:
//   text  + searchable: true  → đưa vào BM25 inverted index
//   number/boolean/keyword    → filterable: true, searchable: false
//   boost: N                  → nhân hệ số N vào BM25 score của field đó

export const CANDIDATE_SCHEMA: ISchemaMap = {
  // ── Text fields (BM25 searchable) ──
  id:         { type: 'text',    searchable: false },
  name:       { type: 'text',    searchable: true,  boost: 3 },
  title:      { type: 'text',    searchable: true,  boost: 4 },   // highest: job title match = most relevant
  skillsText: { type: 'text',    searchable: true,  boost: 2 },   // derived from skills[]
  summary:    { type: 'text',    searchable: true,  boost: 1 },
  location:   { type: 'text',    searchable: true,  boost: 1, filterable: true },
  industry:   { type: 'text',    searchable: true,  boost: 1, filterable: true },

  // ── Numeric/boolean fields (filter-only) ──
  salary:     { type: 'number',  searchable: false, filterable: true },
  experience: { type: 'number',  searchable: false, filterable: true },
  rating:     { type: 'number',  searchable: false, filterable: true },
  remote:     { type: 'boolean', searchable: false, filterable: true },

  // ── Keyword/enum (filter eq/in only) ──
  status:     { type: 'text',    searchable: false, filterable: true },

  // ── Date string (filter + RecencyBooster) ──
  joinedDate: { type: 'text',    searchable: false, filterable: true },
}

// ─── 3. Khởi tạo Adapter + Engines ───────────────────────────────────────────

const DATA_DIR  = join(process.cwd(), 'data')
const DB_PATH   = join(DATA_DIR, 'candidates.db')
const SNAP_PATH = join(DATA_DIR, 'candidates-snapshot.ndjson')

mkdirSync(DATA_DIR, { recursive: true })

// SQLiteAdapter: raw document storage — persist qua restart, cursor streaming cho ScanEngine
export const adapter = new SQLiteAdapter<IndexedCandidate>(DB_PATH)

// HR Recency Decay:
//   0.80 = e^(−λ × 180)  →  λ = ln(1.25) / 180 ≈ 0.001240
//   Giữ 80% score sau 6 tháng, giảm dần theo cấp số nhân.
//   Thay joinedDate bằng tên field date thực tế của bạn (vd: 'createdAt', 'appliedAt').
const HR_DECAY_LAMBDA = Math.log(1.25) / 180

export const keywordEngine = new KeywordEngine<IndexedCandidate>(
  CANDIDATE_SCHEMA,
  adapter,
  {
    facetFields:   ['industry', 'status'],   // facet counts trong mỗi result
    recencyField:  'joinedDate',             // PHẢI khớp tên field trong IndexedCandidate
    recencyLambda: HR_DECAY_LAMBDA,
  },
)

export const scanEngine = new ScanEngine<IndexedCandidate>(adapter)

// ─── 4. Boot sequence ─────────────────────────────────────────────────────────

export type EngineStatus = 'warming_up' | 'ready' | 'error'
export let engineStatus: EngineStatus = 'warming_up'
export let engineError: string | null = null

export async function bootEngine(docs: IndexedCandidate[]): Promise<void> {
  try {
    if (existsSync(SNAP_PATH)) {
      try {
        await keywordEngine.loadSnapshot(SNAP_PATH)
        engineStatus = 'ready'
        console.log('[search] ✅ Snapshot loaded — engine ready')
        return
      } catch {
        console.warn('[search] ⚠️  Snapshot stale/corrupt — rebuilding from DB')
      }
    }

    await adapter.insert(docs)
    await keywordEngine.index(docs)
    await keywordEngine.saveSnapshot(SNAP_PATH)
    engineStatus = 'ready'
    console.log('[search] ✅ Index built + snapshot saved')
  } catch (err) {
    engineStatus = 'error'
    engineError = (err as Error).message
    console.error('[search] ❌ Boot failed:', engineError)
  }
}

// ─── 5. Graceful shutdown ─────────────────────────────────────────────────────

export async function shutdownEngine(): Promise<void> {
  try {
    await keywordEngine.saveSnapshot(SNAP_PATH)
    adapter.close()
    console.log('[search] Snapshot saved, adapter closed.')
  } catch {
    // non-fatal — next boot will rebuild
  }
}
```

---

## BƯỚC 3 — Script Đồng bộ Dữ liệu (The Indexer)

### File: `src/search/sync.ts`

Ví dụ dưới dùng **Prisma** làm ORM. Thay `prisma.candidate.findMany(...)` bằng query của ORM/DB bạn đang dùng.

```typescript
import { keywordEngine, adapter, type IndexedCandidate } from './engine.js'

// Mapping từ Prisma model → IndexedCandidate
// Điều chỉnh field names cho khớp với schema DB thực tế của bạn.
function toIndexedCandidate(raw: {
  id: string
  name: string
  title: string
  skills: string[]
  summary: string | null
  location: string | null
  industry: string | null
  salaryUsd: number | null
  yearsExp: number | null
  status: string
  isRemote: boolean
  appliedAt: Date
  rating: number
}): IndexedCandidate {
  return {
    id:          raw.id,
    name:        raw.name,
    title:       raw.title,
    skills:      raw.skills,
    skillsText:  raw.skills.join(' '),   // ← derived field cho KeywordEngine
    summary:     raw.summary    ?? '',
    location:    raw.location   ?? '',
    industry:    raw.industry   ?? '',
    salary:      raw.salaryUsd  ?? 0,
    experience:  raw.yearsExp   ?? 0,
    status:      raw.status as 'active' | 'pending' | 'hired',
    remote:      raw.isRemote,
    joinedDate:  raw.appliedAt.toISOString().slice(0, 10),  // "YYYY-MM-DD"
    rating:      raw.rating,
  }
}

// ─── Full reindex từ DB ───────────────────────────────────────────────────────
//
// Gọi khi:
//   - First boot (không có snapshot)
//   - Snapshot version mismatch
//   - Admin action "rebuild index"

const PAGE_SIZE = 500  // khớp với STREAM_BATCH_SIZE của SQLiteAdapter cursor

export async function fullReindex(prisma: PrismaClient): Promise<void> {
  await keywordEngine.clear()

  let cursor: string | undefined = undefined
  let totalIndexed = 0

  // Phân trang cursor — tránh load toàn bộ DB vào RAM một lúc
  // Nếu bạn dùng TypeORM/Knex, thay bằng query tương đương với LIMIT/OFFSET
  // hoặc WHERE id > lastId ORDER BY id ASC LIMIT PAGE_SIZE
  while (true) {
    const rows = await prisma.candidate.findMany({
      take: PAGE_SIZE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: 'asc' },
    })

    if (rows.length === 0) break

    const docs: IndexedCandidate[] = rows.map(toIndexedCandidate)

    // index() gọi adapter.insert() rồi xây inverted index — idempotent
    await keywordEngine.index(docs)
    totalIndexed += docs.length

    if (rows.length < PAGE_SIZE) break
    cursor = rows[rows.length - 1]!.id

    console.log(`[sync] Indexed ${totalIndexed} candidates...`)
  }

  console.log(`[sync] ✅ Full reindex complete: ${totalIndexed} docs`)
}

// ─── Incremental sync (cho webhook / event-driven) ───────────────────────────
//
// Gọi khi một Candidate được tạo mới hoặc cập nhật.
// index() là idempotent: re-index cùng ID sẽ REPLACE, không duplicate.

export async function syncOne(prisma: PrismaClient, candidateId: string): Promise<void> {
  const raw = await prisma.candidate.findUniqueOrThrow({ where: { id: candidateId } })
  await keywordEngine.index([toIndexedCandidate(raw)])
}

// ─── Delete index entry ───────────────────────────────────────────────────────

export async function removeOne(candidateId: string): Promise<void> {
  await adapter.delete([candidateId])
  // Note: KeywordEngine.clear() xóa toàn bộ. Để xóa 1 doc, cần full reindex.
  // Workaround đơn giản: đánh dấu doc là status = 'deleted' và filter ra ở query.
}
```

> **Prisma cursor vs raw SQL:**  
> Prisma `skip: 1, cursor: { id }` = `WHERE id > :lastId ORDER BY id ASC LIMIT N` trong SQL thuần.  
> Đây là keyset pagination, memory O(1), không dùng OFFSET.

---

## BƯỚC 4 — API Search (The Endpoint)

### File: `src/controllers/search.ts`

```typescript
import { Router, type Request, type Response } from 'express'
import type { FilterClause } from '@kevinsearch/core'
import { keywordEngine, scanEngine, engineStatus } from '../search/engine.js'

export const searchRouter = Router()

// ─── Middleware: guard engine ready ───────────────────────────────────────────

function guardReady(_req: Request, res: Response, next: () => void): void {
  if (engineStatus !== 'ready') {
    res.status(503).json({ error: 'Search engine warming up. Retry in a moment.' })
    return
  }
  next()
}

// ─── GET /api/search ──────────────────────────────────────────────────────────
//
// Query params:
//   q          string   — full-text search (BM25)
//   page       number   — 0-based page index (default: 0)
//   size       number   — results per page (default: 20, max: 100)
//   minSalary  number   — salary >= minSalary
//   maxSalary  number   — salary <= maxSalary
//   minExp     number   — experience >= minExp
//   status     string   — "active" | "pending" | "hired" | comma-separated list
//   industry   string   — e.g. "IT"
//   remote     boolean  — "true" | "false"
//   location   string   — contains match, e.g. "Hà Nội"
//
// Ví dụ:
//   GET /api/search?q=react+developer&minSalary=2000&status=active&remote=true

searchRouter.get('/', guardReady, async (req: Request, res: Response) => {
  const {
    q        = '',
    page     = '0',
    size     = '20',
    minSalary,
    maxSalary,
    minExp,
    status,
    industry,
    remote,
    location,
  } = req.query as Record<string, string | undefined>

  // ── Input validation ─────────────────────────────────────────────────────
  const pageNum = Math.max(0, parseInt(page) || 0)
  const sizeNum = Math.min(100, Math.max(1, parseInt(size) || 20))

  // ── Xây dựng FilterClause AST ─────────────────────────────────────────────
  //
  // Tất cả các filter là optional. Chỉ thêm vào AST nếu param được truyền vào.
  // Ghép bằng AND — mọi điều kiện đều phải thỏa mãn.

  const filterLeaves: FilterClause[] = []

  // Range: salary
  if (minSalary !== undefined) {
    filterLeaves.push({ type: 'leaf', field: 'salary', operator: 'gte', value: Number(minSalary) })
  }
  if (maxSalary !== undefined) {
    filterLeaves.push({ type: 'leaf', field: 'salary', operator: 'lte', value: Number(maxSalary) })
  }

  // Range: experience
  if (minExp !== undefined) {
    filterLeaves.push({ type: 'leaf', field: 'experience', operator: 'gte', value: Number(minExp) })
  }

  // Enum: status — support comma-separated ("active,pending") → OR group
  if (status !== undefined) {
    const statuses = status.split(',').map(s => s.trim()).filter(Boolean)
    if (statuses.length === 1) {
      filterLeaves.push({ type: 'leaf', field: 'status', operator: 'eq', value: statuses[0] })
    } else if (statuses.length > 1) {
      filterLeaves.push({ type: 'leaf', field: 'status', operator: 'in', value: statuses })
    }
  }

  // Exact match: industry
  if (industry !== undefined) {
    filterLeaves.push({ type: 'leaf', field: 'industry', operator: 'eq', value: industry })
  }

  // Boolean: remote
  if (remote !== undefined) {
    filterLeaves.push({ type: 'leaf', field: 'remote', operator: 'eq', value: remote === 'true' })
  }

  // Contains: location (partial match)
  if (location !== undefined) {
    filterLeaves.push({ type: 'leaf', field: 'location', operator: 'contains', value: location })
  }

  // ── Gộp tất cả filters thành AND group ───────────────────────────────────

  const filters: FilterClause[] | undefined =
    filterLeaves.length === 0 ? undefined :
    filterLeaves.length === 1 ? filterLeaves :
    [{ type: 'and', children: filterLeaves }]

  // ── Gọi engine ────────────────────────────────────────────────────────────

  try {
    const result = await keywordEngine.search({
      raw: q,
      ...(filters ? { filters } : {}),
      pagination: { type: 'offset', page: pageNum, size: sizeNum },
      options: {
        highlight: true,    // trả về <mark>matched term</mark> trong highlights
        fuzzy: false,       // set true nếu muốn search gần đúng (typo tolerance)
      },
    })

    res.json({
      hits:       result.hits,
      total:      result.total,
      page:       pageNum,
      size:       sizeNum,
      facets:     result.facets,    // industry / status counts
      took:       result.metadata.took,
    })
  } catch (err) {
    console.error('[search] Query error:', err)
    res.status(500).json({ error: 'Internal search error' })
  }
})

// ─── POST /api/search/scan ────────────────────────────────────────────────────
//
// Dùng ScanEngine cho các filter phức tạp không cần full-text:
//   - Filter theo nhiều field cùng lúc mà không có query text
//   - Regex match, JSONPath queries
//   - Large dataset streaming (ScanEngine dùng cursor của SQLiteAdapter)
//
// Body: { filters: FilterClause[], page?: number, size?: number }

searchRouter.post('/scan', guardReady, async (req: Request, res: Response) => {
  const body = req.body as { filters?: FilterClause[]; page?: number; size?: number }

  if (!Array.isArray(body.filters) || body.filters.length === 0) {
    res.status(400).json({ error: '"filters" array is required for scan endpoint.' })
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
      hits:   result.hits,
      total:  result.total,
      page:   pageNum,
      size:   sizeNum,
      took:   result.metadata.took,
      ...(result.metadata.matchesCapped ? { warning: 'Result set was capped at maxMatches limit.' } : {}),
    })
  } catch (err) {
    console.error('[scan] Query error:', err)
    res.status(500).json({ error: 'Internal scan error' })
  }
})
```

### Đăng ký router vào Express app

```typescript
// src/app.ts (hoặc server.ts của bạn)
import express from 'express'
import { searchRouter }  from './controllers/search.js'
import { bootEngine, shutdownEngine } from './search/engine.js'
import { fullReindex }   from './search/sync.js'
import { prisma }        from './db/prisma.js'  // hoặc DB client của bạn

const app = express()
app.use(express.json())
app.use('/api/search', searchRouter)

// Boot on startup
void (async () => {
  const allDocs = await loadAllForFirstBoot(prisma)
  await bootEngine(allDocs)
})()

// Graceful shutdown
process.on('SIGTERM', async () => {
  await shutdownEngine()
  await prisma.$disconnect()
  process.exit(0)
})
```

---

## BƯỚC 5 — Cảnh báo RAM & Cold Start

> [!WARNING]
> ### OOM Risk: Khi dataset > 100,000 bản ghi
>
> **Vấn đề:** `KeywordEngine` giữ toàn bộ inverted index trong RAM.  
> Ước tính: ~1 KB/doc × 100K docs = **~100 MB** heap. Node.js default `--max-old-space-size = 1.5 GB`.  
> Với text fields nhiều (skills, summary, description), overhead có thể x2–x3.
>
> **Giải pháp:**
>
> ```bash
> # package.json scripts
> "start": "node --max-old-space-size=2048 dist/server.js"
>
> # Docker / K8s
> NODE_OPTIONS="--max-old-space-size=4096" node dist/server.js
> ```
>
> | Records | RAM ước tính | Flag gợi ý |
> |---------|-------------|-----------|
> | < 50K   | < 50 MB     | Default ổn |
> | 50K–200K | 50–300 MB  | `--max-old-space-size=1024` |
> | 200K–500K | 300MB–1GB | `--max-old-space-size=2048` |
> | > 500K   | > 1 GB     | Cân nhắc `PostgresAdapter` + ScanEngine only |
>
> **Monitor RAM:**
> ```typescript
> // Thêm vào /api/health
> process.memoryUsage().heapUsed / 1024 / 1024  // MB
> ```

> [!WARNING]
> ### Cold Start: Phải gọi `saveSnapshot()` trên mọi shutdown
>
> **Vấn đề:** Không có snapshot → mỗi lần restart server phải rebuild toàn bộ inverted index từ SQLite.  
> Với 50K docs: ~5–10 giây cold start, engine trả 503 trong thời gian đó.
>
> **Giải pháp đã implement ở Bước 2:**
> ```typescript
> // Trên SIGTERM (xem engine.ts → shutdownEngine)
> await keywordEngine.saveSnapshot(SNAP_PATH)
>
> // Trên boot (xem engine.ts → bootEngine)
> if (existsSync(SNAP_PATH)) {
>   await keywordEngine.loadSnapshot(SNAP_PATH)
>   // → engine ready trong < 1 giây
> }
> ```
>
> **K8s `terminationGracePeriodSeconds`:** Set ≥ 15 giây để snapshot kịp flush trước khi pod bị kill.
> ```yaml
> spec:
>   terminationGracePeriodSeconds: 15
> ```
>
> **Snapshot version mismatch:** Khi bạn thay đổi `CANDIDATE_SCHEMA` (thêm field, đổi boost),
> snapshot cũ sẽ fail load. `bootEngine()` đã catch và tự rebuild — không cần manual action.

---

## Cheat Sheet — FilterClause nhanh

```typescript
import type { FilterClause } from '@kevinsearch/core'

// Leaf: một điều kiện đơn
const byStatus: FilterClause = { type: 'leaf', field: 'status', operator: 'eq', value: 'active' }

// Range
const highSalary: FilterClause = { type: 'leaf', field: 'salary', operator: 'gte', value: 3000 }

// In: nhiều giá trị
const twoStatuses: FilterClause = { type: 'leaf', field: 'status', operator: 'in', value: ['active', 'pending'] }

// AND: tất cả điều kiện
const andFilter: FilterClause = {
  type: 'and',
  children: [byStatus, highSalary],
}

// OR: ít nhất một điều kiện
const orFilter: FilterClause = {
  type: 'or',
  children: [
    { type: 'leaf', field: 'location', operator: 'eq', value: 'Hà Nội' },
    { type: 'leaf', field: 'remote',   operator: 'eq', value: true },
  ],
}

// NOT
const notHired: FilterClause = {
  type: 'not',
  children: [{ type: 'leaf', field: 'status', operator: 'eq', value: 'hired' }],
}

// Nested: (active OR pending) AND salary >= 2000 AND NOT location Hải Phòng
const complex: FilterClause = {
  type: 'and',
  children: [
    { type: 'leaf', field: 'status', operator: 'in', value: ['active', 'pending'] },
    { type: 'leaf', field: 'salary', operator: 'gte', value: 2000 },
    { type: 'not', children: [
      { type: 'leaf', field: 'location', operator: 'eq', value: 'Hải Phòng' },
    ]},
  ],
}
```

---

## Quick Debug Checklist

| Symptom | Nguyên nhân | Fix |
|---------|------------|-----|
| `engine.search()` trả 0 kết quả dù có data | Chưa gọi `engine.index()` | Gọi `bootEngine()` trước khi nhận request |
| `skills` không được tìm thấy | Array không được đọc | Thêm `skillsText = skills.join(' ')` vào doc |
| Filter `salary >= 2000` không hoạt động | Schema thiếu `filterable: true` | Thêm `filterable: true` vào field trong `CANDIDATE_SCHEMA` |
| `503 engine warming up` kéo dài | Snapshot lớn hoặc full reindex chậm | Tăng healthcheck `initialDelaySeconds`, đảm bảo `saveSnapshot()` trên shutdown |
| `SQLITE_BUSY` error | Nhiều process cùng mở `.db` | Mỗi process chỉ tạo 1 `SQLiteAdapter` instance; dùng WAL mode (đã set default) |
| Highlight không có `<mark>` tag | `options.highlight` chưa set | Thêm `options: { highlight: true }` vào `search()` call |
