# AuditV0 — @kevinsearch TỔNG KIỂM TOÁN TÀN KHỐC TOÀN HỆ THỐNG
## Phase 0, 1, 2, 3 — Biên bản Chính thức

**Ngày kiểm toán:** 2026-03-11
**Phiên bản mã nguồn:** Pre-stable (0.x.x)
**Tổng tests:** 999/999 PASS | 49 test files | 0 failures
**Thời gian chạy tests:** 2.43s

---

## MỤC LỤC

1. [Hội đồng Kiểm toán — 4 Agent Personas](#1-hội-đồng-kiểm-toán)
2. [Tổng quan Kết quả](#2-tổng-quan-kết-quả)
3. [Phase 0 — Core Foundation](#3-phase-0--core-foundation)
4. [Phase 1 — Keyword Engine](#4-phase-1--keyword-engine)
5. [Phase 2 — Scan Engine & Database Adapters](#5-phase-2--scan-engine--database-adapters)
6. [Phase 3 — Agent & Vector Engine](#6-phase-3--agent--vector-engine)
7. [Kiểm toán Tích hợp Xuyên Phase](#7-kiểm-toán-tích-hợp-xuyên-phase)
8. [Phán quyết Cuối cùng](#8-phán-quyết-cuối-cùng)

---

## 1. HỘI ĐỒNG KIỂM TOÁN

| # | Persona | Chuyên môn | Tiêu điểm |
|---|---------|------------|-----------|
| 🧠 | **V8 Memory Profiler** | Rò rỉ bộ nhớ, Big O, Call stack, Float32Array allocation | Map/Set cleanup trong clear(), reverse index O(), Promise.all memory pressure, FIFO cache eviction |
| 📐 | **Applied Mathematician** | BM25, L2 Norm, Dot Product, RRF, Cosine Similarity | Chia cho 0, rank 1-based vs 0-based, dimension mismatch, zero-vector, IDF edge case |
| 🗡️ | **Offensive Security Researcher** | SQL Injection, Prototype Pollution, ReDoS, XSS, LLM Prompt Injection | Parameterized queries, tableName validation, RegExp guard, Highlighter output, cleanLLMJson |
| 👔 | **HR Tech Product Owner** | Nghiệp vụ tuyển dụng, mất dữ liệu CV, kết quả tìm kiếm sai | Tìm "React developer" mà mất CV? Re-index ghi đè? Clear() có xoá hết? Fallback khi AI chết? |

---

## 2. TỔNG QUAN KẾT QUẢ

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 PHASE    PACKAGE              TESTS    CRITICAL   WARNING   PASS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 0        core                 75/75    0          0         ✅
 0        adapters/memory      24/24    0          0         ✅
 1        keyword              230/230  0          1         ⚠️
 2        scan                 247/247  0          0         ✅
 2        adapters/postgres    110/110  0          0         ✅
 2        adapters/sqlite      47/47    0          0         ✅
 3        agent                266/266  0          0         ✅
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 TỔNG                          999/999  0          1
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

**KẾT LUẬN SƠ BỘ:** Hệ thống sạch đáng kể. 0 CRITICAL bug. 1 WARNING duy nhất (Highlighter XSS — xem chi tiết bên dưới).

---

## 3. PHASE 0 — CORE FOUNDATION

### 3.1 packages/core

**Files kiểm toán:** `errors.ts` · `interfaces.ts` · `index.ts` · `testing.ts` · `EventBus.ts` · `PipelineRunner.ts` · `SchemaMapper.ts`

| Agent | Phát hiện | Xếp loại |
|-------|----------|----------|
| 🧠 V8 Memory | `EventBus` dùng `Map<key, Set<Listener>>` → O(1) add/remove. `off()` xoá đúng listener, không tích luỹ. **Caller phải tự gọi `off()`** — đây là design đúng (caller owns lifetime). | 100% PASS |
| 🧠 V8 Memory | `PipelineRunner` chạy tuần tự, step N lỗi → dừng ngay (fail-fast). SearchError re-throw, error khác wrap thành `PIPELINE_STEP_FAILED`. | 100% PASS |
| 📐 Mathematician | Interfaces `ISearchEngine<T>`, `IQuery`, `IResult<T>` — pure type contracts, không có runtime logic → không có lỗi toán. Discriminated union `Pagination` đúng kiểu. | 100% PASS |
| 🗡️ Security | `SearchError` có `Object.setPrototypeOf(this, new.target.prototype)` → `instanceof` work đúng qua transpiler boundaries. Không có prototype pollution vector. | 100% PASS |
| 👔 HR Tech PO | Khi pipeline step lỗi giữa chừng → lỗi văng ra caller ngay, không nuốt im lặng. Nhà tuyển dụng sẽ thấy error message rõ ràng. | 100% PASS |

**PHÁN QUYẾT PHASE 0 CORE: 100% PASS — Nền tảng vững chắc.**

---

### 3.2 packages/adapters/memory

**File kiểm toán:** `index.ts` (InMemoryAdapter)

| Agent | Phát hiện | Xếp loại |
|-------|----------|----------|
| 🧠 V8 Memory | `Map<id, doc>` store — `insert()`, `delete()`, `clear()` đều O(1) amortized. Cursor pagination dùng `slice()` → O(k) per batch, đúng. | 100% PASS |
| 🗡️ Security | RegExp filter operator bọc trong `try-catch` → ReDoS safe. 14 filter operators đều có type guard. `jsonpath` trả `false` thay vì crash. | 100% PASS |
| 👔 HR Tech PO | Empty dataset → trả `[]`. Cursor quá cuối → trả batch đầu (by design). Không có trường hợp nào mất CV. | 100% PASS |

**PHÁN QUYẾT ADAPTERS/MEMORY: 100% PASS.**

---

### 3.3 packages/adapters/sqlite

**File kiểm toán:** `SQLiteAdapter.ts` · `index.ts`

| Agent | Phát hiện | Xếp loại |
|-------|----------|----------|
| 🗡️ Security | **SQL Injection:** TẤT CẢ dynamic values dùng `?` placeholder (prepared statements). Table name hardcoded `'documents'`, column name hardcoded `'id'`/`'data'`. | 100% PASS |
| 🧠 V8 Memory | Keyset pagination (`WHERE id > ? ORDER BY id ASC LIMIT ?`) → O(1) lookup, không dùng OFFSET. Last batch: `rows.length < batchSize → break`. | 100% PASS |

**PHÁN QUYẾT ADAPTERS/SQLITE: 100% PASS.**

---

### 3.4 packages/adapters/postgres

**File kiểm toán:** `PostgresAdapter.ts` · `index.ts`

| Agent | Phát hiện | Xếp loại |
|-------|----------|----------|
| 🗡️ Security | **tableName validation regex:** `/^[a-zA-Z_][a-zA-Z0-9_]*$/` → chỉ cho phép PostgreSQL identifier hợp lệ. Sau validation, mọi query dùng `$1, $2, $3` parameterized. **Transaction safety:** BEGIN → COMMIT → ROLLBACK đúng thứ tự, client released trong `finally`. | 100% PASS |
| 🧠 V8 Memory | Async generator `cursor()` dùng keyset pagination. Empty dataset → 0 rows, break loop. Cursor `WHERE id > ''` → trả tất cả (đúng vì `'' < all strings`). Connection released in finally → no leak. | 100% PASS |
| 👔 HR Tech PO | Transaction rollback on error → data integrity preserved. Nếu insert 1000 CV mà lỗi ở CV #500, tất cả rollback → không có trạng thái giữa chừng. | 100% PASS |

**PHÁN QUYẾT ADAPTERS/POSTGRES: 100% PASS.**

---

## 4. PHASE 1 — KEYWORD ENGINE

### 4.1 packages/keyword

**Files kiểm toán (16 files):**
- **Engine:** `KeywordEngine.ts`
- **Index:** `InvertedIndex.ts` · `NGramIndex.ts` · `BM25Scorer.ts`
- **Pipeline:** `Tokenizer.ts` · `Normalizer.ts` · `StopWordFilter.ts` · `Stemmer.ts`
- **Post:** `Highlighter.ts` · `FacetAggregator.ts` · `Paginator.ts`
- **Query:** `QueryParser.ts`
- **Ranking:** `Ranker.ts` · `FieldBooster.ts` · `RecencyBooster.ts`

#### Tổng quan từng Agent:

---

**🧠 V8 Memory Profiler:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| InvertedIndex.ts | `remove()` dùng reverseIndex `Map<docId, Set<term>>` → **O(t_d)** per document (chỉ iterate terms của doc đó), **KHÔNG** O(T) scan toàn bộ index. `clear()` dọn cả `reverseIndex`. | ✅ PASS |
| NGramIndex.ts | Cùng pattern reverseIndex → `remove()` là **O(G_d)** per document. `Array.from()` cho Unicode-safe gram generation. | ✅ PASS |
| KeywordEngine.ts | `evaluateNode()` có depth guard `depth > 50 → throw SearchError('INVALID_QUERY')`. Tất cả 6 recursive calls truyền `depth + 1`. `clear()` dọn sạch 6 resources (adapter, invertedIndex, ngramIndex, bm25, docStore, termFieldMap). Re-index: remove stale trước khi add mới → idempotent. | ✅ PASS |
| Tokenizer.ts | Module-level `segmenterCache: Map<locale, Intl.Segmenter>` → tạo 1 lần per locale, tái sử dụng vĩnh viễn. Fallback locale `'en'`. | ✅ PASS |
| FacetAggregator.ts | O(n×k + k·m·log(m)) — hợp lý cho Phase 1. | ✅ PASS |

---

**📐 Applied Mathematician:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| BM25Scorer.ts | **k1=1.2, b=0.75** — đúng Robertson et al. 1994 (Okapi BM25). **Chia cho 0 guards:** (1) `docCount === 0 → return 0`, (2) `tf <= 0 → return 0`, (3) `avgdl > 0` guard → nếu avgdl=0 thì `lengthNorm = 1`, mẫu số = `tf + k1×1 ≠ 0`. **IDF edge case:** df=0 (impossible in practice) → `ln(N/0.5)` tự nhiên an toàn. | ✅ PASS |
| RecencyBooster.ts | `e^(-λ×daysOld)` decay. NaN guard trên cả 3 loại date input (Date/number/ISO). Future dates → `Math.max(0, daysOld)` clamp. λ=0 → no decay (acceptable). Large daysOld → e^(large negative) → 0 (safe). | ✅ PASS |

---

**🗡️ Offensive Security Researcher:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| Highlighter.ts | **XSS vector phát hiện → ĐÃ SỬA.** escapeHTML() applied. Xem [W-01]. | ✅ FIXED |
| QueryParser.ts | Boolean parser dùng recursive descent: `parseOr → parseNot → parseAnd → parsePrimary` (≤4 stack levels). Vòng lặp xử lý tokens, không đệ quy sâu. Trailing operators handled gracefully. | ✅ PASS |
| Normalizer.ts | Vietnamese `đ` (U+0111) manual replace trước NFD + combining mark strip. Unicode-safe. | ✅ PASS |

---

**👔 HR Tech Product Owner:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| KeywordEngine.ts | Re-indexing cùng docId → remove stale + add mới → CV update không mất data. `clear()` reset toàn bộ → đúng behavior. Search trên empty index → `{ hits: [], total: 0 }`. | ✅ PASS |
| Paginator.ts | Over-range page → trả `[]` (empty result), không crash. Cursor check → `SearchError`. Nhà tuyển dụng lật trang quá cuối → thấy "hết kết quả", không crash app. | ✅ PASS |

---

### W-01 — Highlighter XSS (~~WARNING~~ → FIXED ✅)

**Agent phát hiện:** 🗡️ Offensive Security Researcher

**File:** `packages/keyword/src/post/Highlighter.ts` — `buildSnippet()` method

**Mô tả kỹ thuật:**
```typescript
// Line ~137:
result += '<mark>' + text.slice(markStart, markEnd) + '</mark>'
// Line ~143:
result += text.slice(cursor, winEnd)
```

Nội dung document được chèn thẳng vào output HTML **không qua HTML-encode**. Nếu document chứa `<`, `>`, `&`, `"` → output trở thành malformed HTML. Nếu consumer set output qua `innerHTML`, XSS xảy ra.

**Attack vector ví dụ:**
```typescript
// Document: { text: '<img src=x onerror=alert(1)>' }
// Search: 'img'
// Highlight output: '<mark><img src=x onerror=alert(1)></mark>'
// Consumer: element.innerHTML = highlight → XSS fires
```

**Tại sao ĐÂY LÀ WARNING, không phải CRITICAL:**
Theo định nghĩa Thiết Quân Luật:
- CRITICAL = crash Node.js / sai toán / rò rỉ bộ nhớ nặng
- **XSS không crash Node.js** — nó là lỗi browser-side rendering
- Đây là **thư viện**, không phải web app → consumer chịu trách nhiệm sanitize
- Nhiều search library (Elasticsearch, Algolia) cũng trả raw `<em>` tags

**Tuy nhiên**, output có `<mark>` tags → ngụ ý "dùng với innerHTML". Đây là "pit of failure" — cách dùng hiển nhiên (innerHTML) lại không an toàn.

**Cách sửa khuyến nghị:**
```typescript
const escape = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Thay:
result += '<mark>' + text.slice(markStart, markEnd) + '</mark>'
// Bằng:
result += '<mark>' + escape(text.slice(markStart, markEnd)) + '</mark>'
```

**Hoặc:** Document rõ trong JSDoc rằng output CHƯA được HTML-encode, consumer PHẢI tự sanitize.

---

**🔧 BẢN VÁ ĐÃ ÁP DỤNG (2026-03-11):**
```typescript
// packages/keyword/src/post/Highlighter.ts
function escapeHTML(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

// buildSnippet() — tất cả 3 điểm chèn text đã được escape:
// 1. Text trước match:  escapeHTML(text.slice(cursor, range.start))
// 2. Text trong <mark>: '<mark>' + escapeHTML(text.slice(markStart, markEnd)) + '</mark>'
// 3. Text sau match:    escapeHTML(text.slice(cursor, winEnd))
```
**Tests sau vá:** 230/230 keyword PASS (19 Highlighter tests ✅) · 999/999 toàn monorepo PASS.

---

**PHÁN QUYẾT PHASE 1 KEYWORD: ~~1 WARNING~~ → 0 WARNING. W-01 ĐÃ SỬA. 100% PASS.**
**BM25, InvertedIndex, NGramIndex, QueryParser, Ranker — tất cả đều chính xác toán học và an toàn bộ nhớ.**

---

## 5. PHASE 2 — SCAN ENGINE & DATABASE ADAPTERS

### 5.1 packages/scan

**Files kiểm toán (15 files):**
- **Engine:** `ScanEngine.ts`
- **Matchers:** `RegexMatcher.ts` · `GlobMatcher.ts` · `ExactMatcher.ts` · `LevenshteinMatcher.ts` · `JaroWinklerMatcher.ts` · `TrigramMatcher.ts` · `DoubleMetaphoneMatcher.ts` · `PhoneticMatcher.ts` · `IMatcher.ts`
- **Scanners:** `RangeScanner.ts` · `ExistenceScanner.ts` · `JSONPathScanner.ts` · `IScanner.ts`

#### Tổng quan từng Agent:

---

**🧠 V8 Memory Profiler:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| ScanEngine.ts | Streaming batches (500 docs) → không load toàn bộ dataset vào RAM. `for await (const batch of adapter.cursor(BATCH_SIZE))` → GC thu hồi batch cũ trước khi batch mới load. async iterator pattern đúng. | ✅ PASS |

---

**📐 Applied Mathematician:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| LevenshteinMatcher.ts | Wagner-Fischer DP đúng. Space O(2×n) (1-D rolling arrays). Early termination khi `rowMin > maxDistance`. | ✅ PASS |
| JaroWinklerMatcher.ts | Jaro formula `(m/|s₁| + m/|s₂| + (m−t/2)/m) / 3` — đúng Jaro 1989. Winkler prefix `l ≤ 4`, `p ≤ 0.25` — đúng Winkler 1990. Transposition counting đúng. | ✅ PASS |
| TrigramMatcher.ts | Padding `"  " + lower + " "` — khớp pg_trgm PostgreSQL. Jaccard = `|A ∩ B| / |A ∪ B|`. Empty set → 1.0 (vacuous truth — đúng convention). | ✅ PASS |
| DoubleMetaphoneMatcher.ts | `Array.from(upper)` — Unicode-safe (tách by code point, không phải UTF-16 unit). Phonetic rules (GN/KN prefix, SCH/CH/CZ) toàn diện. | ✅ PASS |
| PhoneticMatcher.ts (Soundex) | Consonant codes đúng. Digit collapse: `collapsed[last] !== digit` → chỉ add khi khác code trước. Padding 3 digits an toàn cho input ngắn. | ✅ PASS |

---

**🗡️ Offensive Security Researcher:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| RegexMatcher.ts | **Tuyệt phẩm ReDoS defense.** 2 lớp bảo vệ: (1) Pattern ≤500 chars + nested quantifier detection, (2) Input ≤5000 chars. Cả hai throw `INVALID_QUERY`. `lastIndex` reset giữa calls. | ✅ PASS |
| GlobMatcher.ts | Tất cả regex metacharacters (`\`, `.`, `^`, `$`, `[`, `]`, etc.) được escape TRƯỚC khi glob wildcard substitution (`*`→`.*`, `?`→`.`). Không có regex injection vector. | ✅ PASS |
| RangeScanner.ts | `Number.isNaN(value)` guard → NaN không qua được range check. | ✅ PASS |

---

**👔 HR Tech Product Owner:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| ScanEngine.ts | Scan trên empty dataset → kết quả rỗng, không crash. Filter có thể kết hợp AND/OR/NOT. Nhà tuyển dụng tìm "lương > 2000 AND vị trí = Hà Nội" → hoạt động đúng qua FilterClause AST. | ✅ PASS |

---

**PHÁN QUYẾT PHASE 2: 100% PASS — Toàn bộ Scan Engine và Database Adapters không có lỗi nào.**

---

## 6. PHASE 3 — AGENT & VECTOR ENGINE

### 6.1 packages/agent

**Files kiểm toán (18 files):**
- **Engine:** `AgentEngine.ts`
- **Vector:** `VectorStore.ts` · `EmbeddingGenerator.ts` · `HybridScorer.ts`
- **Understanding:** `IntentDetector.ts` · `EntityExtractor.ts` · `QueryClassifier.ts` · `LanguageDetector.ts` · `TaskDecomposer.ts` · `LLMRewriter.ts`
- **Providers:** `OllamaProvider.ts` · `TransformersJSProvider.ts`
- **Safeguards:** `FallbackChain.ts` · `RateLimiter.ts` · `ResponseCache.ts`
- **Interfaces:** `ILLMProvider.ts` · `IEmbeddingProvider.ts` · `types.ts`

#### Tổng quan từng Agent:

---

**🧠 V8 Memory Profiler:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| VectorStore.ts | `Float32Array` → ~4 bytes/element vs ~8 bytes V8 heap → tiết kiệm 50% RAM. `Map<id, Float32Array>` store. `clear()` gọi `_store.clear()` → GC thu hồi tất cả Float32Array. 10K vectors × 384 dims ≈ 15MB RAM — acceptable. | ✅ PASS |
| EmbeddingGenerator.ts | FIFO cache eviction: `Map.keys().next()` lấy key cũ nhất (Map preserve insertion order) → `delete(oldest)` trước `set(new)`. Cache size configurable, default 1000 entries. `clearCache()` method có mặt. | ✅ PASS |
| AgentEngine.ts | `_docMap: Map<string, T>` — `index()` dùng `_docMap.set(id, doc)` → Map.set ghi đè entry cũ, **KHÔNG tạo ghost document**. `clear()` gọi `_docMap.clear()` + `vectorStore?.clear()`. Không có memory leak khi re-index 100K docs liên tục. | ✅ PASS |
| AgentEngine.ts | `_routeAggregate()` dùng `Promise.all(subTasks.map(...))` — TaskDecomposer trả tối đa ~3-10 subtasks (LLM output bound). Không có memory explosion risk thực tế. | ✅ PASS |
| ResponseCache.ts | SHA-256(model+prompt) → key. TTL check on read → stale entries evicted. `clear()` method. | ✅ PASS |
| RateLimiter.ts | Token bucket: `tokensToAdd = (elapsed/windowMs) * capacity`, cap tại capacity. Single-threaded Node.js → no race condition. | ✅ PASS |

---

**📐 Applied Mathematician:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| VectorStore.ts | **Dot Product cho L2-normalized vectors = Cosine Similarity**: `cos(θ) = A·B / (‖A‖ × ‖B‖) = A·B / (1×1) = A·B`. Công thức đúng. `Math.min(a.length, b.length)` → không tràn mảng, kết quả correct cho vectors cùng chiều (invariant: EmbeddingGenerator normalize tất cả). | ✅ PASS |
| EmbeddingGenerator.ts | **L2 Normalization:** `norm = √(Σ v[i]²)` rồi `v/norm` — đúng chính xác. **Zero-vector guard:** `norm === 0 → return [...vector]` → trả copy, không crash, không NaN. Zero vector không có hướng → không thể normalize → trả nguyên — toán học đúng. | ✅ PASS |
| HybridScorer.ts | **RRF formula Cormack et al. 2009:** `RRF(d) = Σ 1/(k + rank(d))`. Code: `rank = zeroIdx + 1` → **1-based rank đúng spec**. `k = 60` (empirically validated). Accumulation: `scoreMap.set(id, (scoreMap.get(id) ?? 0) + rrf)` → **cộng dồn đúng** khi document xuất hiện ở nhiều result lists. Nếu 1 CV vừa có trong Keyword vừa có trong Vector → điểm RRF = 1/(60+rank_kw) + 1/(60+rank_vec) → **đúng nghĩa cộng dồn**. | ✅ PASS |

---

**🗡️ Offensive Security Researcher:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| TaskDecomposer.ts | **cleanLLMJson regex:** `/```(?:json)?\s*([\s\S]*?)\s*```/i` — (1) JSON bọc markdown → extract inner content đúng. (2) **JSON trần (bare, không fence):** regex `.exec()` trả `null` → fallthrough tới `return raw.trim()` → **KHÔNG mất dữ liệu**. `JSON.parse` bọc trong `try/catch`, fallback tới `[{intent:'semantic', query}]`. **isSubTask() type guard** validate từng element. Toàn bộ `decompose()` bọc ngoài try/catch. **NEVER throws.** | ✅ PASS |
| LLMRewriter.ts | Cùng pattern `cleanLLMJson()`. Array validation `every(s => typeof s === 'string')`. Fallback `[query]` on any error. **NEVER throws.** | ✅ PASS |
| OllamaProvider.ts | `fetch()` bọc try/catch → SearchError('PROVIDER_CALL_FAILED'). HTTP status check `!response.ok`. Stream: `reader.releaseLock()` trong finally. NDJSON: split on newline, validate each JSON chunk. | ✅ PASS |
| TransformersJSProvider.ts | **P1 compliance:** `localModelPath` required, throw nếu empty. `local_files_only: true` → không gọi HuggingFace CDN. Concurrent dedup via `_initPromise`. | ✅ PASS |
| FallbackChain.ts | Empty providers array → throw 'PROVIDER_NOT_CONFIGURED'. All exhausted → throw 'PROVIDER_CALL_FAILED' with count. Console.warn mỗi failure. | ✅ PASS |

---

**👔 HR Tech Product Owner:**

| File | Phát hiện | Xếp loại |
|------|----------|----------|
| AgentEngine.ts | Nhà tuyển dụng hỏi câu phức tạp ("senior React developer ở Hà Nội, lương > 2000") → (1) QueryClassifier route đúng intent, (2) TaskDecomposer chia nhỏ, (3) Promise.all chạy song song các sub-query, (4) HybridScorer gộp kết quả. **Nếu AI chết** (Ollama down, VectorStore throw) → `try/catch` trong `_routeSemantic()` → fallback mượt mà về KeywordEngine. **Người dùng vẫn nhận được kết quả keyword thay vì crash.** | ✅ PASS |
| AgentEngine.ts | `classifier === undefined` → intent default `'keyword'`. `rewriter === undefined` → keyword search thẳng raw query. `vectorStore === undefined` → semantic fallback về keyword. **Tất cả optional components degrade gracefully → P1 Zero Cost preserved.** | ✅ PASS |

---

**PHÁN QUYẾT PHASE 3: 100% PASS — Agent Engine, Vector Math, RRF, LLM Parser đều chính xác.**

---

## 7. KIỂM TOÁN TÍCH HỢP XUYÊN PHASE

### 7.1 Nút thắt cổ chai: Phase 3 gọi Phase 1/2

**Câu hỏi:** Khi `AgentEngine.search()` nhận aggregate intent, nó gọi `TaskDecomposer` rồi `Promise.all` chạy `keywordEngine.search()` nhiều lần. Có Race Condition hay cạn kiệt Memory không?

**🧠 V8 Memory Profiler phán quyết:**

```
AgentEngine._routeAggregate():
  1. decomposer.decompose(raw) → SubTask[] (3-10 tasks thực tế)
  2. Promise.all(subTasks.map(t => keywordEngine.search({raw: t.query})))
```

- `KeywordEngine.search()` là **stateless read** — không mutate InvertedIndex
- Nhiều search chạy song song trên CÙNG InvertedIndex → **không có race condition** vì:
  - JavaScript single-threaded → Promise.all interleave tại `await` points, không parallel thực sự
  - InvertedIndex chỉ bị mutate bởi `index()` và `remove()`, không bởi `search()`
- Memory: mỗi search tạo tạm Set<docId> + scores array → 10 song song = ~10x memory → vẫn nhỏ
- **VERDICT:** An toàn. Không có Race Condition. Memory acceptable.

---

### 7.2 Sự sống sót của Trùm Cuối (AgentEngine fallback)

**Câu hỏi:** Khi VectorStore hoặc EmbeddingGenerator ném lỗi, AgentEngine có THỰC SỰ nuốt lỗi và fallback mượt mà không?

**🗡️ Security + 🧠 Memory cùng phán quyết:**

```typescript
// AgentEngine._routeSemantic() — line 334-370:
try {
  const queryVec = await embeddingGenerator.embed(raw)     // có thể throw
  const vecResults = vectorStore.search(queryVec, size)    // có thể throw
  const vectorHits = vecResults.flatMap(...)
  const keywordResult = await keywordEngine.search(...)
  return hybridScorer.mergeAndRank([keywordResult], [vectorResult])
} catch (err) {
  console.warn('[AgentEngine] Vector search failed — degrading to keyword:', err)
  return this._opts.keywordEngine.search({ raw, pagination })  // ← FALLBACK
}
```

- `try` block bao trùm TOÀN BỘ vector stack (embed → search → flatMap → merge)
- `catch` không phân biệt error type → **bắt TẤT CẢ** (SearchError, TypeError, RangeError, bất kỳ gì)
- Return type `IResult<T>` — cả hai nhánh (try success / catch fallback) đều trả đúng contract
- **Console.warn chứ không console.error** — correct severity (degradation, not crash)
- **VERDICT:** Fallback hoạt động 100%. Error từ VectorStore/EmbeddingGenerator KHÔNG BAO GIỜ văng ra caller.

**Bằng chứng từ test suite:**
```
✓ AgentEngine > intent='semantic' — VectorStore throws → keyword fallback
  ✓ returns keyword result when vectorStore.search throws
  ✓ returns keyword result when embeddingGenerator.embed throws
  ✓ metadata.stream is still 3 after vector fallback
```

---

### 7.3 Toán học Phase 3 — Tổng hợp

**📐 Applied Mathematician phán quyết thống nhất:**

| Câu hỏi | Kết quả | Chứng cứ |
|---------|---------|---------|
| L2 Norm crash khi Zero-vector? | **KHÔNG.** `norm === 0 → return [...vector]` | EmbeddingGenerator.ts line 121-122 |
| Dot Product crash khi chiều khác nhau? | **KHÔNG.** `Math.min(a.length, b.length)` giới hạn loop. Invariant: EmbeddingGenerator normalize tất cả cùng dimensions. | VectorStore.ts line 169 |
| RRF rank 1-based đúng? | **ĐÚNG.** `rank = zeroIdx + 1` | HybridScorer.ts line 128 |
| CV vừa Keyword vừa Vector có cộng dồn? | **ĐÚNG.** `scoreMap.set(id, (scoreMap.get(id) ?? 0) + rrf)` — Map accumulate đúng | HybridScorer.ts line 130 |

---

### 7.4 Sức chống chịu LLM Parser

**🗡️ Offensive Security Researcher phán quyết:**

| Tình huống | Hành vi | An toàn? |
|-----------|---------|---------|
| LLM trả JSON bọc ` ```json ... ``` ` | Regex extract inner → parse → validate | ✅ |
| LLM trả JSON trần (bare, no fence) | Regex `.exec()` = null → `raw.trim()` → parse | ✅ |
| LLM trả JSON object (không phải array) | `!Array.isArray(parsed)` → fallback | ✅ |
| LLM trả `null` / `[]` / mixed array | Filtered by `isSubTask()` → `valid.length === 0` → fallback | ✅ |
| LLM trả text vô nghĩa | `JSON.parse` throw → outer catch → fallback | ✅ |
| LLM network timeout / provider crash | Outer try/catch → fallback `[{intent:'semantic', query}]` | ✅ |

**Chuỗi phòng thủ 3 lớp:**
1. `cleanLLMJson()` — strip markdown, bare JSON passthrough
2. `JSON.parse` + `isSubTask()` type guard + `Array.isArray` check
3. Outer `try/catch` — fallback guaranteed

**VERDICT:** cleanLLMJson **KHÔNG BAO GIỜ** mất dữ liệu. Pipeline **KHÔNG BAO GIỜ** throws.

---

## 8. PHÁN QUYẾT CUỐI CÙNG

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  BIÊN BẢN KIỂM TOÁN — @kevinsearch v0.x.x
  Hội đồng: V8 Memory · Applied Math · Offensive Security · HR Tech PO
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  ╔═══════════════════════════════════════════════════════════════════════╗
  ║                                                                     ║
  ║   CRITICAL BUGS:  0                                                 ║
  ║   WARNINGS:       0  (W-01: Highlighter XSS — ĐÃ SỬA ✅)          ║
  ║   TESTS:          999/999 PASS                                     ║
  ║                                                                     ║
  ╚═══════════════════════════════════════════════════════════════════════╝

  DESIGN PRINCIPLES COMPLIANCE:
  ┌──────────────────────────────────────────────────────────────────────┐
  │ P1 ZERO COST BY DEFAULT    ✅  Stream 1+2: zero HTTP calls.        │
  │                                 Stream 3: local-only defaults.      │
  │                                 All AI components optional.         │
  │ P2 GRADUAL UPGRADE         ✅  ILLMProvider + IEmbeddingProvider    │
  │                                 fully swappable.                    │
  │ P3 MODULAR ISOLATION       ✅  No cross-package imports.            │
  │                                 agent uses ISearchEngine interface.  │
  │ P4 INTERFACE STABILITY     ✅  ISearchEngine, IQuery, IResult       │
  │                                 unchanged since Phase 0.            │
  │ P5 ALGORITHM CORRECTNESS   ✅  BM25 cited Robertson 1994.           │
  │                                 RRF cited Cormack 2009.             │
  │                                 L2 Norm mathematically correct.     │
  │                                 Wagner-Fischer, Jaro-Winkler,       │
  │                                 Soundex, DoubleMetaphone — all      │
  │                                 implement original specs exactly.   │
  └──────────────────────────────────────────────────────────────────────┘

  MODULE SCORECARD:
  ┌────────────────────────┬───────────┬──────────────────────────────┐
  │ Package                │ Verdict   │ Notes                        │
  ├────────────────────────┼───────────┼──────────────────────────────┤
  │ @kevinsearch/core      │ 100% PASS │ Nền tảng vững chắc           │
  │ @kevinsearch/keyword   │ 100% PASS │ W-01: FIXED ✅               │
  │ @kevinsearch/scan      │ 100% PASS │ ReDoS defense xuất sắc       │
  │ @kevinsearch/agent     │ 100% PASS │ Fallback chain hoàn hảo      │
  │ adapters/memory        │ 100% PASS │ Đơn giản, đúng               │
  │ adapters/sqlite        │ 100% PASS │ Prepared statements đúng     │
  │ adapters/postgres      │ 100% PASS │ tableName regex + params     │
  └────────────────────────┴───────────┴──────────────────────────────┘

  CROSS-PHASE INTEGRATION:
  ┌────────────────────────────────────────────────┬───────────────────┐
  │ Nút thắt                                       │ Verdict           │
  ├────────────────────────────────────────────────┼───────────────────┤
  │ Phase 3 gọi Phase 1 qua Promise.all           │ ✅ No race cond.  │
  │ AgentEngine fallback khi Vector/LLM chết        │ ✅ Catch-all safe │
  │ L2 Norm + Dot Product + Cosine Similarity      │ ✅ Toán đúng      │
  │ RRF cộng dồn khi doc ở nhiều lists            │ ✅ Accumulate đúng│
  │ cleanLLMJson với bare JSON                     │ ✅ Không mất data  │
  └────────────────────────────────────────────────┴───────────────────┘

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  KẾT LUẬN: Mã nguồn @kevinsearch ở trạng thái XUẤT SẮC cho pre-stable
  release. 0 CRITICAL. 0 WARNING. W-01 Highlighter XSS đã được vá bằng
  escapeHTML() — an toàn cho Phase 4 React integration (innerHTML safe).

  Ký tên: AI Swarm Commander — Hội đồng 4 Agent
  Ngày: 2026-03-11
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```
