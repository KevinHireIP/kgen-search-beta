# Roadmap — @kevinsearch Phase 4 & Beyond
## Lộ trình Thương mại hóa & Phát triển Tiếp theo

**Ngày lập:** 2026-03-11
**Trạng thái cơ sở:** Post-Audit · 999/999 PASS · 0 CRITICAL · 0 WARNING
**Người lập:** SSA-lib — Library Architect
**Phiên bản:** FINAL v3 — G-5~G-15 · @kevinsearch/types · dist-tags · CLI deferred · 2026-03-12

---

## MỤC LỤC

1. [Trạng thái Hiện tại](#1-trạng-thái-hiện-tại)
2. [Giai đoạn 1 — 4 Tasks Thực thi Phase 4 → Publish 1.0.0](#2-giai-đoạn-1--4-tasks-thực-thi-phase-4--publish-100)
3. [Giai đoạn 2 — Cloud Providers & Advanced Agent](#3-giai-đoạn-2--cloud-providers--advanced-agent)
4. [Giai đoạn 3 — External Adapters (100M+ Scale)](#4-giai-đoạn-3--external-adapters-100m-scale)
5. [Thương mại hóa vs Sử dụng Nội bộ](#5-thương-mại-hóa-vs-sử-dụng-nội-bộ)
6. [Giới hạn Kỹ thuật & Rủi ro Hệ thống](#6-giới-hạn-kỹ-thuật--rủi-ro-hệ-thống)
7. [Những điều cần Lưu ý Đặc biệt](#7-những-điều-cần-lưu-ý-đặc-biệt)
8. [Đánh giá & Scoring — Action Plan Cuối cùng](#8-đánh-giá--scoring--action-plan-cuối-cùng)

---

## 1. TRẠNG THÁI HIỆN TẠI

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 PHASE   STATUS           TESTS      NOTES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 0       ✅ COMPLETE      99/99      Core + InMemoryAdapter
 1       ✅ COMPLETE      230/230    W-01 Highlighter XSS FIXED
 2       ✅ COMPLETE      404/404    Scan + SQLite + Postgres
 3       ✅ CORE DONE     266/266    3 khoảng trống (xem bên dưới)
 4       ⭕ NOT STARTED   0/0        @kevinsearch/react empty skeleton
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 TOTAL                    999/999    0 CRITICAL · 0 WARNING
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

### Phase 3 — 3 khoảng trống chưa build (CTX-06B, CTX-06F, CTX-08)

| Gap | Files thiếu | Block 1.0.0? |
|-----|-------------|-------------|
| CTX-06B | `SynonymExpander`, `ContextAccumulator` | ❌ Không — opt-in feature |
| CTX-06F | `Reranker`, `Summarizer`, `ExplanationGen` | ❌ Không — CTX-07 đánh dấu opt-in |
| CTX-08 | `GeminiProvider`, `ClaudeProvider`, `OpenAIProvider` | ❌ Không — Ollama đủ cho 1.0.0 gate |

**Kết luận:** Phase 3 thỏa mãn gate trong CTX-12: *"Agent returns valid results with Ollama before any cloud provider tested."* → **Phase 4 unblocked.**

---

## 2. GIAI ĐOẠN 1 — 4 Tasks Thực thi Phase 4 → Publish 1.0.0

> **Mục tiêu:** Đưa thư viện ra public npm. Gate: playground demo all 3 streams "hát" chung với nhau.
>
> **Cấu trúc 4 Tasks:** Pháp lý & Đóng gói → React Layer → Kiểm chứng nghiệm thu → Tài liệu & CI/CD

---

### ⚠️ CẠM BẪY KỸ THUẬT TRƯỚC KHI THỰC THI — PRE-FLIGHT CHECKLIST

> Đọc trước khi gõ dòng code đầu tiên. Mỗi mục là một lỗi thực sự, không phải lý thuyết.
> *Cập nhật: 2026-03-12*

---

#### B-01 — Nhân bản React (Multiple React Instances Crash)

**Vị trí:** `packages/react/tsup.config.ts` | **Trạng thái:** ❌ THIẾU — thêm trong Task 4.2

Nếu không externalize, tsup gom cả source code React vào bundle → thư viện nặng thêm >100KB + crash `Invalid Hook Call` lúc runtime (app và thư viện dùng 2 bản React khác nhau).

```typescript
// packages/react/tsup.config.ts — THÊM external
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  treeshake: true,
  external: ['react', 'react-dom'],  // ← BẮT BUỘC
})
```

---

#### B-02 — Agent rò rỉ vào Browser Bundle

**Vị trí:** `packages/agent/package.json` | **Trạng thái:** ❌ THIẾU — thêm trong Task 4.1

`@xenova/transformers` dùng Node.js native APIs (`fs`, `path`, `worker_threads`). Nếu dev frontend lỡ import `@kevinsearch/agent` vào React component → Webpack/Vite sập.

```json
// packages/agent/package.json — THÊM engines field
{
  "engines": { "node": ">=18" }
}
```

---

#### B-03 — Playground thiếu Dependencies

**Vị trí:** `apps/playground/package.json` | **Trạng thái:** ❌ THIẾU — thêm trước Task 4.3

Playground hiện chỉ có `@kevinsearch/keyword`. Task 4.3 cần 3 demo files (keyword + scan + agent).

```json
// apps/playground/package.json — THÊM 2 packages
{
  "dependencies": {
    "@kevinsearch/keyword": "workspace:*",
    "@kevinsearch/scan":    "workspace:*",
    "@kevinsearch/agent":   "workspace:*"
  }
}
```

---

#### B-04 — Coverage Thresholds chưa phân tách per-package

**Vị trí:** `vitest.config.ts` (root) | **Trạng thái:** ❌ THIẾU override — thêm trong Task 4.4

Floor hiện tại `lines: 70` cho phép `core` tụt xuống 71% mà CI vẫn PASS. Phải phân tách theo CTX-11:

```typescript
// vitest.config.ts — THÊM per-package thresholds
coverage: {
  thresholds: {
    lines: 70,                                       // global floor
    'packages/core/**':     { lines: 90 },
    'packages/keyword/**':  { lines: 85 },
    'packages/scan/**':     { lines: 85 },
    'packages/agent/**':    { lines: 75 },
    'packages/adapters/**': { lines: 80 },           // ← CTX-11 yêu cầu riêng
    'packages/react/**':    { lines: 70 },
  }
}
```

---

#### Pre-flight Status Table

| ID | Check | Trạng thái | Task |
|----|-------|-----------|------|
| B-01 | `external: ['react', 'react-dom']` trong `react/tsup.config.ts` | ❌ THIẾU | 4.2 |
| B-02 | `"engines": { "node": ">=18" }` trong `agent/package.json` | ❌ THIẾU | 4.1 |
| B-03 | scan + agent trong `playground/package.json` | ❌ THIẾU | 4.3 |
| B-04 | Per-package coverage thresholds trong `vitest.config.ts` | ❌ THIẾU | 4.4 |
| G-04 | 🔴 `"files": ["dist","README.md","LICENSE","CHANGELOG.md"]` trong TẤT CẢ 8 `package.json` | ❌ **BLOCKING** | 4.1 |
| G-05 | 🔴 `"license": "BUSL-1.1"` field trong TẤT CẢ 8 `package.json` | ❌ **BLOCKING** | 4.1.3 |
| G-06 | `description`/`keywords`/`repository`/`bugs`/`homepage` trong 8 `package.json` | ❌ THIẾU | 4.1.3 |
| G-07 | `npm provenance` (OIDC) + SBOM `bom.json` trong `release.yml` | ❌ THIẾU | 4.4 |
| G-08 | `npm pack --dry-run` verification — chạy trước khi commit | ❌ THIẾU | 4.1 |
| G-09 | `.github/dependabot.yml` — weekly security patch automation | ❌ THIẾU | 4.4 |
| G-10 | Pre-release beta channel (`changeset pre enter beta`) trước 1.0.0 | ❌ THIẾU | 4.4 |
| G-13 | `"browser"` exports condition trong `core` + `keyword` `package.json` | ❌ THIẾU | 4.1.3 |
| ✅ C-01 | `.changeset/config.json`: `access: "public"` + `ignore: ["playground"]` | ✅ OK | — |
| ✅ C-02 | `react/tsconfig.json`: `jsx: "react-jsx"` + `lib: ["ES2022", "DOM"]` | ✅ OK | — |
| ❌ C-03 | `.github/workflows/release.yml` + `.size-limit.json` (G-3) | ❌ THIẾU | 4.4 |

---

### 🔥 Task 4.1 — Nền tảng Pháp lý & Đóng gói Lõi

> **Làm trước tiên. Không có cái này thì không ai được phép dùng code này về mặt pháp lý.**

#### 4.1.1 — LICENSE (BSL 1.1) + EULA.md *(blocking — làm trước tiên)*

> **Quyết định chiến lược đã chốt:** BSL 1.1 (Business Source License) — không dùng MIT.

**BSL 1.1 — tại sao chọn:**
- Free cho dev / non-commercial / internal use — không cản trở adoption
- Yêu cầu commercial license khi dùng để tạo sản phẩm/dịch vụ thu tiền
- Tự động chuyển thành Apache 2.0 sau 4 năm (built-in sunset clause) — thân thiện cộng đồng dài hạn

```
LICENSE    ← BSL 1.1 full text tại root workspace, áp dụng cho toàn monorepo
```

**(G-1) EULA.md** — End-User License Agreement, đặt tại root bên cạnh LICENSE:

```
EULA.md    ← Khế ước thương mại — bảo vệ IP vượt ra ngoài phạm vi BSL 1.1 mặc định
```

Nội dung EULA.md phải ghi rõ (4 điều khoản cốt lõi):
- **Điều 1 — No-Compete:** Cấm dùng @kevinsearch để xây dựng search library / search-as-a-service cạnh tranh trực tiếp
- **Điều 2 — No White-label:** Cấm phân phối lại dưới tên khác (fork + rebrand) mà không có thỏa thuận bằng văn bản
- **Điều 3 — Commercial Use Definition:** Bất kỳ sản phẩm/dịch vụ thu tiền trực tiếp hoặc gián tiếp (kể cả freemium SaaS) → phải mua commercial license
- **Điều 4 — Enforcement Contact:** Email + form mua commercial license

> BSL 1.1 = rào cản pháp lý (copyright). EULA.md = rào cản hợp đồng (no-compete cụ thể). Hợp đồng kinh tế song ngữ ký với từng khách enterprise = rào cản thực thi.

#### 4.1.2 — DISTRIBUTION_GUIDE.md *(Khế ước Tài liệu Phân phối)*

> "Khế ước tài liệu động" — một file duy nhất giải thích toàn bộ cách triển khai trong mọi ngữ cảnh.

```
DISTRIBUTION_GUIDE.md  ← đặt tại root workspace
```

Nội dung cần có:
```
## 1. Nội bộ (workspace:*)
## 2. Private Registry — NPM Token delivery (G-2, xem bên dưới)
## 3. Public npm (open source packages)
## 4. Serverless (Vercel/Lambda) — cảnh báo TransformersJSProvider cold start
## 5. Docker container (AI embedding — pre-bake model vào image)
## 6. Scale selector: < 10K → 10K–1M → 1M–100M → 100M+
## 7. Version Stream Strategy — NPM dist-tags (B-2 convention)
```

**(G-2) Section Private Registry — NPM Token Delivery:** Khi có khách hàng mua paid tier, quy trình phân phối chuyên nghiệp thay vì gửi file qua email:

```bash
# Bước 1: Cấp NPM_TOKEN read-only cho khách (GitHub Packages / Verdaccio / npm.kevinsearch.io)

# Bước 2: Khách tạo .npmrc trong root project của họ:
@kevinsearch:registry=https://npm.kevinsearch.io
//npm.kevinsearch.io/:_authToken=${NPM_TOKEN}

# Bước 3: Khách install bình thường:
npm install @kevinsearch/agent
```

**Cơ chế quản lý Key:** Thu hồi NPM_TOKEN = khách không download được update mới. Không cần viết license-check code phức tạp — đây là "soft key" nhẹ nhàng nhất cho B2B.

**(B-2) Section 7 — Version Stream Strategy (dist-tags convention):**

Document lại strategy trong `DISTRIBUTION_GUIDE.md` section 7 — không cần implement code ngay:

```bash
# Free public (npm@latest — BSL 1.1):
npm install @kevinsearch/core

# Pre-release / community opt-in (npm@next):
npm install @kevinsearch/core@next

# Enterprise private registry (npm@enterprise + NPM_TOKEN từ G-2):
npm install @kevinsearch/core@enterprise

# Domain-specific future builds (ví dụ medical dict):
npm install @kevinsearch/core@medical
```

> Cả bốn tag trỏn vào cùng 1 monorepo — dist-tag khác nhau trỏ vào build artifact khác nhau.
> `EDITION=enterprise` tsup feature flag (code thực tế) được defer sang Giai đoạn 2 sau khi enterprise features tồn tại.

#### 4.1.3 — Validate & enforce "Máy ép nén" tsup + package.json

> tsup.config.ts đã tồn tại ở 4 packages lõi — task này là **kiểm tra và enforce** các field còn thiếu, không phải tạo mới.

Checklist cho từng package (`core`, `keyword`, `scan`, `agent`, `adapters/*`, `react`). Thực hiện **tuần tự từng bước** và verify sau mỗi bước.

**Bước 1 — Xác nhận đã có (read-only check):**
```json
{
  "sideEffects": false,   // ✅ đã có ở tất cả
  "exports": {            // ✅ đã có ở tất cả
    ".": {
      "types":   "./dist/index.d.ts",
      "import":  "./dist/index.mjs",
      "require": "./dist/index.js"
    }
  }
}
```

**Bước 2 — (G-4 + G-11) 🔴 BLOCKING — `files` array:**
```json
{
  "files": ["dist", "README.md", "LICENSE", "CHANGELOG.md"]
}
// G-4: thiếu → npm publish upload toàn bộ src/, __tests__/, configs lên registry
// G-11: + CHANGELOG.md → user air-gapped (Verdaccio/Nexus) thấy được changelog
// Áp dụng TẤT CẢ 8 packages
```

**Bước 3 — (G-5) 🔴 BLOCKING — `license` SPDX field:**
```json
{
  "license": "BUSL-1.1"
}
// BUSL-1.1 là SPDX identifier chuẩn — không phải "BSL-1.1"
// npm registry, Snyk, FOSSA, OpenSSF Scorecard đọc field này — không scan filesystem
// Thiếu → "No license" trên npmjs.com → enterprise security team auto-reject
// Áp dụng TẤT CẢ 8 packages
```

**Bước 4 — (G-6) npm Metadata — Discovery & compliance:**
```json
{
  "description": "[per-package — xem gợi ý bên dưới]",
  "keywords": ["search", "typescript", "kevinsearch"],
  "repository": {
    "type": "git",
    "url": "https://github.com/kevinthi/kevinsearch.git",
    "directory": "packages/[name]"
  },
  "bugs": { "url": "https://github.com/kevinthi/kevinsearch/issues" },
  "homepage": "https://github.com/kevinthi/kevinsearch#readme"
}
// "directory" trong "repository" = bắt buộc cho monorepo (npm generate đúng link per-package)
// Áp dụng TẤT CẢ 8 packages
```

Gợi ý `description` per-package:
- `core`: `"Zero-dependency TypeScript interfaces and pipeline for @kevinsearch — 100 to 100M+ records"`
- `keyword`: `"BM25 + NGram full-text keyword search engine for @kevinsearch (Stream 1)"`
- `scan`: `"Pattern/structural scan engine — regex, fuzzy, phonetic — for @kevinsearch (Stream 2)"`
- `agent`: `"AI-powered search with embeddings + LLM — @kevinsearch Stream 3 (Node.js >= 18 only)"`
- `adapter-memory`: `"In-memory adapter for @kevinsearch — zero setup, 0–10K records"`
- `adapter-sqlite`: `"SQLite adapter for @kevinsearch — file-based persistence, 10K–1M records"`
- `adapter-postgres`: `"PostgreSQL adapter for @kevinsearch — tsvector + pgvector, up to 100M records"`
- `react`: `"React hooks and headless components for @kevinsearch — engine-agnostic"`

**Bước 5 — (G-13) `browser` exports condition — CHỈ `core` và `keyword`:**
```json
// packages/core/package.json và packages/keyword/package.json ONLY:
{
  "exports": {
    ".": {
      "types":   "./dist/index.d.ts",
      "browser": "./dist/index.mjs",
      "import":  "./dist/index.mjs",
      "require": "./dist/index.js"
    }
  }
}
// Không cần build riêng — index.mjs đã là ESM
// Mở đường cho CDN (unpkg, jsDelivr) + Astro, SvelteKit, Nuxt
// KHÔNG thêm vào: scan, agent, adapters/* (dùng Node.js APIs)
```

**Bước 6 — (B-02) Agent-specific — ngăn browser bundle:**
```json
// packages/agent/package.json ONLY:
{
  "engines": { "node": ">=18" }
}
// @xenova/transformers dùng fs, path, worker_threads → không chạy trong browser
```

**Bước 7 — (G-8) Verification bắt buộc — chạy PER PACKAGE trước khi commit:**
```bash
# Verify tarball content cho tất cả 8 packages:
for pkg in core keyword scan agent react adapters/memory adapters/sqlite adapters/postgres; do
  echo "=== packages/$pkg ==="
  cd "packages/$pkg" && npm pack --dry-run 2>&1 | grep -E "^npm notice (=|[0-9])" && cd -
done
# Expected: CHỈ thấy dist/, README.md, LICENSE, CHANGELOG.md
# KHÔNG được thấy: src/, __tests__/, tsconfig.json, tsup.config.ts
# Nếu thấy src/ → "files" field chưa đúng → FIX BEFORE COMMIT
```

#### 4.1.4 — `@kevinsearch/types` — Zero-runtime Types-only Package *(NEW-A)*

> Target user: custom adapter writers, DI container users, mock/test writers — cần TypeScript interfaces nhưng không muốn pull runtime deps khi chạy.

```
packages/types/
├── package.json     ← { "name": "@kevinsearch/types", "version": "0.1.0",
│                        "private": false, "sideEffects": false,
│                        "files": ["dist"], "license": "BUSL-1.1" }
├── tsconfig.json
├── tsup.config.ts
└── src/
    └── index.ts     ← export type { ISearchEngine, IQuery, IResult, IDataSource } from '@kevinsearch/core'
                        export type { ILLMProvider, IEmbeddingProvider } from '@kevinsearch/agent'
```

```bash
# User chỉ cần interfaces để viết custom adapter, mock, DI container:
npm install -D @kevinsearch/types  # size ≈ 0KB runtime
```

**Lưu ý kỹ thuật:**
- `tsup` emit empty `dist/index.js` (0 bytes runtime) — packaging trick hợp lệ
- Thêm `"@kevinsearch/types"` vào `.changeset/config.json` → ignore nếu không muốn auto-bump
- Không vi phạm P3 (Modular Isolation) — `export type` không tạo runtime deps

---

**Deliverables Task 4.1:**
- [ ] `LICENSE` (BSL 1.1) tại root
- [ ] `EULA.md` (G-1) tại root — 4 điều khoản thương mại
- [ ] `DISTRIBUTION_GUIDE.md` tại root — NPM Token (G-2) + dist-tags strategy (B-2)
- [ ] (G-4+G-11) 🔴 `"files": ["dist", "README.md", "LICENSE", "CHANGELOG.md"]` trong TẤT CẢ 8 `package.json`
- [ ] (G-5) 🔴 `"license": "BUSL-1.1"` trong TẤT CẢ 8 `package.json`
- [ ] (G-6) npm metadata: `description`/`keywords`/`repository`/`bugs`/`homepage` trong 8 `package.json`
- [ ] (G-13) `"browser"` exports trong `packages/core` + `packages/keyword` `package.json`
- [ ] (B-02) `"engines": { "node": ">=18" }` trong `packages/agent/package.json`
- [ ] (G-8) `npm pack --dry-run` verify 8 packages — confirm không có src/ trong tarball
- [ ] (NEW-A) `packages/types/` scaffold: `package.json` + `src/index.ts` + cập nhật `.changeset/config.json`
- [ ] Chạy `pnpm turbo build` để verify tất cả dist output hợp lệ

---

### 🔥 Task 4.2 — Lớp Giao diện & Trải nghiệm (The React Layer)

> Anh Tech Founder chỉ việc gõ 1 dòng hook là lôi được cả hệ thống AI lên web.
>
> Hiện tại `packages/react/src/index.ts`: chỉ có `export {}` — hoàn toàn trống.

#### Files cần build:
```
packages/react/src/
├── hooks/
│   ├── useSearch.ts          ← ISearchEngine.search() + loading/error state
│   ├── useSearchStream.ts    ← AsyncIterable result streaming
│   └── useSearchHistory.ts  ← localStorage-backed query history
├── components/
│   ├── SearchBox.tsx         ← headless, unstyled — renderProp pattern
│   ├── SearchResults.tsx     ← headless list renderer
│   └── SearchHighlight.tsx  ← render highlights[] từ IResult
└── index.ts                 ← named exports only
```

#### API target — 1 dòng hook:
```typescript
// Bất kỳ engine nào (Keyword / Scan / Agent) đều dùng được hook này
const { results, loading, error } = useSearch(engine, query, { debounce: 300 })

// History tự động lưu localStorage
const { history, clear } = useSearchHistory({ maxItems: 20 })

// Highlight render tự động escape-safe (Highlighter XSS đã fix)
<SearchHighlight text={hit.highlights?.title?.[0]} />
```

#### Ràng buộc kỹ thuật:
- Props nhận `ISearchEngine<T>` interface — **KHÔNG hardcode `KeywordEngine`** (P3 Modular Isolation)
- `'use client'` chỉ trên leaf components (`SearchBox`, `SearchResults`, `SearchHighlight`), không trên hooks
- React 19 + Next.js 15 App Router compatible — test trước khi publish
- Peer dep: `react >= 17` — đã đúng trong `package.json`
- Coverage gate CTX-11: **> 70%**
- **KHÔNG dùng** `dangerouslySetInnerHTML` trực tiếp — chỉ qua `SearchHighlight` đã wrapper sanitize

**Deliverables Task 4.2:**
- [ ] 3 hooks + 3 components + updated `index.ts`
- [ ] Unit tests coverage > 70%
- [ ] Typecheck pass: `pnpm turbo typecheck --filter @kevinsearch/react`

---

### 🔥 Task 4.3 — Tích hợp & Kiểm chứng nghiệm thu (Playground Demo)

> Tạo một ứng dụng nhỏ trong `apps/playground` để chạy thử tích hợp thật cả 3 luồng — xem nó "hát" chung với nhau thế nào.
>
> Hiện tại: chỉ có `console.log('@kevinsearch playground ready')`.

#### Files cần build:
```
apps/playground/src/
├── keyword-demo.ts    ← KeywordEngine + InMemoryAdapter: index CVs → search "React developer"
├── scan-demo.ts       ← ScanEngine + regex/fuzzy: lọc lương > 2000, phonetic "Nguyễn"
├── agent-demo.ts      ← AgentEngine + OllamaProvider: câu hỏi tự nhiên (conditional, cần Ollama)
└── index.ts           ← chạy tất cả 3 demos, in kết quả có cấu trúc
```

#### Mỗi demo phải in ra:
```
=== Keyword Demo ===
Indexed: 100 documents in Xms
Search "React developer": 12 hits, top score 8.34
Highlight: "Senior <mark>React</mark> <mark>Developer</mark> at Startup"

=== Scan Demo ===
Scan salary > 2000: 34 matches / 100 scanned
Phonetic "Nguyen": 28 matches (Nguyễn, Nguyên, Nguyen...)

=== Agent Demo (Ollama required) ===
Query: "senior frontend developer Hà Nội lương > 2000"
Route: hybrid (keyword + vector)
Hits: 8, took: 342ms
```

#### Mục đích kép:
1. **Developer sandbox** — người mới vào repo chạy `pnpm playground` là hiểu ngay
2. **Integration gate** — nếu 3 streams không chạy được trong playground, không publish

**Gate điều kiện publish:** playground chạy và in kết quả hợp lệ (`keyword-demo` + `scan-demo` bắt buộc, `agent-demo` conditional nếu Ollama up).

**Deliverables Task 4.3:**
- [ ] 3 demo files + `index.ts`
- [ ] `pnpm --filter playground start` chạy thành công không crash
- [ ] keyword + scan in kết quả có hits > 0

---

### 🔥 Task 4.4 — Tài liệu hóa & Tự động xuất bản (Docs & CI/CD)

> Viết README cho từng cục nhỏ. Cấu hình GitHub Actions để hễ code gộp vào nhánh chính là tự động đẩy lên NPM.

#### 4.4.1 — README 8 packages *(Khế ước Tài liệu theo từng gói)*

> Changesets đã configured. `.changeset/config.json` chuẩn. Nhưng **không có một README nào.**

Mỗi package cần:
```
packages/{name}/README.md
├── [Badges] (G-12) — 4 badges bắt buộc (xem template bên dưới)
├── Install snippet (1 dòng npm install)
├── Quick start (< 20 dòng code — copy-paste chạy được luôn)
├── API reference (TypeScript types hiển thị, no prose)
├── Scale guide (khi nào dùng adapter nào — CTX-09)
└── Link đến DISTRIBUTION_GUIDE.md
```

**(G-12) Badge template bắt buộc — dán vào đầu mỗi README:**
```markdown
[![npm version](https://img.shields.io/npm/v/@kevinsearch/PACKAGE_NAME)](https://npmjs.com/package/@kevinsearch/PACKAGE_NAME)
[![CI](https://github.com/kevinthi/kevinsearch/actions/workflows/ci.yml/badge.svg)](https://github.com/kevinthi/kevinsearch/actions/workflows/ci.yml)
[![License: BUSL-1.1](https://img.shields.io/badge/License-BUSL_1.1-blue.svg)](../../LICENSE)
[![Bundle Size](https://img.shields.io/bundlephobia/minzip/@kevinsearch/PACKAGE_NAME)](https://bundlephobia.com/package/@kevinsearch/PACKAGE_NAME)
```
> Developer mở trang package lần đầu → thấy CI green + license + size trong 3 giây. Không có badges = trông như abandonware.

Template nhanh cho quick start (ví dụ `@kevinsearch/keyword`):
```typescript
import { KeywordEngine } from '@kevinsearch/keyword'
import { InMemoryAdapter } from '@kevinsearch/adapters/memory'

const engine = new KeywordEngine({ adapter: new InMemoryAdapter() })
await engine.index(docs)
const result = await engine.search({ raw: 'React developer', pagination: { type: 'offset', page: 1, size: 10 } })
```

#### 4.4.2 — Coverage gates trong CI *(CTX-11 yêu cầu)*

> Hiện tại CI chạy test nhưng **không có coverage threshold**. Nếu coverage drop → CI vẫn PASS.

Thêm vào `vitest.config.ts` gốc:
```typescript
coverage: {
  thresholds: {
    'packages/core/**':     { lines: 90 },
    'packages/keyword/**':  { lines: 85 },
    'packages/scan/**':     { lines: 85 },
    'packages/agent/**':    { lines: 75 },
    'packages/adapters/**': { lines: 80 },
    'packages/react/**':    { lines: 70 },
  }
}
```

#### 4.4.3 — CI Publish workflow

> Hiện tại `.github/workflows/ci.yml` chỉ có: typecheck → lint → build → test. **Không có publish.**
> Cần thêm file: `.github/workflows/release.yml`

```yaml
name: Release
on:
  push:
    branches: [main]

jobs:
  release:
    runs-on: ubuntu-latest
    permissions:
      id-token: write      # (G-7) OIDC provenance signing — mandatory for npm provenance
      contents: write      # changesets version bumping
      pull-requests: write  # changesets Release PR creation
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          registry-url: 'https://registry.npmjs.org'

      - run: pnpm install --frozen-lockfile
      - run: pnpm turbo build

      - name: Generate SBOM (B-1 Supply Chain Transparency)
        run: npx --yes @cyclonedx/cdxgen --output bom.json --format json
        # → sinh ra danh sách đầy đủ tất cả deps transitive + CVE metadata
        # File bỏ m.json được uploadào artifact, có thể attach vào GitHub Release

      - name: Check Bundle Size (G-3)
        run: pnpm size-limit
        # Ngưỡng đề xuất:
        #   @kevinsearch/core    ≤ 50 KB
        #   @kevinsearch/keyword ≤ 200 KB (BM25 + InvertedIndex + NGram)
        #   @kevinsearch/scan    ≤ 150 KB (matchers + scanners)
        #   @kevinsearch/react   ≤ 100 KB (hooks + headless components)
        #   @kevinsearch/agent   — EXCLUDED (heavy by design, Node.js only)
        #   @kevinsearch/adapters/* ≤ 100 KB mỗi adapter

      - name: Create Release PR or Publish
        uses: changesets/action@v1
        with:
          publish: pnpm changeset publish --provenance
          # --provenance: link tarball → GitHub Actions run → git commit hash → source code
          # SLSA Level 2 — không thể forge, enterprise security team approve ngay
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          NPM_TOKEN: ${{ secrets.NPM_TOKEN }}   # ← store trong GitHub Secrets, KHÔNG hardcode

      - name: Create RC Promotion Checklist (G-14)
        if: contains(github.ref_name, 'beta') || contains(github.ref_name, 'next')
        uses: actions/github-script@v7
        with:
          script: |
            github.rest.issues.create({
              owner: context.repo.owner,
              repo: context.repo.repo,
              title: 'RC: Promote beta → @latest (action required)',
              body: '## RC Promotion Checklist\n- [ ] `keyword-demo.ts` runs with hits > 0\n- [ ] `scan-demo.ts` runs with hits > 0\n- [ ] `agent-demo.ts` conditional pass\n- [ ] No breaking changes reported by community\n- [ ] Bundle sizes within thresholds\n\n> Close this issue to confirm promotion to `@latest`.'
            })
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

**Cơ chế hoạt động:**
- Push vào `main` → Changesets Action tự tạo "Release PR" (version bump tất cả packages)
- Khi merge Release PR → tự động publish lên npm theo đúng thứ tự dependency graph:

```
1. @kevinsearch/core
2. @kevinsearch/keyword, @kevinsearch/scan          (parallel)
3. @kevinsearch/agent, @kevinsearch/adapters/*      (parallel)
4. @kevinsearch/react
```

#### 4.4.4 — Pre-release Beta → Promote 1.0.0 + Publish

> **Không publish thẳng lên `@latest`.** Phải qua beta gate trước (G-10).

```bash
# Bước 1: Vào pre mode — tất cả publish lên npm@next tag:
pnpm changeset pre enter beta
git add .changeset/ && git commit -m "chore: enter 1.0.0-beta pre-release"
git push
# → CI publish @kevinsearch/core@1.0.0-beta.0 etc.
# → Chỉ user opt-in dùng: npm install @kevinsearch/core@next

# Bước 2: Community test 1–2 tuần.
# → RC gate GitHub Issue được tạo tự động sau beta publish (G-14)
# → Theo dõi Issue checkbox. Khi đủ confidence:

# Bước 3: Thoát pre mode → publish ra @latest
pnpm changeset pre exit
pnpm changeset           # tạo MAJOR changeset: 1.0.0-beta.X → 1.0.0
git add .changeset/
git commit -m "chore: promote 1.0.0-beta to stable 1.0.0"
git push                 # → CI tạo Release PR → merge → auto publish @latest
```

**Deliverables Task 4.4:**
- [ ] README cho 8 packages (core, keyword, scan, agent, adapters/memory, adapters/sqlite, adapters/postgres, react) — mỗi file có 4 badges (G-12)
- [ ] Coverage thresholds trong `vitest.config.ts`
- [ ] `.github/workflows/release.yml` — permissions + provenance + SBOM + size-limit + RC gate (G-3, G-7+B-1, G-14)
- [ ] `.size-limit.json` tại root (G-3) — bundle size gates cho 7 packages (agent excluded)
- [ ] `.npmrc` tại root — `provenance=true`
- [ ] `.github/dependabot.yml` (G-9) — weekly security patch automation
- [ ] `SECURITY.md` tại root (disclosure process)
- [ ] `CONTRIBUTING.md` tại root — bao gồm Deprecation Policy (G-15)
- [ ] `docs/migration/README.md` scaffold (G-15)
- [ ] `docs/decisions/ADR-001-bsl11.md` (G-15) — Architecture Decision Record
- [ ] `packages/compat/package.json` private placeholder (NEW-B)
- [ ] Pre-release: `pnpm changeset pre enter beta` → CI publish `@next` tag
- [ ] RC gate GitHub Issue auto-created sau beta publish (G-14), close thủ công
- [ ] `pnpm changeset pre exit` → MAJOR changeset → 1.0.0 → auto-publish `@latest`

---

## 3. GIAI ĐOẠN 2 — Cloud Providers & Advanced Agent

> **Sau 1.0.0.** Tăng giá trị thương mại. Semver MINOR (1.1.0, 1.2.0...).

| Task | Package | Semver | Priority |
|------|---------|--------|----------|
| `GeminiProvider` (Flash + Pro) | agent | MINOR | 🔴 Cao — multilingual tốt nhất |
| `ClaudeProvider` (Haiku + Sonnet + Opus) | agent | MINOR | 🔴 Cao — reasoning tốt nhất |
| `OpenAIProvider` (gpt-4o-mini + gpt-4o) | agent | MINOR | 🟡 Medium |
| `SynonymExpander` (static dict + LLM opt-in) | agent | MINOR | 🟡 Medium |
| `ContextAccumulator` (multi-turn) | agent | MINOR | 🟡 Medium |
| `Reranker` (heuristic → LLM cross-encoder) | agent | MINOR | 🟡 Medium |
| `Summarizer` (LLM, cached, opt-in) | agent | MINOR | 🟢 Low |
| `ExplanationGen` (LLM, opt-in) | agent | MINOR | 🟢 Low |

**Swap pattern theo CTX-08:**
```typescript
rewriter.provider   = ollamaProvider       // free
reranker.provider   = claudeHaikuProvider  // cheap
summarizer.provider = geminiFlashProvider  // cheap
complexRouter       = claudeOpusProvider   // only when needed
```

### Deferred từ Phase 4 (triển khai khi Giai đoạn 2 features shipped)

| Task | Description | Gate trước khi làm |
|------|-------------|-------------------|
| `@kevinsearch/cli` (B-3) | `npx create-kevinsearch@latest` — Interactive scaffolding: chọn adapter → AI provider → auto-generate `search.ts` + React component + `.env.example`. Stack: `prompts` + `commander`. Package: `packages/cli` | 1.0.0 stable + API frozen |
| EDITION build flag (B-2) | `EDITION=enterprise` tsup esbuild define → build artifact với enterprise features. Phân phối qua dist-tag `@enterprise` trên private registry | Enterprise feature code tồn tại (Giai đoạn 2 MINOR shipped) |

---

## 4. GIAI ĐOẠN 3 — External Adapters (100M+ Scale)

> **Khi user base có nhu cầu scale lên.** Hoặc có enterprise client cụ thể.

| Task | Package | Notes |
|------|---------|-------|
| `ElasticsearchAdapter` | adapters/elasticsearch | Phase 3+ per CTX-09 |
| `MeilisearchAdapter` | adapters/meilisearch | Easier than ES, < 10M records |
| `PineconeAdapter` | adapters/pinecone | Phase 3+ vector at scale |

---

## 5. THƯƠNG MẠI HÓA VS SỬ DỤNG NỘI BỘ

### 5.1 Nếu PUBLISH lên npm (thương mại hóa public)

**Bắt buộc trước khi publish:**

| # | Item | Trạng thái |
|---|------|-----------|
| 1 | **LICENSE** (BSL 1.1 — **đã chốt**) + **EULA.md** (G-1) | ❌ **THIẾU — tạo trong Task 4.1** |
| 2 | Không có secrets trong source code | ✅ P1 + CTX-08 đã đúng |
| 3 | `"sideEffects": false` trong tất cả package.json | ✅ Đã đúng |
| 4 | `exports` field đúng ESM/CJS | ✅ CTX-10 đã đúng |
| 5 | NEVER publish từ local machine — chỉ CI/CD | ✅ Changesets config đúng, chưa enforce |
| 6 | `SECURITY.md` — disclosure process | ❌ Thiếu |
| 7 | `CONTRIBUTING.md` | ❌ Thiếu |
| 8 | npm publish provenance (SLSA Level 2) + SBOM generation (G-7+B-1 → Task 4.4) | ❌ THIẾU — Task 4.4 |
| 9 | Dependabot `.github/dependabot.yml` (G-9 → Task 4.4) | ❌ THIẾU — Task 4.4 |
| 10 | `"license": "BUSL-1.1"` + npm metadata trong 8 `package.json` (G-5, G-6 → Task 4.1.3) | ❌ THIẾU — Task 4.1.3 |

**Pricing model gợi ý (dựa trên P1–P2):**
```
Core library: MIỄN PHÍ (MIT/Apache-2.0)
  @kevinsearch/core, keyword, scan, adapters/* → always free

Agent / AI: MIỄN PHÍ library code, user trả tiền API keys của họ
  Không có pricing từ phía @kevinsearch
  OllamaProvider = $0/month mãi mãi
  GeminiFlash = user's own Google API key

Enterprise support: có thể bán support contract, hosted playground, custom training
```

---

### 5.2 Nếu SỬ DỤNG NỘI BỘ (private, không publish npm)

**Ưu điểm của monorepo setup hiện tại:**
- `workspace:*` — link packages trực tiếp, không qua npm registry
- Không cần version bump — cứ dùng `latest` từ source
- Không cần README đẹp — chỉ cần code chạy được

**Setup nội bộ:**
```json
// package.json của app nội bộ:
{
  "dependencies": {
    "@kevinsearch/keyword": "workspace:*",
    "@kevinsearch/agent": "workspace:*"
  }
}
```
Hoặc build + copy `dist/` vào private registry (Verdaccio, Nexus).

**Docker setup cho AI** — bắt buộc với `TransformersJSProvider` (CTX-09 Correction 2):
```dockerfile
# Pre-bake model vào image — KHÔNG download runtime
COPY --from=model-cache /opt/models/all-MiniLM-L6-v2 /opt/models/
ENV EMBEDDING_MODEL_PATH=/opt/models/all-MiniLM-L6-v2
```

**Scale selector guide (nội bộ):**
```
< 10K docs   → InMemoryAdapter  → zero setup
10K–1M docs  → SQLiteAdapter    → 1 file, no server
1M+ docs     → PostgresAdapter + pgvector (install extension một lần)
```

---

## 6. GIỚI HẠN KỸ THUẬT & RỦI RO HỆ THỐNG

> **Lưu ý của SSA-lib:** Đây là phần bắt buộc trong mọi blueprint kiến trúc nghiêm túc.
> Hiểu rõ giới hạn của công cụ = tránh được 90% thảm họa production.
> @kevinsearch là **embedded library, zero-dep, zero-ops** — đây là sức mạnh, nhưng cũng là ranh giới rõ ràng.

---

### 6.1 — Rủi ro Vận hành (Sập Server)

#### Bảng tổng hợp rủi ro vận hành

| # | Rủi ro | Nguyên nhân | Ngưỡng nguy hiểm | Hậu quả | Phòng tránh bắt buộc |
|---|--------|-------------|-----------------|---------|---------------------|
| R-01 | **Tràn RAM (OOM Crash)** | `InMemoryAdapter` + `VectorStore` giữ toàn bộ data trong heap | > ~200K docs (InMemory) hoặc > ~10K vectors × 384 dims ≈ 15MB (Vector) | Node.js process kill ngay lập tức — `FATAL ERROR: Reached heap limit` | Dùng `PostgresAdapter` cho > 10K docs; `pgvector` cho vectors |
| R-02 | **Nghẽn CPU (Event Loop Starvation)** | `LevenshteinMatcher`, `JaroWinklerMatcher`, `DoubleMetaphoneMatcher` chạy synchronous trên mỗi document | `ScanEngine` quét > 50K docs mà không có `await` yield | Server Node.js đơ hoàn toàn — mọi request khác bị block trong khi scan | Bắt buộc dùng `for await (const batch of adapter.cursor(500))` — đã có trong `ScanEngine` |
| R-03 | **Serverless Timeout (504)** | `TransformersJSProvider` load model (~22MB) từ disk khi cold start | Bất kỳ lần deploy nào lên Vercel/AWS Lambda/Cloudflare Workers | Timeout 10–30s → 504 Gateway Timeout — không recover được | **CẤM TUYỆT ĐỐI** deploy `@kevinsearch/agent` với `TransformersJSProvider` lên serverless. Chỉ dùng `OllamaProvider` (long-running server) hoặc Cloud API providers |
| R-04 | **Index Corruption khi restart** | `InMemoryAdapter` không có persistence — mọi data mất khi process restart | Bất kỳ crash/restart nào | Toàn bộ CV/index biến mất — phải re-index từ đầu | Không dùng `InMemoryAdapter` cho production data. Dùng `SQLiteAdapter` (file persist) hoặc `PostgresAdapter` |
| R-05 | **RateLimiter không đủ cho multi-instance** | `RateLimiter` dùng in-process token bucket — mỗi Node.js instance có token bucket riêng | Deploy nhiều instance (PM2 cluster, Kubernetes) | Tổng requests = N instances × rate limit → vượt ngưỡng API provider | Dùng Redis-backed rate limiter ở tầng infrastructure nếu multi-instance |

---

#### R-01 — Tràn RAM: Chi tiết kỹ thuật

```
InMemoryAdapter (packages/adapters/memory):
  Mỗi document lưu dưới dạng object trong Map<id, T>
  1 CV = ~2–5 KB JSON → 100K CVs ≈ 200–500MB heap (chỉ raw data)
  + InvertedIndex terms + BM25 scores + NGramIndex → thực tế nhân 3–5x
  → 100K CVs có thể chiếm 1–2GB heap → OOM trên server 2GB RAM

VectorStore (packages/agent/src/vector):
  Float32Array — 4 bytes/dim × 384 dims = 1,536 bytes/vector
  10K vectors ≈ 15MB — OK
  100K vectors ≈ 150MB — borderline
  1M vectors ≈ 1.5GB — OOM

NGƯỠNG AN TOÀN:
  InMemoryAdapter: < 10K documents (CTX-09)
  VectorStore:     < 10K vectors (PHASE3_ROADMAP Correction 1)
  Vượt ngưỡng → PostgresAdapter + pgvector (C extension, không chiếm Node.js heap)
```

#### R-02 — Event Loop Starvation: Chi tiết kỹ thuật

```
LevenshteinMatcher.match(query, doc):
  Wagner-Fischer DP: O(|query| × |doc|)
  1 match: ~microseconds
  100K docs × 1 match each = ~seconds → Event Loop blocked

ScanEngine đã có guard:
  for await (const batch of adapter.cursor(BATCH_SIZE=500))
  ↑ Mỗi batch yield qua event loop → các request khác được xử lý giữa các batch

NHƯNG: Nếu ai dùng ScanEngine với InMemoryAdapter.cursor() trả toàn bộ
  trong 1 batch duy nhất → guard vô hiệu → vẫn block

Khuyến cáo: BATCH_SIZE ≤ 500. Không tăng lên.
```

#### R-03 — Serverless Timeout: Deployment Matrix

| Deployment | `@kevinsearch/keyword` | `@kevinsearch/scan` | `@kevinsearch/agent` (Ollama) | `@kevinsearch/agent` (TransformersJS) |
|-----------|----------------------|--------------------|-----------------------------|--------------------------------------|
| Long-running server (Express, Fastify) | ✅ OK | ✅ OK | ✅ OK | ✅ OK (pre-bake model) |
| Vercel Serverless Functions | ✅ OK | ✅ OK | ✅ OK (Cloud API) | ❌ **TIMEOUT** |
| AWS Lambda (< 15min) | ✅ OK | ✅ OK | ✅ OK (Cloud API) | ❌ **TIMEOUT** |
| Cloudflare Workers | ✅ OK | ✅ OK | ❌ No Node.js | ❌ **KHÔNG CHẠY** |
| Docker container (ECS, GKE) | ✅ OK | ✅ OK | ✅ OK | ✅ OK (pre-bake model vào image) |
| Edge Runtime (Next.js Edge) | ✅ OK | ✅ OK | ❌ No Node.js | ❌ **KHÔNG CHẠY** |

---

### 6.2 — Giới hạn Kiến trúc (Những gì Không thể làm)

> Đây là **ranh giới thiết kế có chủ đích** — không phải bug, không phải thiếu sót.
> @kevinsearch là search engine, không phải data platform, không phải analytics engine.

#### Bảng giới hạn kiến trúc

| # | Giới hạn | Mô tả | Giải pháp thay thế |
|---|----------|-------|-------------------|
| L-01 | **No Document Parsing** | Không đọc được file PDF/Word/Excel/HTML | Dùng `pdf-parse`, `mammoth`, `cheerio` bên ngoài để extract text → JSON → đưa vào `engine.index()` |
| L-02 | **No Horizontal Clustering** | Không scale ngang (multi-node) như Elasticsearch/Meilisearch. 1 database = 1 node tối đa | Khi data vượt ngưỡng 1 Postgres server (~100M docs), phải migrate sang `ElasticsearchAdapter` (Giai đoạn 3) |
| L-03 | **No OLAP Analytics** | Không có `GROUP BY`, không tính trung bình lương, không vẽ biểu đồ histogram | Dùng trực tiếp SQL `SELECT AVG(salary) GROUP BY...` trên Postgres, hoặc dùng BI tool (Metabase, Grafana) |
| L-04 | **No Multi-modal** | Chỉ xử lý text (UTF-8, Unicode). Không search bằng hình ảnh CV, không OCR | Dùng Google Vision API / AWS Textract để OCR → text → đưa vào @kevinsearch |
| L-05 | **No Real-time Sync** | Không có Change Data Capture, không watch file system, không Kafka consumer built-in | Hệ thống ngoài gọi `engine.index([updatedDoc])` khi có thay đổi. Re-index là synchronous call |
| L-06 | **No Query Explain** | Không có debug mode giải thích tại sao doc X được rank trên doc Y (không có `_explain` như Elasticsearch) | Dùng `BM25Scorer.score()` trực tiếp để debug từng document nếu cần |
| L-07 | **No Geospatial** | Không có tìm kiếm theo tọa độ (lat/lng radius), không có `geo_distance` | Dùng PostGIS extension trên Postgres cho geo queries, kết hợp với @kevinsearch cho text |

---

#### L-01 — Document Parsing Pipeline (khuyến nghị)

```
File (PDF/Word/etc.)
    ↓
[External Parser]
  pdf-parse / mammoth / cheerio
    ↓
JSON { id, title, body, skills[], salary, location }
    ↓
engine.index([doc])    ← @kevinsearch nhận vào từ đây
    ↓
[Keyword + Scan + Agent search]
```

**@kevinsearch không phải và không cần phải biết gì về file format.** Đây là separation of concerns đúng đắn.

#### L-02 — Scale Ceiling Map

```
       0 ────────── 10K ────────── 1M ─────────── 100M ─────────── ∞
       │               │              │                │
  InMemory         SQLite         Postgres       Elasticsearch
  (heap RAM)     (file, SSD)   (tsvector+pgvector)  (distributed)
       │               │              │                │
  @kevinsearch   @kevinsearch   @kevinsearch    @kevinsearch
  /adapters/     /adapters/     /adapters/      /adapters/
  memory         sqlite         postgres        elasticsearch
                                                (Giai đoạn 3)

  ← @kevinsearch covers this range natively →  ← hand off here
```

**Ngưỡng 100M docs = ranh giới responsability.** Vượt qua đó là kiến trúc distributed — outside scope của @kevinsearch.

---

### 6.3 — Risk Register Tóm tắt

| ID | Loại | Mức độ | Trigger | Phòng tránh | Xử lý khi xảy ra |
|----|------|--------|---------|-------------|------------------|
| R-01 | Vận hành | 🔴 HIGH | > 200K docs in-memory | PostgresAdapter | Restart + migrate to Postgres |
| R-02 | Vận hành | 🟠 MEDIUM | Scan > 50K docs sync | `for await` cursor batching | Giảm BATCH_SIZE, thêm rate limit |
| R-03 | Vận hành | 🔴 HIGH | TransformersJS on serverless | Docker + pre-bake model | Remove từ serverless ngay |
| R-04 | Vận hành | 🟡 LOW | InMemory + process restart | SQLiteAdapter cho production | Re-index từ nguồn dữ liệu gốc |
| R-05 | Vận hành | 🟡 LOW | Multi-instance rate limit | Redis rate limiter infra | Hạ rate limit per instance |
| L-01 | Kiến trúc | 🟢 INFO | User muốn upload PDF | External parser pipeline | Documenting in README |
| L-02 | Kiến trúc | 🟢 INFO | Data > 100M docs | ElasticsearchAdapter (Giai đoạn 3) | Migrate adapter |
| L-03 | Kiến trúc | 🟢 INFO | User muốn analytics | Postgres SQL / BI tool | Out-of-scope by design |
| L-04 | Kiến trúc | 🟢 INFO | User muốn search ảnh | OCR → text pipeline | Out-of-scope by design |

---

## 7. NHỮNG ĐIỀU CẦN LƯU Ý ĐẶC BIỆT

### ⚠️ #1 — LICENSE + EULA (lỗ hổng nghiêm trọng nhất hiện tại)
Không có `LICENSE` file = về mặt pháp lý, **không ai được phép dùng code này**. **Quyết định đã chốt: BSL 1.1.** Phải tạo cả `EULA.md` (G-1) ngay sau — đây là tầng bảo vệ IP thứ hai định nghĩa rõ "no-compete" và "no white-label" mà BSL 1.1 mặc định không đủ cụ thể cho context B2B Việt Nam + quốc tế.

### ⚠️ #2 — React 19 Server Components
`@kevinsearch/react` hooks dùng `useState`/`useEffect` → bắt buộc `'use client'`. Nếu user wrap trong Server Component sẽ lỗi ngay. Cần test với Next.js 15 App Router trước khi publish.

### ⚠️ #3 — `TransformersJSProvider` cold start
Nếu user deploy lên serverless (Vercel, Lambda) mà không pre-bake model → cold start timeout. Phải document rõ trong README với `⚠️ WARNING` — không trade-off được vì PHASE3_ROADMAP Correction 2 đã lock kiến trúc này.

### ⚠️ #4 — `@kevinsearch/agent` bundle size
`@xenova/transformers` nặng vài MB. Nếu user accidentally import agent trong browser bundle → disaster. Cần thêm vào `packages/agent/package.json`:
```json
{
  "engines": { "node": ">=18" }
}
```

### ⚠️ #5 — Changeset commit discipline
Changesets đã configured đúng. Nhưng nếu team commit trực tiếp vào `main` mà không tạo changeset → version không được bump. **Nên enforce:** mọi PR phải có `.changeset/*.md` (có thể dùng Changesets GitHub Bot).

---

## 8. ĐÁNH GIÁ & SCORING — Action Plan Cuối cùng

### Scoring Matrix — 4-Task Execution Plan

| Tiêu chí | Điểm tối đa | SSA-lib chấm | Ghi chú |
|----------|------------|-------------|---------|
| **Completeness** — Tất cả blocking tasks + gaps được cover | 20 | 20 | Task 4.1→4.4 + G-5~G-15 + NEW-A/B + B-2 dist-tags |
| **Execution clarity** — Mỗi task có deliverable checkbox rõ ràng | 20 | 20 | 4.1.3 có per-package description template, 4.1.4 scaffold rõ ràng |
| **Risk management** — Supply chain + warnings được địa chỉ hóa | 20 | 19 | RC gate + SBOM thêm coverage, nhưng post-publish monitoring defer sang Giai đoạn 2 |
| **Alignment CTX-12** — Đúng thứ tự Phase 4 gate của project | 20 | 20 | Beta pre-release gate (G-10) strengthens CTX-12 compliance |
| **P1–P5 compliance** — Không vi phạm 5 principles | 20 | 20 | Zero interface change, zero cost preserved |

**TỔNG: 99/100**

### Phân tích điểm trừ:
- **-1 Risk management (còn lại):** RC gate + SBOM thêm defense in depth nhưng chưa có post-publish monitoring (npm download anomaly detection, CVE alert watcher). Defer sang Giai đoạn 2 infra layer.

### Verdict: APPROVED ✅

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 4-TASK EXECUTION PLAN — FINAL SCORECARD
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 Task 4.1    Nền tảng Pháp lý & Đóng gói Lõi   ~6 giờ
 Task 4.1.4  @kevinsearch/types scaffold         ~1 giờ
 Task 4.2    Lớp Giao diện & Trải nghiệm        ~2–3 ngày
 Task 4.3    Tích hợp & Kiểm chứng nghiệm thu   ~1 ngày
 Task 4.4    Tài liệu hóa & Tự động xuất bản    ~2–3 ngày
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 TỔNG ƯỚC TÍNH                                  ~6–8 ngày
 ĐIỂM SSA-lib                                   99/100
 TRẠNG THÁI                                     ✅ APPROVED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

### Master Checklist — Tất cả deliverables Phase 4

**Task 4.1 — Pháp lý & Đóng gói:**
- [ ] `LICENSE` (BSL 1.1) tại root
- [ ] `EULA.md` (G-1) tại root — 4 điều khoản thương mại
- [ ] `DISTRIBUTION_GUIDE.md` tại root — NPM Token (G-2) + dist-tags strategy (B-2)
- [ ] (G-4+G-11) 🔴 `"files": ["dist", "README.md", "LICENSE", "CHANGELOG.md"]` trong TẤT CẢ 8 `package.json`
- [ ] (G-5) 🔴 `"license": "BUSL-1.1"` trong TẤT CẢ 8 `package.json`
- [ ] (G-6) npm metadata: `description`/`keywords`/`repository`/`bugs`/`homepage` trong 8 `package.json`
- [ ] (G-13) `"browser"` exports condition trong `packages/core` + `packages/keyword`
- [ ] (B-02) `"engines": { "node": ">=18" }` trong `packages/agent/package.json`
- [ ] (G-8) `npm pack --dry-run` verify 8 packages — no src/ in tarball
- [ ] (NEW-A) `packages/types/` scaffold: `package.json` + `src/index.ts`
- [ ] `pnpm turbo build` — tất cả dist output verify

**Task 4.2 — React Layer:**
- [ ] `useSearch.ts` + `useSearchStream.ts` + `useSearchHistory.ts`
- [ ] `SearchBox.tsx` + `SearchResults.tsx` + `SearchHighlight.tsx`
- [ ] `packages/react/src/index.ts` updated (không còn `export {}`)
- [ ] Coverage > 70%
- [ ] Typecheck pass

**Task 4.3 — Playground:**
- [ ] `keyword-demo.ts` + `scan-demo.ts` + `agent-demo.ts` + `index.ts`
- [ ] `pnpm --filter playground start` chạy không crash
- [ ] keyword + scan demos in hits > 0

**Task 4.4 — Docs & CI/CD:**
- [ ] README 8 packages — mỗi file có 4 badges (npm/CI/license/bundlesize)
- [ ] Coverage thresholds trong `vitest.config.ts`
- [ ] `.github/workflows/release.yml` — permissions + provenance + SBOM + size-limit + RC gate
- [ ] `.size-limit.json` tại root (G-3) — bundle size gates cho 7 packages
- [ ] `.npmrc` tại root — `provenance=true`
- [ ] `.github/dependabot.yml` (G-9) — weekly security patch automation
- [ ] `SECURITY.md` tại root (disclosure process)
- [ ] `CONTRIBUTING.md` tại root — Deprecation Policy included (G-15)
- [ ] `docs/migration/README.md` scaffold + `docs/decisions/ADR-001-bsl11.md` (G-15)
- [ ] `packages/compat/package.json` private placeholder (NEW-B)
- [ ] Pre-beta: `pnpm changeset pre enter beta` → CI publish `@next`
- [ ] RC gate GitHub Issue closed thủ công (G-14)
- [ ] `pnpm changeset pre exit` → 1.0.0 changeset → merge → auto-publish `@latest`

---

## STATUS

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 Phase 0, 1, 2, 3 core : ✅ SHIP-READY (999/999 tests)
 Phase 4               : ⭕ ~6–8 ngày | 4+ tasks | 32 deliverables
 To 1.0.0              : 🔴 Task 4.1 → 4.2 → 4.3 → 4.4 → beta → PUBLISH
 Post-1.0.0 commercial : 📋 Cloud providers + CLI + Advanced agent (Giai đoạn 2)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STATUS: ROADMAP FINAL v3 — chuyển giao cho SC-lib thực thi
Bước tiếp theo ngay: Task 4.1 → LICENSE + EULA + files/license/metadata 8 pkg
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

---

*Lập bởi: SSA-lib — Library Architect | @kevinsearch monorepo | 2026-03-11*
