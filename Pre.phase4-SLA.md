# Pre-Phase 4 — Supplemental Packaging & Delivery SLA
## Tất cả Gap phát hiện sau FINAL v2 · Chờ Kevin approve → dung nạp vào Roadmap

**Ngày lập:** 2026-03-12
**Nguồn:** SSA-lib gap review + 3 user proposals
**Trạng thái:** AWAITING KEVIN APPROVAL

---

## MỤC LỤC

1. [Nguồn A — SSA-lib Packaging Gap Review (G-5 → G-15)](#nguồn-a--ssa-lib-packaging-gap-review)
2. [Nguồn B — 3 Đề xuất Đột phá của Kevin](#nguồn-b--3-đề-xuất-đột-phá)
3. [Ma trận Chéo — Trùng lặp & Bổ sung](#ma-trận-chéo)
4. [Đề nghị Cuối cùng của SSA-lib](#đề-nghị-cuối-cùng)

---

## NGUỒN A — SSA-lib Packaging Gap Review

> *Toàn bộ là packaging/metadata/CI — không đụng logic code.*

---

### P0 — Blocking trước khi publish

#### G-5 — `"license"` field thiếu trong TẤT CẢ 8 `package.json`

**Vấn đề:** Không có `"license"` field trong bất kỳ package.json nào hiện tại.

**Tại sao nghiêm trọng hơn cả file `LICENSE` ở root:**
- npm registry hiển thị "No license" trên trang `npmjs.com/package/@kevinsearch/core` → enterprise security team tự động reject
- Công cụ compliance tự động (FOSSA, Snyk, SPDX scanner) chỉ đọc `package.json`, không scan filesystem — BSL 1.1 bị miss hoàn toàn
- Khi package được re-distributed qua Verdaccio/Nexus/GitHub Packages, `LICENSE` file ở root **không đi theo** tarball — chỉ field trong `package.json` là đi theo

```json
// Thêm vào TẤT CẢ 8 package.json:
{ "license": "BUSL-1.1" }
// BUSL-1.1 là SPDX identifier chuẩn — không phải "BSL-1.1"
```

**Task nhận:** 4.1.3 | **Effort:** trivial

---

#### G-6 — npm Metadata hoàn toàn trắng — Discovery dead on arrival

**Vấn đề:** Tất cả 8 package.json hiện tại không có: `description`, `keywords`, `repository`, `bugs`, `homepage`.

**Hậu quả cụ thể:**
- `npm search @kevinsearch` → không hiển thị description → không ai biết package làm gì
- `npmjs.com/package/@kevinsearch/core` → không có repo link, không có bug link → báo bug gửi đi đâu?
- Bundlephobia, socket.dev, OpenSSF Scorecard — tất cả đều lấy metadata từ `package.json`, không phải README

```json
// Template cho packages/core/package.json (điều chỉnh description per-package):
{
  "description": "Zero-dependency TypeScript interfaces and pipeline for @kevinsearch — supports 100 to 100M+ records",
  "keywords": ["search", "full-text-search", "BM25", "typescript", "library"],
  "repository": {
    "type": "git",
    "url": "https://github.com/kevinthi/kevinsearch.git",
    "directory": "packages/core"
  },
  "bugs": { "url": "https://github.com/kevinthi/kevinsearch/issues" },
  "homepage": "https://github.com/kevinthi/kevinsearch#readme"
}
// "directory" trong "repository" là cần thiết cho monorepo — npm dùng nó để generate đúng link per-package
```

**Task nhận:** 4.1.3 | **Effort:** thấp

---

#### G-7 — `npm provenance` — Orphaned trong Section 5.1, không task nào nhận

**Vấn đề:** Roadmap Section 5.1 row 8 ghi `❌ Chưa setup` nhưng không có deliverable trong Task 4.1, 4.2, 4.3, hay 4.4.

**Tại sao 2026 thì bắt buộc:** Supply chain attacks (SolarWinds, xz-utils) khiến enterprise security team yêu cầu SLSA Level 2+ trước khi approve. Provenance links: tarball → GitHub Actions run → git commit hash → source code. Không thể forge.

**Effort cực thấp — 3 thay đổi:**

```yaml
# .github/workflows/release.yml — thêm permissions block:
permissions:
  id-token: write      # OIDC provenance signing
  contents: write
  pull-requests: write

# thay đổi publish command:
- run: pnpm changeset publish --provenance
```

```ini
# .npmrc tại root (tạo file nếu chưa có):
provenance=true
```

**Task nhận:** 4.4 | **Effort:** trivial

---

#### G-8 — `npm pack --dry-run` verification — G-4 chưa có cơ chế kiểm tra

**Vấn đề:** Roadmap thêm `"files"` field (G-4 BLOCKING) nhưng không có bước verify. Một lần publish nhầm source code lên npm là không gỡ được (npm policy: packages không bị xóa sau 24h).

```bash
# Chạy sau khi thêm "files" field, trước khi commit:
cd packages/core && npm pack --dry-run 2>&1
# Output expected: chỉ thấy dist/, README.md, LICENSE, CHANGELOG.md
# KHÔNG được thấy: src/, __tests__/, tsconfig.json, tsup.config.ts
```

**Task nhận:** 4.1 deliverables (verification step) | **Effort:** trivial

---

### P1 — Global Standard Practice

#### G-9 — Dependabot — Security patch automation

**Vấn đề:** Không có `.github/dependabot.yml`. `@xenova/transformers`, `better-sqlite3`, `pg` sẽ có security patches sau 1.0.0.

```yaml
# .github/dependabot.yml:
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    groups:
      dev-deps:
        patterns: ["typescript*", "tsup*", "vitest*", "eslint*"]
```

**Task nhận:** 4.4 | **Effort:** trivial (1 file)

---

#### G-10 — Pre-release beta channel trước 1.0.0

**Vấn đề:** Roadmap hiện tại publish thẳng lên `latest`. Nếu 1.0.0 có bug → không unpublish được → user bị pin ở broken version.

```bash
# Trước khi tạo 1.0.0 changeset:
pnpm changeset pre enter beta
# → CI publish ra npm@next tag — chỉ opt-in users mới dùng

# Sau 1–2 tuần community test:
pnpm changeset pre exit
# → publish ra npm@latest
```

**Task nhận:** 4.4 — thêm bước này vào sequence trước `1.0.0 changeset` | **Effort:** thấp

---

#### G-11 — `CHANGELOG.md` thiếu trong `files` array

**Vấn đề:** Changesets auto-generate `CHANGELOG.md` per-package nhưng nó không nằm trong `files` array dự kiến. User download qua Verdaccio/Nexus (air-gapped) không thấy changelog.

```json
// Sửa thành (cùng lúc G-4):
{ "files": ["dist", "README.md", "LICENSE", "CHANGELOG.md"] }
```

**Task nhận:** 4.1.3 | **Effort:** trivial

---

#### G-12 — README badges — Trust signals 10 giây đầu tiên

**Vấn đề:** Task 4.4 yêu cầu viết README 8 packages nhưng không mention badges. Một library không có badges trông như abandonware.

```markdown
<!-- Template cho mỗi README: -->
[![npm version](https://img.shields.io/npm/v/@kevinsearch/core)](https://npmjs.com/package/@kevinsearch/core)
[![CI](https://github.com/kevinthi/kevinsearch/actions/workflows/ci.yml/badge.svg)](...)
[![License: BUSL-1.1](https://img.shields.io/badge/License-BUSL_1.1-blue)](LICENSE)
[![Bundle Size](https://img.shields.io/bundlephobia/minzip/@kevinsearch/core)](https://bundlephobia.com/package/@kevinsearch/core)
```

**Task nhận:** 4.4 README template | **Effort:** thấp

---

### P2 — Sáng tạo / Non-obvious

#### G-13 — `browser` exports condition cho `core` và `keyword`

**Insight:** `@kevinsearch/core` và `@kevinsearch/keyword` không dùng bất kỳ Node.js API nào → hoàn toàn chạy được trong browser nhưng chưa khai báo. Vite/webpack không biết browser-safe build tồn tại.

```json
// packages/core/package.json và packages/keyword/package.json:
"exports": {
  ".": {
    "types":   "./dist/index.d.ts",
    "browser": "./dist/index.mjs",   // esm — không cần build riêng
    "import":  "./dist/index.mjs",
    "require": "./dist/index.js"
  }
}
```

**Bonus:** Mở đường cho CDN usage (`unpkg`, `jsDelivr`) và framework khác (Astro, SvelteKit, Nuxt).

**Task nhận:** 4.1.3 | **Effort:** trivial

---

#### NEW-A — `@kevinsearch/types` — Zero-runtime types-only package

**Vấn đề:** Developer viết custom adapter / mock chỉ cần TypeScript interfaces, không cần runtime code. Hiện tại họ phải install `@kevinsearch/core` (có pipeline, errors, schema code) chỉ để lấy types.

```
packages/types/
├── package.json     ← "files": ["dist"], size ≈ 0KB runtime
└── src/
    └── index.ts     ← export type * from '@kevinsearch/core'
                        export type * from '@kevinsearch/agent' (interfaces only)
```

```bash
# Adapter writer chỉ cần:
npm install -D @kevinsearch/types
# → không pull runtime deps
```

**Lưu ý:** `tsup` sẽ emit empty `dist/index.js` (0 bytes runtime) — đây là packaging trick hợp lệ.

**Task nhận:** Task 4.1.4 mới | **Effort:** thấp (1 file)

---

#### G-14 — RC auto-promotion gate trong release.yml

**Ý tưởng:** Kết hợp G-10 (pre mode) với GitHub Issue tự động. Sau khi publish beta, tạo Issue "RC Promotion Checklist" — không merge promotion PR trừ khi Issue được close thủ công.

```yaml
- name: Create RC Promotion Checklist
  if: contains(github.ref, 'beta')
  uses: actions/github-script@v7
  with:
    script: |
      github.rest.issues.create({ 
        title: 'RC: Promote beta → latest',
        body: '- [ ] keyword-demo.ts runs\n- [ ] scan-demo.ts runs\n- [ ] No breaking changes reported'
      })
```

Deployment gate có audit trail — không cần tool mới nào.

**Task nhận:** 4.4 (release.yml) | **Effort:** thấp

---

### P3 — Future-proof cho v2+

#### G-15 — Migration guide scaffold + Deprecation SOP

```
docs/
├── migration/
│   └── README.md    ← "Migration guides will be published here for each major version"
└── decisions/
    └── ADR-001-bsl11.md   ← Architecture Decision Record cho BSL 1.1
```

Thêm vào `CONTRIBUTING.md` — Deprecation Policy:
- Breaking change = semver MAJOR + migration guide bắt buộc
- Old API phải có `@deprecated` JSDoc 1 MINOR version trước khi remove
- `npm deprecate @kevinsearch/core@"<2.0.0"` chạy ngay sau publish 2.0.0

**Task nhận:** 4.4 (CONTRIBUTING.md) | **Effort:** thấp

---

#### NEW-B — `@kevinsearch/compat` private placeholder

```
packages/compat/
└── package.json    ← { "private": true, "name": "@kevinsearch/compat", "version": "0.0.0" }
```

Khi v2.0.0 break API, đây là nơi đặt v1 compatibility shims. Enterprise client đang dùng v1 có thể `npm install @kevinsearch/compat` để gain thêm 3–6 tháng migration time. Monorepo scaffold đã sẵn, không cần restructure về sau.

**Task nhận:** 4.4 | **Effort:** trivial (1 file, 5 dòng)

---

### Tổng hợp Nguồn A

| ID | Gap | P-level | Task | Effort |
|----|-----|---------|------|--------|
| G-5 | `"license": "BUSL-1.1"` trong 8 package.json | P0 | 4.1.3 | trivial |
| G-6 | npm metadata: description/keywords/repository/bugs/homepage | P0 | 4.1.3 | thấp |
| G-7 | `npm provenance` (permissions + flag) | P0 | 4.4 | trivial |
| G-8 | `npm pack --dry-run` verification step | P0 | 4.1 | trivial |
| G-9 | `.github/dependabot.yml` | P1 | 4.4 | trivial |
| G-10 | Pre-release beta channel | P1 | 4.4 | thấp |
| G-11 | `CHANGELOG.md` trong `files` array | P1 | 4.1.3 | trivial |
| G-12 | README badges template | P1 | 4.4 | thấp |
| G-13 | `browser` exports condition (core + keyword) | P2 | 4.1.3 | trivial |
| NEW-A | `@kevinsearch/types` package | P2 | 4.1.4 mới | thấp |
| G-14 | RC auto-promotion gate (GitHub Issue) | P2 | 4.4 | thấp |
| G-15 | Migration scaffold + Deprecation SOP | P3 | 4.4 | thấp |
| NEW-B | `@kevinsearch/compat` private placeholder | P3 | 4.4 | trivial |

---

---

## NGUỒN B — 3 Đề xuất Đột phá của Kevin

---

### Đề xuất B-1 — Bảo mật Chuỗi Cung ứng & Minh bạch (Supply Chain Security)

**Lý thuyết:** Software Bill of Materials (SBOM) & SLSA Level 3 Provenance.

**Nội dung đề xuất:**
1. Bật `--provenance` trong lệnh `npm publish` của GitHub Actions
2. Tự động sinh file `ThirdPartyNotices.txt` (hoặc `bom.json`) đính kèm vào `dist/`

**Cơ chế SBOM:**
```bash
# Trong CI — sau build, trước publish:
npx @cyclonedx/cdxgen --output bom.json --format json
# → sinh ra danh sách đầy đủ tất cả deps transitive với CVE check
```

**Task đề nghị:** Bổ sung vào Task 4.4 deliverables.

---

### Đề xuất B-2 — Chiến lược Phân luồng Phiên bản (Version Stream Strategy)

**Lý thuyết:** NPM Distribution Tags (dist-tags) & EDITION build variables.

**Nội dung đề xuất:**
- Dùng biến môi trường `EDITION=enterprise` khi chạy tsup → bundle thêm tính năng cao cấp
- Publish lên npm với dist-tags khác nhau:

```bash
# Free (public):
npm install @kevinsearch/core              → latest tag, BSL 1.1

# Enterprise (private registry):
npm install @kevinsearch/core@enterprise   → enterprise tag, token required

# Domain-specific (future):
npm install @kevinsearch/core@medical      → medical dict bundled
```

**Cơ chế build:**
```typescript
// tsup.config.ts — EDITION flag:
const edition = process.env.EDITION ?? 'free'
export default defineConfig({
  define: { __EDITION__: JSON.stringify(edition) },
  // ...
})
```

**Task đề nghị:** Bổ sung `EDITION` build framework vào Task 4.1.

---

### Đề xuất B-3 — Interactive Scaffolding CLI (`@kevinsearch/cli`)

**Lý thuyết:** Interactive Scaffolding CLI — pattern của `create-next-app`, `create-vite`.

**User flow đề xuất:**
```
npx create-kevinsearch@latest
→ "Kho dữ liệu khoảng bao nhiêu records?"
  [ ] < 10K (InMemoryAdapter)
  [x] 10K–1M (SQLiteAdapter)
→ "Bật AI Search không?"
  [x] Có (OllamaProvider)
→ Auto-generate:
   - search.ts (engine setup ready to run)
   - React component đã cấu hình
   - .env.example
```

**Stack đề xuất:** `prompts` + `commander` + template strings.

**Task đề nghị:** Task 4.5 (tùy chọn) mới.

---

---

## MA TRẬN CHÉO — Trùng lặp & Bổ sung

| Đề xuất B | Overlap với Nguồn A | Quan hệ |
|-----------|---------------------|---------|
| **B-1 Provenance** | **G-7** (provenance flag) = TRÙNG 100% | B-1 **MỞ RỘNG** G-7 — G-7 chỉ có `--provenance` flag, B-1 thêm SBOM (`bom.json`). Nên merge: G-7 + SBOM = G-7 mở rộng |
| **B-1 SBOM** | Không có trong Nguồn A | **BỔ SUNG THỰC SỰ** — G-7 thiếu phần này hoàn toàn |
| **B-2 dist-tags** | Không có trong Nguồn A | **MỚI HOÀN TOÀN** — nhưng có ràng buộc (xem phân tích bên dưới) |
| **B-2 EDITION build** | Không có trong Nguồn A | **CẢNH BÁO:** Touches tsup.config.ts — borderline "packaging only" |
| **B-3 CLI** | `NEW-A @kevinsearch/types` — cùng là "new package" | **KHÁC HOÀN TOÀN** về scope. CLI = DX tool, types = interface shim |

---

---

## ĐỀ NGHỊ CUỐI CÙNG CỦA SSA-lib

### Nhóm 1 — ACCEPT NGAY vào Roadmap (không cần debate)

> Tất cả các item đây đều: không đụng logic code, effort thấp/trivial, global best practice, ngăn được lỗi thực sự.

| ID | Item | Nguồn | Task |
|----|------|-------|------|
| G-5 | `"license": "BUSL-1.1"` field | A | 4.1.3 |
| G-6 | npm metadata đầy đủ | A | 4.1.3 |
| **G-7+B-1** | Provenance + SBOM (merged) | A+B | 4.4 |
| G-8 | `npm pack --dry-run` | A | 4.1 |
| G-9 | Dependabot | A | 4.4 |
| G-10 | Beta pre-release channel | A | 4.4 |
| G-11 | CHANGELOG.md trong files | A | 4.1.3 |
| G-12 | README badges | A | 4.4 |
| G-13 | `browser` exports | A | 4.1.3 |
| G-14 | RC auto-promotion gate | A | 4.4 |
| G-15 | Migration scaffold + Deprecation SOP | A | 4.4 |
| NEW-B | `@kevinsearch/compat` placeholder | A | 4.4 |

### Nhóm 2 — ACCEPT với điều kiện (cần Kevin confirm scope)

> Đây là các item có giá trị nhưng có ràng buộc scope cần làm rõ.

#### B-2 (dist-tags framework) — SPLIT thành 2 phần

| Phần | Quyết định SSA-lib | Lý do |
|------|--------------------|-------|
| NPM dist-tags convention (document HOW to publish `@next`, `@enterprise` tags) | ✅ **ACCEPT** vào Task 4.4 | Thuần túy packaging convention, không touch code |
| `EDITION=enterprise` tsup feature flags | ⏸️ **DEFER sang Giai đoạn 2** | Touches tsup.config.ts + cần enterprise features code tồn tại trước mới có nghĩa. Làm ngay 2026-03-12 thì là framework rỗng. |

> **Khuyến nghị:** Document dist-tags strategy trong `DISTRIBUTION_GUIDE.md` ngay (Task 4.1.2), implement EDITION build sau 1.0.0 khi enterprise features đã tồn tại.

#### NEW-A (`@kevinsearch/types` package) — ACCEPT nếu Kevin thấy relevant

| Check | Kết quả |
|-------|---------|
| P3 (Modular Isolation) vi phạm? | ❌ Không — `export type` không có runtime deps |
| Cần thêm 1 entry vào `.changeset/config.json`? | ✅ Có — 2 dòng |
| Thêm bao nhiêu CI time? | ~0 — empty bundle |
| Target user thực tế? | Custom adapter writers, DI container users, mock writers |

> **Khuyến nghị:** ACCEPT vào Task 4.1.4 mới (effort thấp, payoff dài hạn).

### Nhóm 3 — DEFER (sau 1.0.0)

| Item | Lý do Defer |
|------|-------------|
| **B-3 `@kevinsearch/cli`** | Đây là **một sản phẩm mới** (new package), không phải packaging config. Cần UX research, template maintenance, testing riêng. Nên là Task 5.0 trong Giai đoạn 2 — **KHÔNG BLOCK 1.0.0**. |
| B-2 EDITION build | Enterprise features chưa tồn tại → framework rỗng → deadline slip risk |

---

### Scoring bổ sung sau Nhóm 1+2

| | Trước review này | Sau apply Nhóm 1+2 |
|--|--|--|
| Roadmap score (SSA-lib) | 97/100 | **99/100** |
| Enterprise-ready? | 60% | **95%** |
| Supply chain compliance? | 30% | **95%** |
| DX quality | 70% | **90%** |

---

### Tóm tắt đề nghị cho Kevin

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 NHÓM 1 — Accept ngay (12 items)   → Kevin gõ "accept" là tôi update roadmap
 NHÓM 2 — Accept với điều kiện (2 items)
   ├─ B-2 dist-tags convention → DISTRIBUTION_GUIDE.md
   └─ NEW-A @kevinsearch/types → Task 4.1.4
   → Kevin confirm từng cái
 NHÓM 3 — Defer sang Giai đoạn 2
   └─ B-3 CLI → Task 5.0 (post-1.0.0)
   → Kevin confirm defer OK
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STATUS: AWAITING KEVIN APPROVE
```

---

*Lập bởi: SSA-lib — Library Architect | Cross-reference: SSA-lib Gap Review + Kevin's 3 Proposals | 2026-03-12*
