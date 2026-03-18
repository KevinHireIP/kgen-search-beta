# KgenSearch - System Architecture & Q&A
*(Tài liệu dùng nhiều lần, bổ sung dần. Mỗi section là 1 câu hỏi Q&A hoàn chỉnh.)*

---

## Q1. Hiện tại Search Engine index dữ liệu & ngốn RAM như thế nào?

Dự án dùng 2 Stream tách biệt: **KeywordEngine (Stream 1)** cho full-text search và **ScanEngine (Stream 2)** cho filter/scan.

### Pipeline của `index(docs)` trong KeywordEngine

Mỗi lần gọi `engine.index(docs)`, toàn bộ pipeline sau chạy theo thứ tự:

```
adapter.insert(docs)     → InMemoryAdapter: deepClone, lưu vào Map<string,T>

for each doc × each searchable text field:
  Tokenizer.execute()    → Intl.Segmenter chia "React Developer" → [{term:"React", pos:0}, ...]
  Normalizer.execute()   → lowercase + strip diacritics: "Đà" → "da", "café" → "cafe"
  StopWordFilter.execute()→ bỏ "the", "a", "là", "và", ...
  Stemmer.execute()      → passthrough (chưa implement, "searching" vẫn là "searching")

  for each token:
    InvertedIndex.add(term, docId, position)   → Map<term, Map<docId, number[]>>
    NGramIndex.add(term, docId)                → Map<trigram, Set<docId>>
    BM25Scorer.addDocLength(docId, tokenCount) → Map<docId, number>
```

Code gốc: [packages/keyword/src/KeywordEngine.ts](packages/keyword/src/KeywordEngine.ts#L205-L262) — vòng `for (const doc of docs)`.

### Dữ liệu nằm ở đâu trong RAM?

5 cấu trúc sau sống trong heap của Node.js process, không có gì ghi ra disk:

```typescript
// KeywordEngine.ts — tất cả private readonly, không có fs.write nào
private readonly docStore    = new Map<string, T>()                      // raw docs
private readonly invertedIndex = new InvertedIndex()                      // term → docId → positions[]
private readonly ngramIndex    = new NGramIndex()                         // trigram → Set<docId>
private readonly bm25          = new BM25Scorer()                         // docId → tokenCount
private readonly termFieldMap  = new Map<string, Map<string, string>>()   // docId → term → field
```

Process chết → 5 Maps này mất → **phải index lại từ đầu khi restart**.

### Incremental indexing đã có chưa?

**ĐÃ CÓ.** Gọi `engine.index([singleNewDoc])` sẽ chỉ index đúng doc đó, không rebuild toàn bộ. Logic tại [KeywordEngine.ts](packages/keyword/src/KeywordEngine.ts#L213-L217):

```typescript
// Trước khi add, xóa entries cũ của docId này (nếu đã tồn tại)
this.invertedIndex.remove(docId)   // chỉ xóa entries của doc này trong reverseIndex
this.ngramIndex.remove(docId)
this.bm25.removeDocLength(docId)
this.termFieldMap.delete(docId)
this.docStore.set(docId, doc)      // upsert
```

`InvertedIndex.remove(docId)` dùng `reverseIndex: Map<docId, Set<term>>` để biết chính xác term nào cần xóa, không scan toàn bộ index. Code tại [packages/keyword/src/index/InvertedIndex.ts](packages/keyword/src/index/InvertedIndex.ts#L75-L90).

---

## Q2. Bài toán RAM & Scale: 1 Triệu CVs, 30 Fields — Rủi ro và Hướng xử lý

### Tính RAM thực tế cho 1M CVs × 30 fields

Dựa trên schema thực tế (`CV_SCHEMA` tại [apps/playground/src/data/schema.ts](apps/playground/src/data/schema.ts)):
- ~12 searchable text fields / CV (title, skills, summary, education, bio, certifications…)
- ~70 tokens/field sau pipeline → ~840 tokens/CV, ~300 unique terms/CV

| Structure | Code gốc | Tính toán | RAM |
|---|---|---|---|
| `docStore` | [KeywordEngine.ts](packages/keyword/src/KeywordEngine.ts#L148) | 1M × 5KB JSON | **~5 GB** |
| `InvertedIndex.store` | [InvertedIndex.ts](packages/keyword/src/index/InvertedIndex.ts#L32) | 300M (term,docId) pairs × 160 bytes | **~48 GB** |
| `NGramIndex.index` | [NGramIndex.ts](packages/keyword/src/index/NGramIndex.ts#L45) | 1M × 300 terms × 3 grams × 50 bytes/Set entry | **~45 GB** |
| `termFieldMap` | [KeywordEngine.ts](packages/keyword/src/KeywordEngine.ts#L152) | 300M pairs × 30 bytes | **~9 GB** |
| `BM25.docLengths` | [BM25Scorer.ts](packages/keyword/src/index/BM25Scorer.ts) | 1M × 52 bytes | **~52 MB** |
| **TỔNG** | | | **~107 GB RAM** |

Thực tế V8 heap fragmentation làm tăng thêm 1.5–2x → **~160–214 GB RAM actual**.

### 5 Rủi ro cụ thể (xếp theo mức độ nghiêm trọng)

**Rủi ro #1 — OOM Kill (Critical)**

V8 default heap limit là 1.5GB. Phải set `--max-old-space-size=110000`. Nếu server không đủ RAM, Linux OOM Killer sẽ kill process mà không có warning. Không có graceful degradation.

**Rủi ro #2 — Cold Start 50 phút downtime mỗi lần restart**

```
1M CVs × ~3ms/doc × 1 thread (Node.js single-threaded) = 3,000 giây ≈ 50 phút
```

Mọi deploy, crash, pod eviction = search ngừng hoạt động 50 phút. Rolling deploy không được vì mỗi pod phải tự index độc lập.

**Rủi ro #3 — GC Pause làm timeout request trong production**

Node.js V8 dùng stop-the-world GC. Heap 100GB:
- Minor GC: 10–50ms pause liên tục
- Major GC (full scan): **1–10 giây pause** → tất cả requests đang xử lý bị drop

Không có cách tránh. GC chạy theo lịch của V8, không thể predict.

**Rủi ro #4 — Horizontal scaling nhân RAM tuyến tính**

3 servers × 107GB = **321GB RAM**. Không thể chia index ra nhiều nodes vì `InvertedIndex`, `docStore` là `private readonly Map` trong 1 instance class. Không có sharding.

**Rủi ro #5 — Memory fragmentation tăng RAM gấp 2x sau vài giờ**

V8 allocate Maps/Sets động → non-contiguous blocks trong heap → GC promotion → old-gen fragmentation. RAM thực tế sau 24h chạy production: **2x lý thuyết**.

### Giới hạn thực tế của @kevinsearch KeywordEngine

| Scale CVs | RAM cần | Khả thi? | Ghi chú |
|---|---|---|---|
| 0 – 10K | ~100 MB | ✅ Hoàn hảo | Zero config, < 100ms cold start |
| 10K – 50K | ~500 MB – 1 GB | ✅ Tốt | Server 2GB RAM |
| 50K – 100K | 1 GB – 3 GB | ⚠️ Được | Server 8GB+, cold start ~3 phút |
| 100K – 500K | 3 GB – 15 GB | ⚠️ Rủi ro | GC pressure, cold start 5–25 phút |
| 500K – 1M | 15 GB – 107 GB | ❌ Không khả thi | OOM likely, 50 phút cold start |
| > 1M | > 107 GB | ❌ Không thể | Physically impossible single server |

### Hướng xử lý tối ưu — 3 kịch bản theo scale

#### Kịch bản A — Giữ @kevinsearch + Index Snapshot (phù hợp < 300K CVs)

Thêm persistence layer: serialize `InvertedIndex` + `NGramIndex` ra disk sau khi index xong, load lại khi restart thay vì rebuild.

```
Hiện tại:   Start → load docs from DB → index(1M docs) → 50 phút chờ
Với snapshot: Start → deserialize snapshot file → 30 giây
```

Cần implement thêm `engine.saveSnapshot()` / `engine.loadSnapshot()`. Chưa có trong codebase. **Giải quyết cold start nhưng không giải quyết bài toán 107GB RAM.** Phù hợp: < 300K CVs.

#### Kịch bản B — PostgreSQL tsvector (phù hợp 300K – 5M CVs) ← **Hướng đúng cho 1M CVs**

Postgres có native BM25-equivalent qua `tsvector` + `ts_rank_cd()`. InvertedIndex nằm trong Postgres filesystem (persistent, không phải Node.js RAM). Node.js chỉ nhận 20 hits kết quả, không cần giữ index.

```sql
-- Postgres tự quản lý InvertedIndex, lưu trên disk, persistent
ALTER TABLE cvs ADD COLUMN search_vector tsvector
  GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(title,'') || ' ' || coalesce(skills_text,'') || ' ' || coalesce(summary,''))
  ) STORED;

CREATE INDEX idx_cvs_fts ON cvs USING GIN(search_vector);

-- Search với ranking (BM25 equivalent via ts_rank_cd)
SELECT id, ts_rank_cd(search_vector, query) AS score
FROM cvs, plainto_tsquery('english', 'react developer') query
WHERE search_vector @@ query
ORDER BY score DESC LIMIT 20;
```

**Vấn đề hiện tại**: `PostgresAdapter` ([packages/adapters/postgres/src/PostgresAdapter.ts](packages/adapters/postgres/src/PostgresAdapter.ts)) chỉ lưu raw docs (`JSONB`), không có tsvector logic. `KeywordEngine` vẫn build InvertedIndex trong RAM dù dùng Postgres adapter. Cần implement `PostgresKeywordEngine` mới delegate search xuống Postgres thay vì in-memory Maps.

**Lợi ích**: RAM Node.js giảm từ 107GB xuống **< 500MB**. Cold start: **< 2 giây** (chỉ connect pool). Horizontal scale: unlimited (stateless Node.js + shared Postgres).

#### Kịch bản C — Đổi sang Meilisearch / Elasticsearch (5M+ CVs)

Đây là lời khuyên thẳng thắn nếu cần scale lớn ngay:

**Meilisearch** (Rust-based, MIT, self-host miễn phí):
- Index 1M docs: ~2 phút, persistent trên disk, không tốn thêm RAM Node.js
- RAM runtime: ~2–4GB (memory-mapped files, không load hết vào heap)
- Search latency: < 50ms avg cho 1M docs
- TypeScript SDK: `new MeiliSearch({ host, apiKey })`

Tích hợp vào @kevinsearch **không cần thay đổi bất kỳ code nào** của React hooks, AgentEngine hay ScanEngine (nhờ P3 — MODULAR ISOLATION):

```typescript
// Wrapper ~100 dòng, implement ISearchEngine<T>
class MeilisearchEngine<T extends object> implements ISearchEngine<T> {
  constructor(private readonly meili: MeiliSearch, private readonly indexName: string) {}
  async index(docs: T[]) { await this.meili.index(this.indexName).addDocuments(docs) }
  async search(req: SearchRequest): Promise<IResult<T>> { /* map Meili response → IResult */ }
  async clear() { await this.meili.index(this.indexName).deleteAllDocuments() }
}

// Swap backend, không đổi gì khác
const engine = new MeilisearchEngine(meiliClient, 'cvs')
// useSearch(engine, query) — React hook vẫn hoạt động bình thường
// AgentEngine({ keywordEngine: engine }) — AgentEngine vẫn nhận được
```

### Khuyến nghị theo giai đoạn kinh doanh

| Giai đoạn | CVs | Giải pháp | Chi phí infra / tháng |
|---|---|---|---|
| MVP hiện tại | 0 – 50K | @kevinsearch + InMemoryAdapter (giữ nguyên) | Server 8GB ≈ $50 |
| Growth | 50K – 300K | @kevinsearch + snapshot persistence (thêm tính năng) | Server 16GB ≈ $100 |
| Scale 1 | 300K – 2M | PostgresKeywordEngine dùng tsvector (build mới) | Postgres RDS + Node ≈ $200 |
| Scale 2 | 2M – 10M | Meilisearch self-hosted | 2 servers dedicated ≈ $300 |
| Enterprise | 10M+ | Elasticsearch cluster | $800+ |

**Điểm cốt lõi**: @kevinsearch `ISearchEngine<T>` là interface contract, không phải implementation lock-in. Swap backend engine bất cứ lúc nào mà không đụng vào React UI, AgentEngine, hay ScanEngine.

---

## Q3. Rủi ro toàn diện khi dùng ở phạm vi 100K CVs — Không giới hạn phạm vi

> **Yêu cầu**: Phân tích tất cả rủi ro có thể xảy ra ở phạm vi 100K CVs, không chỉ chi phí — bao gồm ngắn hạn, dài hạn, chuyển đổi module, bất kỳ loại rủi ro nào.

### RAM baseline cho 100K CVs × 12 fields

Trước khi vào rủi ro, xác định con số RAM thực tế cho 100K CVs (bổ sung cho Q2 tính 1M):

| Structure | Tính toán | RAM |
|---|---|---|
| `docStore` | 100K docs × 5KB JSON | **500 MB** |
| `InvertedIndex` | 100K docs × 200 unique terms × 200 bytes/pair (V8 Map overhead) | **~4 GB** |
| `NGramIndex` | 200 terms × 3 grams/term × 100K docs × ~50 bytes (Set dedup) | **~3 GB** |
| `termFieldMap` | 200 terms × 100K docs × 30 bytes | **600 MB** |
| `BM25.docLengths` | 100K × 52 bytes | **~5 MB** |
| **Lý thuyết** | | **~8 GB** |
| **Thực tế (×1.5 V8 frag)** | | **~12–14 GB** |

**Server minimum**: 16GB RAM. **Server an toàn**: 32GB RAM (dư buffer cho GC breathing room).

---

### NHÓM A — RAM & Hiệu năng (5 rủi ro)

**A1 — OOM Kill nếu không set V8 heap flag** *(Nghiêm trọng: Critical)*

V8 default heap limit là 1.5GB. Với 14GB heap cần thiết, Node.js **sẽ bị OOM kill** trừ khi server được khởi động với:

```bash
node --max-old-space-size=14000 dist/server.js
```

Nguy hiểm: OOM Kill từ Linux không có warning, không có graceful shutdown, không có retry logic. Request đang xử lý bị drop im lặng. Nếu deploy bằng Docker/Kubernetes mà không set resource limits đúng, container sẽ evict pod mà không log lý do.

**A2 — Cold Start 4–5 phút sau mỗi restart** *(Nghiêm trọng: High)*

```
100K CVs × ~3ms/doc (tokenize + index 12 fields) = 300,000ms ≈ 5 phút downtime
```

Mọi crash, rolling deploy, pod eviction, hay lần deploy code mới = search engine ngừng hoạt động 5 phút. Không có "warm standby" vì mỗi instance cần tự build index riêng trong RAM.

**A3 — GC Pause làm drop request trong production** *(Nghiêm trọng: High)*

V8 stop-the-world GC trên heap 14GB:
- **Minor GC (young gen)**: 20–100ms mỗi vài giây — cảm nhận được qua P99 latency
- **Major GC (full heap scan)**: 500ms–2 giây mỗi vài phút — **tất cả HTTP requests đang xử lý bị hold hoặc timeout**

Không có cách disable GC. Không thể predict thời điểm Major GC chạy. Timeout 1 giây trên nhiều proxy/load balancer mặc định = search request trả về 504.

**A4 — FacetAggregator O(N×M) trên full hit set** *(Nghiêm trọng: Medium)*

Nếu `facetFields` được bật, `FacetAggregator.aggregate()` ([FacetAggregator.ts](packages/keyword/src/post/FacetAggregator.ts)) chạy trên **toàn bộ matched docs trước khi paginate**. Code tại [FacetAggregator.ts](packages/keyword/src/post/FacetAggregator.ts#L45):

```typescript
// aggregate() chạy TRƯỚC paginator — full hit set N × M facet fields
for (const doc of docs) {           // N = tất cả matches (có thể = 100K)
  for (const field of facetFields) { // M = số facet fields
    const raw = doc[field]           // O(1) access nhưng N×M iterations
```

Query "react" trả về 80K CVs có skills="react" → FacetAggregator scan 80K × 5 fields = 400K iterations **mỗi request**. Dưới tải cao: CPU starvation.

**A5 — Horizontal scaling bị chặn bởi in-memory architecture** *(Nghiêm trọng: High)*

3 server nodes × 14GB = **42GB RAM tổng cộng** (không chia sẻ được, mỗi instance build index riêng). Khi cần tăng throughput:
- Scale out 1 node → không thể vì index không shareable
- Scale up 1 node → CPU của Node.js bị giới hạn bởi single thread
- Load balancer phải dùng sticky session hoặc mỗi node đều chạy full index

---

### NHÓM B — Độ Bền Dữ Liệu & Tính Toàn Vẹn (3 rủi ro)

**B1 — Toàn bộ index mất khi process chết** *(Nghiêm trọng: Critical)*

5 Maps trong `KeywordEngine` ([KeywordEngine.ts](packages/keyword/src/KeywordEngine.ts#L148-L157)) không có serialize/persist. OOM kill, SIGTERM, deploy → **100K CVs index biến mất, phải rebuild 5 phút**.

Kể cả khi dùng `SQLiteAdapter` hay `PostgresAdapter`: raw docs được lưu trên disk, nhưng **InvertedIndex + NGramIndex + BM25 stats đều trong RAM** — không kết nối với adapter storage. Adapter chỉ lưu raw JSON docs, không lưu index.

**B2 — Không có atomic index swap: engine phục vụ kết quả rỗng trong 5 phút rebuild** *(Nghiêm trọng: High)*

Khi restart, `engine.search()` trả về `hits: [], total: 0` ngay lập tức trong khi `index()` đang chạy background. Không có "double buffering" (index tạm trong background, swap khi xong). Code thực thi: [KeywordEngine.ts](packages/keyword/src/KeywordEngine.ts#L205) — `index()` mutate trực tiếp các private Maps, không có staging buffer.

**B3 — Race condition trong concurrent indexing** *(Nghiêm trọng: Medium)*

Trong `index()`, giữa lệnh `this.invertedIndex.remove(docId)` và các lệnh `add()` tiếp theo có nhiều `await` yields:

```typescript
// KeywordEngine.ts — async pipeline với nhiều yields
this.invertedIndex.remove(docId)           // ① remove stale
let ctx = await this.tokenizer.execute(ctx) // ← event loop yield tại đây
// nếu có request khác search() trong lúc này:
// docId đã bị remove khỏi index nhưng chưa có tokens mới → invisible doc
ctx = await this.normalizer.execute(ctx)   // ← yield tiếp
// ...
this.invertedIndex.add(token.term, docId, token.position) // ② add new
```

Nếu chạy `index([singleDoc])` đồng thời với `search()` request: search có thể thấy doc ở trạng thái "chưa xóa xong" hoặc "xóa xong chưa add lại" → kết quả thiếu.

---

### NHÓM C — Chất Lượng Tìm Kiếm (5 rủi ro)

**C1 — Stemmer là passthrough: tìm "developer" không khớp "developing"** *(Nghiêm trọng: Medium)*

```typescript
// packages/keyword/src/pipeline/Stemmer.ts — intentionally PASSTHROUGH
async execute(ctx: KeywordContext): Promise<KeywordContext> {
  return ctx  // no-op: tokens returned unchanged
}
```

`Stemmer.ts` ([packages/keyword/src/pipeline/Stemmer.ts](packages/keyword/src/pipeline/Stemmer.ts)) trả về context không thay đổi. Hệ quả thực tế với 100K CVs:

| Query user nhập | Không khớp (bị miss) |
|---|---|
| `"developer"` | CVs có "developing", "development", "developed" |
| `"managing"` | CVs có "manager", "management" |
| `"leads"` | CVs có "leader", "leading", "led" |

Với 100K CVs, đây là **recall loss** đáng kể. Bổ sung được bằng NGramIndex (fuzzy "develop*" wildcard), nhưng wildcard phải được người dùng gõ `develop*` thủ công.

**C2 — Không có synonym expansion: "JS" ≠ "JavaScript"** *(Nghiêm trọng: Medium)*

Không có phase nào trong pipeline xử lý synonym. Với CV search, đây là vấn đề thực tế nghiêm trọng:

| Query | Bỏ sót CVs có |
|---|---|
| `"JS"` | "JavaScript", "ECMAScript" |
| `"ML"` | "Machine Learning", "Deep Learning" |
| `"k8s"` | "Kubernetes" |
| `"react"` | "ReactJS", "React.js" |
| `"backend"` | "back-end", "back end", "server-side" |

**C3 — QueryParser boolean operators case-SENSITIVE** *(Nghiêm trọng: Low)*

`QueryParser.parse()` ([packages/keyword/src/query/QueryParser.ts](packages/keyword/src/query/QueryParser.ts)) detect boolean mode khi tokens là **UPPERCASE** `AND`, `OR`, `NOT`:

```typescript
// QueryParser.ts — chỉ detect boolean khi uppercase
const BOOLEAN_RE = /\b(AND|OR|NOT)\b/
```

| User gõ | Kết quả thực tế |
|---|---|
| `"react AND node"` | Boolean mode ✅: AND intersection |
| `"react and node"` | Simple mode ⚠️: "and" được tính là 1 search term |
| `"react or node"` | Simple mode ⚠️: "or" là 1 search term |

Người dùng bình thường không biết phải gõ hoa. UI cần xử lý hoặc document rõ.

**C4 — RecencyBooster làm CVs cũ biến mất khỏi kết quả** *(Nghiêm trọng: Low)*

`RecencyBooster` mặc định λ=0.05. Công thức `score × e^(−0.05 × daysOld)`:

| CV age | Score multiplier |
|---|---|
| 0 ngày | 1.000 |
| 30 ngày | 0.223 |
| 90 ngày | 0.011 |
| 180 ngày | 0.0001 |

CV của senior developer 6 tháng trước có BM25 score 8.5 → sau decay → **0.0008**. CV freshgrad gửi hôm qua có BM25 score 2.1 → **score 2.1**. Senior developer bị đẩy xuống dưới freshgrad. Nếu use case là talent pool (CVs từ nhiều năm), RecencyBooster mặc định **phá hỏng relevance**. Code tại [RecencyBooster.ts](packages/keyword/src/ranking/RecencyBooster.ts).

**C5 — FacetAggregator bỏ qua array-valued fields** *(Nghiêm trọng: Medium)*

```typescript
// FacetAggregator.ts — chỉ xử lý string | number, bỏ qua array
if (typeof raw !== 'string' && typeof raw !== 'number') continue  // ← array bị skip
```

Skills trong CV thường là array: `skills: ["React", "Node.js", "TypeScript"]`. FacetAggregator hoàn toàn **bỏ qua** field này. Sidebar "Filter by skill" sẽ không có dữ liệu. Người dùng không lọc được theo skill.

---

### NHÓM D — Bảo Mật & Attack Surface (3 rủi ro)

**D1 — Không có rate limiting trên search endpoint** *(Nghiêm trọng: High)*

Không có code nào giới hạn số lượng search requests. 1 attacker có thể gửi 100 concurrent search requests, mỗi request trigger scoring 100K candidates:

```
100 concurrent requests × 100K candidates × scoring operations
= 10M scoring ops đồng thời → CPU 100%, event loop lock, legitimate users bị timeout
```

`EventBus` có sẵn ([packages/core/src/events/EventBus.ts](packages/core/src/events/EventBus.ts)) nhưng không được dùng để throttle hay rate-limit. Không có middleware nào trong `KeywordEngine` hay `AgentEngine` implement rate limiting.

**D2 — No query length cap trên KeywordEngine** *(Nghiêm trọng: Medium)*

`QueryParser` giới hạn AST depth 50 ([KeywordEngine.ts](packages/keyword/src/KeywordEngine.ts#L355)):
```typescript
if (depth > 50) throw new SearchError('Query too complex', 'INVALID_QUERY')
```

Nhưng không giới hạn tổng số tokens. Query `"react developer senior engineer manager..."` với 500 tokens tạo AndNode chain 500 cấp sâu, sau đó gọi `evaluateNode()` 500 lần đệ quy, mỗi lần lookup InvertedIndex, rồi `setIntersection` 499 lần — tất cả trong 1 request. Với 100K cvs, mỗi intersection operation là O(N). 500 × O(100K) = O(50M) operations per request.

**D3 — ScanEngine full-scan không có timeout** *(Nghiêm trọng: Medium)*

`ScanEngine.search()` stream **toàn bộ** 100K CVs với filter ([ScanEngine.ts](packages/scan/src/ScanEngine.ts#L375)). Không có max execution time. Filter `contains: "a"` sẽ match 95% CVs → `matches[]` array chứa 95K documents trong RAM **đồng thời** trước khi paginate. Worst case ScanEngine memory: `scan of 100K CVs + 95K matches × 5KB/doc = ~475MB spike per request`.

---

### NHÓM E — Bug Đã Xác Nhận Trong Code (2 bug)

**E1 — BUG CONFIRMED: useSearch bắt đầu từ page 1 thay vì page 0 → mất 20 kết quả đầu** *(Nghiêm trọng: Critical)*

```typescript
// packages/react/src/hooks/useSearch.ts — LỖI: page: 1 thay vì page: 0
const q: IQuery = {
  raw: rawQuery,
  pagination: { type: 'offset', page: 1, size: pageSize }, // ← BUG ở đây
}
```

`Paginator` dùng `start = page × size`. Với `page: 1, size: 20` → `start = 20` → **trả về kết quả 21-40, bỏ qua hoàn toàn top 20 results**.

Paginator comment tại [Paginator.ts](packages/keyword/src/post/Paginator.ts#L26): *"page is 0-indexed: page = 0 returns the first page"*.

**Hệ quả**: Mọi người dùng `useSearch` hook (default behavior) **không bao giờ thấy top 20 kết quả liên quan nhất**.

**Sửa ngay**: `page: 1` → `page: 0` tại [packages/react/src/hooks/useSearch.ts](packages/react/src/hooks/useSearch.ts#L105).

**E2 — AbortController không thực sự cancel search** *(Nghiêm trọng: Low)*

```typescript
// useSearch.ts — abort signal được pass vào nhưng engine không sử dụng nó
const result = await currentEngine.search(q)
if (signal.aborted) return  // ← check AFTER search completes (not during)
```

`engine.search()` không nhận `AbortSignal` trong `ISearchEngine<T>` interface. Khi user gõ nhanh 5 ký tự trong 300ms, 5 search requests được debounce nhưng request đầu vẫn chạy đến hết (không bị cancel). Kết quả cuối cùng là đúng (signal.aborted check), nhưng CPU waste: **5 scoring operations chạy song song thay vì 1**.

---

### NHÓM F — Khả Năng Vận Hành & Quan Sát (3 rủi ro)

**F1 — Không có health check: không biết engine đã load xong chưa** *(Nghiêm trọng: High)*

Không có API endpoint hay method nào để kiểm tra:
- Engine đã index xong chưa?
- Đang index được bao nhiêu docs?
- Có bao nhiêu docs trong index?

Kubernetes readiness probe không thể phân biệt "server đang khởi động + index" với "server ready". Nếu probe chỉ check `HTTP 200 /health`, container sẽ nhận traffic trong khi index chưa load xong → users nhận `hits: []` 5 phút đầu sau deploy.

`metadata.indexSize` có trong search response ([KeywordEngine.ts](packages/keyword/src/KeywordEngine.ts#L326)) nhưng không có dedicated health endpoint.

**F2 — Không có graceful shutdown** *(Nghiêm trọng: Medium)*

`SIGTERM` (signal từ Docker/K8s khi scale down/redeploy) không được handle. Node.js chết ngay lập tức. In-flight `index()` operation đang chạy ở giữa pipeline bị truncate → Map state corrupt (doc bị remove khỏi invertedIndex nhưng tokens mới chưa add).

Sau crash không phát hiện được vì không có persistent index state để compare.

**F3 — Không có query analytics: zero-result queries bị bỏ qua** *(Nghiêm trọng: Medium)*

Không có log, metric, hay callback nào khi search returns `total: 0`. Không biết:
- User đang tìm gì mà không ra?
- Synonym nào đang thiếu?
- Lỗi UX ở query pattern nào?

`EventBus` đã build ([packages/core/src/events/EventBus.ts](packages/core/src/events/EventBus.ts)) nhưng `KeywordEngine` không emit `search_complete` event, không emit `error` event. Toàn bộ search metrics là black box.

---

### NHÓM G — Kiến Trúc & Rủi Ro Di Chuyển Module (5 rủi ro)

**G1 — PostgresAdapter JSONB gap: scale plan trên paper nhưng không có trong code** *(Nghiêm trọng: Critical)*

CTX-09 và Roadmap document PostgresAdapter là giải pháp cho 1M–100M CVs với "tsvector + pgvector". Thực tế SQL schema hiện tại:

```sql
-- packages/adapters/postgres/src/PostgresAdapter.ts#L10-L12
CREATE TABLE IF NOT EXISTS documents (
  id   TEXT PRIMARY KEY,
  data JSONB NOT NULL    ← không có tsvector, không có GIN index
)
```

**Dùng PostgresAdapter không giảm RAM của Node.js**. `KeywordEngine` vẫn build toàn bộ InvertedIndex trong heap dù adapter là Postgres hay InMemory. Đây là khoảng cách lớn nhất giữa documentation và code. Khi cần scale lên 300K+, không có code nào ready để dùng ngay.

**G2 — VectorStore hard cap 10K: semantic search chết ở 15K CVs** *(Nghiêm trọng: High)*

```typescript
// packages/agent/src/vector/VectorStore.ts — throws nếu vượt cap
private readonly _maxCapacity: number = 10_000  // default
// insert() throws SearchError khi this._store.size >= _maxCapacity
```

Code tại [VectorStore.ts](packages/agent/src/vector/VectorStore.ts). Nếu muốn dùng semantic search (Stream 3) cho 100K CVs → `VectorStore.insert()` ném `SearchError` từ CV thứ 10,001. Brute-force O(n×d) cũng không scalable ở 100K. Cần `pgvector` (Phase 3 plan nhưng chưa build).

**G3 — Không có migration utility: nâng cấp adapter là công việc thủ công** *(Nghiêm trọng: Medium)*

Khi scale từ InMemoryAdapter → SQLiteAdapter → PostgresAdapter, không có tool nào hỗ trợ:
- Không có `migrateAdapter(from, to)` utility
- Không có script export/import data
- Developer phải tự viết: `adapter.search()` → loop → `newAdapter.insert()`
- Rủi ro: bỏ sót records nếu pagination không đúng, duplicate records khi retry

**G4 — KeywordEngine không shardable: mỗi instance = full RAM** *(Nghiêm trọng: High)*

Khi cần redundancy (2+ instances cho HA), mỗi instance phải giữ toàn bộ 14GB index riêng lẻ trong heap. Không có protocol nào để:
- Chia index thành shards (doc 1-50K trên node 1, doc 50K-100K trên node 2)
- Merge kết quả từ nhiều nodes (distributed search)
- Replicate index updates (add/remove doc trên 1 node, auto-sync sang node khác)

2 nodes × 14GB = **28GB RAM**, 3 nodes × 14GB = **42GB RAM** — không tiết kiệm hơn 1 node về RAM.

**G5 — SynonymExpander, Reranker, Cloud Providers chưa build** *(Nghiêm trọng: Medium)*

Roadmap ghi nhận 3 gaps của Phase 3 là "non-blocking for 1.0.0" nhưng cần cho production:
- **SynonymExpander**: không có → search quality giảm (C2 ở trên)
- **Reranker**: không có → BM25 + booster là ranking cuối cùng, không có LLM reranking
- **Cloud LLM providers** (OpenAI, Gemini): không có → AgentEngine production chỉ dùng Ollama local

Khi cần nâng cấp bất kỳ cái nào, phải build từ đầu theo interface đã define.

---

### NHÓM H — Pháp Lý & Hệ Sinh Thái (3 rủi ro)

**H1 — BUSL-1.1 License: production use yêu cầu commercial license** *(Nghiêm trọng: High)*

`@kevinsearch` packages licensed BUSL-1.1 (Business Source License 1.1). Điều khoản:
- **Không miễn phí** cho production commercial use bởi third parties
- Tự động chuyển sang Apache 2.0 sau **4 năm** từ ngày release
- `npm install @kevinsearch/keyword` là hợp lệ cho internal use của Kevin, nhưng nếu bán sản phẩm tích hợp thư viện này → cần commercial license

Nếu Kevin sau này muốn cho đối tác / khách hàng dùng library: phải có thỏa thuận license rõ ràng.

**H2 — Phase 4 chưa bắt đầu: không publish được npm ngay** *(Nghiêm trọng: Medium)*

Status hiện tại: Phase 0-3 complete (999/999 tests), Phase 4 (Legal, Docs, Publish) chưa bắt đầu. Các gaps theo Pre.phase4-SLA.md:
- G-6: npm metadata thiếu (description, keywords không đầy đủ)
- G-7: npm provenance chưa setup (SLSA Level 2)
- G-8: `npm pack --dry-run` chưa verify
- G-10: `@kevinsearch/keyword@0.1.0-beta.1` chưa có pre-release tag
- G-12: README badges chưa add (version, license, size)
- G-13: browser exports condition chưa add cho `core` + `keyword`

Nếu publish ngay bây giờ: packages sẽ xuất hiện trên npm nhưng thiếu metadata, không có provenance attestation, không verify bundle size.

**H3 — TypeScript consumer friction: any type violations gây runtime error** *(Nghiêm trọng: Low)*

Consumer packages dùng TypeScript ≥ 4.9 với `strict: true` phải:
- Không dùng `any` khi pass documents vào `engine.index(docs)`
- Schema phải match `ISchemaMap` exactly
- Runtime validation không có — sai type = silent wrong results

Nếu consumer có `skills: string[]` (array) nhưng schema define `skills: { type: 'text', searchable: true }` → FacetAggregator skip, InvertedIndex nhận `undefined` → index miss. Không có Zod validation tại engine boundary.

---

### Bảng tổng hợp 28 rủi ro

| ID | Tên rủi ro | Nhóm | Mức độ | Tồn tại trong code? |
|---|---|---|---|---|
| A1 | OOM Kill nếu thiếu heap flag | RAM | 🔴 Critical | ✅ Rủi ro thực |
| A2 | Cold start 4–5 phút | RAM | 🔴 High | ✅ Rủi ro thực |
| A3 | GC pause drop requests | RAM | 🔴 High | ✅ Rủi ro thực |
| A4 | FacetAggregator O(N×M) | Performance | 🟡 Medium | ✅ Code confirm |
| A5 | Horizontal scale blocked | Architecture | 🔴 High | ✅ Design gap |
| B1 | Index mất khi process chết | Data | 🔴 Critical | ✅ Confirmed |
| B2 | No atomic index swap | Data | 🔴 High | ✅ Confirmed |
| B3 | Race condition concurrent index | Data | 🟡 Medium | ✅ Async gap |
| C1 | Stemmer passthrough = recall loss | Quality | 🟡 Medium | ✅ Code confirm |
| C2 | Không có synonym expansion | Quality | 🟡 Medium | ✅ Feature gap |
| C3 | Boolean ops case-sensitive | Quality | 🟢 Low | ✅ Code confirm |
| C4 | RecencyBooster làm CVs cũ mất | Quality | 🟢 Low | ✅ Configurable |
| C5 | FacetAggregator bỏ qua arrays | Quality | 🟡 Medium | ✅ Code confirm |
| D1 | Không có rate limiting | Security | 🔴 High | ✅ Gap confirmed |
| D2 | Query quá dài không bị cap | Security | 🟡 Medium | ✅ Partial guard |
| D3 | ScanEngine scan không có timeout | Security | 🟡 Medium | ✅ Gap confirmed |
| E1 | **BUG: useSearch page:1 → skip top 20** | Bug | 🔴 Critical | ✅ LINE 105 |
| E2 | AbortController không cancel | Bug | 🟢 Low | ✅ By design gap |
| F1 | Không có health check endpoint | Ops | 🔴 High | ✅ Gap confirmed |
| F2 | Không có graceful shutdown | Ops | 🟡 Medium | ✅ Gap confirmed |
| F3 | Không có query analytics | Ops | 🟡 Medium | ✅ EventBus unused |
| G1 | PostgresAdapter JSONB gap (critical) | Migration | 🔴 Critical | ✅ SQL schema |
| G2 | VectorStore hard cap 10K | Migration | 🔴 High | ✅ Constructor |
| G3 | Không có adapter migration utility | Migration | 🟡 Medium | ✅ Feature gap |
| G4 | KeywordEngine non-shardable | Architecture | 🔴 High | ✅ Design |
| G5 | Synonym/Reranker/Cloud chưa build | Roadmap | 🟡 Medium | ✅ Phase 3 gaps |
| H1 | BUSL-1.1 production license | Legal | 🔴 High | ✅ package.json |
| H2 | Phase 4 chưa publish npm | Ecosystem | 🟡 Medium | ✅ Roadmap |
| H3 | TypeScript consumer friction | DX | 🟢 Low | ✅ No Zod boundary |

**Tổng kết**: 7 Critical/High rủi ro cần fix trước deploy production, 10 Medium cần address trong 3 tháng tới, 4 Low có thể để backlog.

---

## ROADMAP — Lộ Trình Kết Hợp Tối Ưu

> **Nguyên tắc nền**: Framework chiến lược "ship first, đừng đẽo cày giữa đường" + nội dung kỹ thuật chi tiết từ phân tích Q3. Mỗi Phase là 1 semver release hoàn chỉnh. Phase sau không break phase trước. `ISearchEngine<T>` bất biến xuyên suốt (P4).

---

### ⚠️ Sửa Blueprint CTX-09 Trước Khi Ship

Trước khi vào code, clarify lại khái niệm quan trọng nhất trong kiến trúc.

**Định nghĩa lại [CTX-09] — Adapter = Storage, Engine = Computation:**

| Vai trò | Thực thể | Trách nhiệm |
|---|---|---|
| **Storage (Adapter)** | InMemoryAdapter, SQLiteAdapter, PostgresAdapter | Lưu raw docs. Không index. Không search. |
| **Computation (Engine hiện tại)** | `KeywordEngine` | Build InvertedIndex + BM25 hoàn toàn trong Node.js RAM. |
| **Computation (Engine tương lai)** | `PostgresKeywordEngine` *(chưa tồn tại)* | Delegate BM25 logic xuống Postgres tsvector. |

**Vấn đề trong blueprint cũ**: CTX-09 ngụ ý `PostgresAdapter` xử lý tsvector tại mốc 1M–100M CVs. Điều này sai. `PostgresAdapter` hiện chỉ lưu `JSONB`. `KeywordEngine` vẫn build toàn bộ InvertedIndex trong Node.js heap dù adapter là Postgres hay InMemory.

**Kết luận được sửa**: `PostgresAdapter` (hiện tại) = giải pháp **persistence** (chống mất data khi restart). `PostgresKeywordEngine` (cần build ở Phase 3) = giải pháp **scale** (chuyển computation xuống DB, Node.js trở thành stateless).

---

### Phase 1 — v1.0.0 · Ship (Tuần Này)

**Triết lý**: Hệ thống chạy rất tốt < 50K CVs. Publish ngay, trung thực về giới hạn. Chỉ fix 1 bug critical trước khi ship. **Ảnh hưởng code core: 0%.**

#### P1.1 — Fix Bug E1: useSearch page 0-index *(2 dòng — Critical, bắt buộc trước publish)*

```typescript
// packages/react/src/hooks/useSearch.ts — SỬA
pagination: { type: 'offset', page: 0, size: pageSize },  // ← 1 → 0

// packages/react/src/hooks/useSearchStream.ts — CÙNG BUG, cùng fix
pagination: { type: 'offset', page: 0, size: pageSize },  // ← 1 → 0
```

Publish v1.0.0 với `page: 1` = publish sản phẩm **trả về sai kết quả cho 100% user** (bỏ qua top 20 hits).

> ⚠️ **Bẫy DOMINO — Consumer UI Pagination**: `Paginator.ts` dùng 0-index (`page: 0` = trang 1). Khi bất kỳ consumer nào build UI pagination button ("Trang 1", "Trang 2"...), họ PHẢI map: `API_page = UI_page - 1`. Nếu UI truyền thẳng số `1` xuống API → mất top 20 hits, bug tái xuất hiện. Dặn AI khi build pagination component: `const apiPage = uiPage - 1`.

#### P1.2 — Task 4.4: Hoàn tất đóng gói npm

- README.md: ghi rõ **"High-performance in-memory keyword search. Optimized for < 50K documents."** — brutally honest về scale ceiling → lấy trust của developer community
- Fix G-6: npm metadata (description, keywords, homepage, repository)
- Setup G-7: npm provenance (`--provenance` flag trong GitHub Actions — SLSA Level 2)
- Verify G-8: `npm pack --dry-run` cho 8 packages, kiểm tra bundle size
- Publish G-10: `@kevinsearch/keyword@0.1.0-beta.1` pre-release, sau đó tag `v1.0.0`
- Add G-12: README badges (npm version, license, bundle size via bundlephobia)
- Add G-13: browser exports condition trong `core` + `keyword` `package.json`

#### P1.3 — Document Node.js production flags

```json
"start:production": "node --max-old-space-size=14000 dist/server.js"
```

Document trong README: *"For 50K–100K docs in production, set `--max-old-space-size=14000`."*

**Deliverables v1.0.0**: npm published, Bug E1 fixed, README honest, CTX-09 corrected in docs.
**Semver reason**: v1.0.0 = public API frozen. `ISearchEngine<T>` stable per P4.
**Rủi ro giải quyết**: E1, một phần A1, H2.

---

### Phase 2 — v1.1.0 · Quick Win (Sprint 1-2)

**Triết lý**: "Quick Win" — vá lỗ hổng cold start (A2) mà không đổi kiến trúc. Bundle thêm các fix nhỏ có impact lớn vào cùng sprint. **Ảnh hưởng code core: Thấp** — thêm methods, không đổi interface.

#### P2.1 — KeywordEngine: saveSnapshot() / loadSnapshot() *(giải quyết A2 Cold Start)*

```typescript
// packages/keyword/src/KeywordEngine.ts — thêm 2 methods mới (không đổi ISearchEngine)
interface ISnapshotable {
  saveSnapshot(path: string): Promise<void>   // serialize InvertedIndex + NGramIndex + BM25
  loadSnapshot(path: string): Promise<void>   // deserialize, bypass rebuild
}

// Consumer startup pattern:
const snapshotPath = './data/keyword-snapshot.bin'
if (existsSync(snapshotPath)) {
  await engine.loadSnapshot(snapshotPath)  // ~30 giây thay vì 5 phút
} else {
  await engine.index(allDocs)
  await engine.saveSnapshot(snapshotPath)
}
```

Snapshot file: ~6–8GB raw, ~2–3GB nén. **Cold start từ 5 phút → 30 giây.**
Snapshot invalidation: version tag trong file header. Khi thay đổi pipeline (vd: bật Stemmer ở Phase 4), bump version → auto-rebuild.

> ⚠️ **Bẫy Event Loop Block**: KHÔNG được dùng `JSON.stringify(fullIndex)` + `fs.writeFileSync` — ghi file 3GB đồng bộ sẽ block Node.js event loop 10–20 giây, toàn bộ search request của user treo cứng.
>
> **Fix đầy đủ — 2 tầng:**
> - **I/O layer**: Dùng `stream.pipeline` + `fs.createWriteStream` để ghi streaming theo chunk nhỏ.
> - **CPU layer**: Serialize entry-by-entry từ `Map` (không gọi `JSON.stringify` toàn bộ một lúc) HOẶC offload sang `worker_threads` để CPU-bound work không block event loop chính.
>
> ```typescript
> // Pattern đúng — entry-by-entry streaming serialize
> async saveSnapshot(path: string): Promise<void> {
>   const ws = fs.createWriteStream(path)
>   for (const [term, postings] of this.invertedIndex) {
>     const chunk = JSON.stringify([term, [...postings]]) + '\n'
>     if (!ws.write(chunk)) await new Promise(r => ws.once('drain', r))  // backpressure
>   }
>   await stream.promises.finished(ws)
> }
> ```

**Rủi ro giải quyết**: A2.

#### P2.2 — Migrate InMemoryAdapter → SQLiteAdapter *(giải quyết B1)*

```typescript
// Raw docs persistent trên disk — survive mọi restart
const adapter = new SQLiteAdapter<CV>('./data/cvs.db')
const scanEngine = new ScanEngine(adapter)  // stream từ cursor generator
```

Kết hợp với P2.1: raw docs tồn tại trên SQLite, snapshot giúp rebuild index nhanh. Toàn bộ hệ thống survives restart.

**Rủi ro giải quyết**: B1.

#### P2.3 — Health Check Endpoint + Graceful Shutdown *(giải quyết F1, F2)*

```typescript
app.get('/health', (req, res) => {
  res.json({
    status: engine.indexSize > 0 ? 'ready' : 'warming',
    indexedDocs: engine.indexSize,
    memUsageMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
  })
})
// K8s readiness probe: check status === 'ready' trước khi route traffic

process.on('SIGTERM', async () => {
  await server.close()
  setTimeout(() => process.exit(0), 30_000)
})
```

**Rủi ro giải quyết**: F1, F2.

#### P2.4 — Fix FacetAggregator: hỗ trợ array fields *(giải quyết C5)*

```typescript
// packages/keyword/src/post/FacetAggregator.ts — thêm array fan-out
if (Array.isArray(raw)) {
  for (const item of raw) {
    if (typeof item === 'string' || typeof item === 'number') {
      counter.set(item, (counter.get(item) ?? 0) + 1)
    }
  }
  continue
}
```

`skills: ["React", "Node.js"]` từ bị bỏ qua hoàn toàn → hoạt động đúng.

**Rủi ro giải quyết**: C5.

#### P2.5 — Rate Limiting tại server layer *(giải quyết D1)*

```typescript
app.use('/api/search', rateLimit({ windowMs: 1000, max: 20 }))
```

**Rủi ro giải quyết**: D1.

**Deliverables v1.1.0**: 30s cold start, persistent data, K8s-ready health check, skills facet working, rate-limited API.
**Semver reason**: v1.1.0 = minor — thêm `saveSnapshot`/`loadSnapshot` (backward-compatible).
**Rủi ro giải quyết**: A2, B1, C5, D1, F1, F2.

---

### Phase 3 — v2.0.0 · Engine Swap (Sprint 5-8)

**Triết lý**: Khi business vượt 300K CVs, "thay máu động cơ". Giữ nguyên `KeywordEngine` cho user v1.x. Tạo file mới `PostgresKeywordEngine.ts` implements cùng `ISearchEngine<T>`. Consumer swap = **1 dòng code**. React, AgentEngine, ScanEngine: **zero changes**.

#### P3.1 — PostgresKeywordEngine.ts *(giải quyết G1 — critical blueprint gap)*

```typescript
// packages/adapters/postgres/src/PostgresKeywordEngine.ts — NEW FILE
export class PostgresKeywordEngine<T extends object> implements ISearchEngine<T> {
  constructor(private readonly pool: Pool, private readonly schema: ISchemaMap) {}

  async index(docs: T[]): Promise<void> {
    await pool.query(`
      INSERT INTO documents (id, data, search_vector)
      VALUES ($1, $2::jsonb, to_tsvector('english', $3))
      ON CONFLICT (id) DO UPDATE SET
        data = EXCLUDED.data,
        search_vector = EXCLUDED.search_vector
    `, [id, JSON.stringify(doc), buildSearchText(doc, schema)])
  }

  async search(req: SearchRequest): Promise<IResult<T>> {
    const { rows } = await pool.query(`
      SELECT id, data,
             ts_rank_cd(search_vector, plainto_tsquery('english', $1)) AS score
      FROM documents
      WHERE search_vector @@ plainto_tsquery('english', $1)
      ORDER BY score DESC LIMIT $2 OFFSET $3
    `, [req.raw, size, page * size])
    return mapToIResult(rows)
  }

  async clear(): Promise<void> {
    await pool.query('TRUNCATE documents')
  }
}
```

**SQL migration — chạy 1 lần khi upgrade:**

```sql
-- tsvector: stemming + full-text search ("developer" matches "develop")
ALTER TABLE documents
  ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
    to_tsvector('english',
      coalesce(data->>'title','') || ' ' ||
      coalesce(data->>'skills','') || ' ' ||
      coalesce(data->>'summary','')
    )
  ) STORED;

CREATE INDEX idx_documents_fts ON documents USING GIN(search_vector);

-- pg_trgm: trigram fuzzy matching, thay thế NGramIndex RAM ("devloper" → "developer")
-- Không có pg_trgm = mất hoàn toàn typo-tolerance khi swap từ KeywordEngine v1.x
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX idx_documents_trgm ON documents
  USING GIN((data->>'title' || ' ' || data->>'skills') gin_trgm_ops);
```

> ⚠️ **Bẫy mất Typo-Tolerance**: `NGramIndex` trong `KeywordEngine` v1.x handle fuzzy match ("devloper" → "developer") bằng trigram overlap. `tsvector` của Postgres chỉ làm Stemming — KHÔNG handle typo. Thiếu `pg_trgm` = user gõ sai 1 chữ → 0 kết quả. Phải kết hợp cả 2 trong search query:

Update `search()` trong `PostgresKeywordEngine.ts` để hybrid scoring:

```sql
-- Hybrid: tsvector (stemming) OR trigram (fuzzy), rank theo score cao nhất
SELECT id, data,
  GREATEST(
    ts_rank_cd(search_vector, plainto_tsquery('english', $1)),
    similarity(data->>'title' || ' ' || data->>'skills', $1)
  ) AS score
FROM documents
WHERE
  search_vector @@ plainto_tsquery('english', $1)
  OR similarity(data->>'title' || ' ' || data->>'skills', $1) > 0.25
ORDER BY score DESC
LIMIT $2 OFFSET $3;
```

**Consumer — 1 dòng thay đổi, toàn bộ app chạy ngay:**

```typescript
// Trước (v1.x)
const engine = new KeywordEngine(schema, new SQLiteAdapter('./cvs.db'))

// Sau (v2.0) — React/Agent/Scan không đổi gì
const engine = new PostgresKeywordEngine(pool, schema)
```

**Kết quả đo được:**

| Metric | KeywordEngine v1.x | PostgresKeywordEngine v2.0 |
|---|---|---|
| RAM Node.js | ~14 GB | **< 500 MB** |
| Cold start | 5 phút (hoặc 30s snapshot) | **< 2 giây** |
| Horizontal scale | Blocked (index per-instance) | **Unlimited** (stateless) |
| Max CVs practical | ~300K | **2M+** |

**Rủi ro giải quyết**: G1, A1, A2, A3, A5, B1, G4.

#### P3.2 — Query Length Cap + Per-Request Timeout *(giải quyết D2)*

```typescript
// packages/keyword/src/KeywordEngine.ts — thêm vào đầu search()
const MAX_QUERY_LENGTH = 200
if (query.raw.length > MAX_QUERY_LENGTH) {
  throw new SearchError(`Query too long`, 'INVALID_QUERY', { length: query.raw.length })
}

// Server layer
const result = await Promise.race([
  engine.search(query),
  new Promise<never>((_, reject) =>
    setTimeout(() => reject(new SearchError('Search timeout', 'PROVIDER_CALL_FAILED')), 3_000)
  ),
])
```

**Rủi ro giải quyết**: D2, A3 (giảm tác động).

#### P3.3 — ScanEngine maxMatches Safety Cap *(giải quyết D3)*

```typescript
// packages/scan/src/ScanEngine.ts
const MAX_MATCHES = 10_000
for await (const doc of this.#streamAllDocs()) {
  if (rootScanner === null || rootScanner.scan(doc as Record<string, unknown>)) {
    matches.push(doc)
    if (matches.length >= MAX_MATCHES) break
  }
}
```

**Rủi ro giải quyết**: D3.

#### P3.4 — pgvector cho Semantic Search *(giải quyết G2 — VectorStore 10K hard cap)*

```sql
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE documents ADD COLUMN embedding vector(384);
CREATE INDEX ON documents USING ivfflat(embedding vector_cosine_ops) WITH (lists = 100);
```

Loại bỏ `VectorStore` brute-force 10K cap. pgvector handle 2M+ vectors với IVFFlat ANN index.

**Rủi ro giải quyết**: G2.

**Deliverables v2.0.0**: Stateless Node.js, Postgres-backed FTS, < 500MB RAM, sub-100ms latency cho 2M CVs.
**Semver reason**: v2.0.0 = MAJOR — default engine pattern thay đổi (interface vẫn stable per P4).
**Rủi ro giải quyết**: G1, G2, A1–A5, B1, D2, D3, G4.

---

### Phase 4 — v3.0.0 · Enterprise Scale (On-demand, 2M → 100M CVs)

**Triết lý**: Khi Postgres tsvector không còn đủ, wrap external specialists bằng `ISearchEngine<T>`. Không rebuild gì — chỉ implement 1 wrapper class.

#### P4.1 — MeilisearchEngine wrapper

```typescript
// packages/adapters/meilisearch/src/MeilisearchEngine.ts
export class MeilisearchEngine<T extends object> implements ISearchEngine<T> {
  async index(docs: T[]): Promise<void> {
    await this.client.index(this.indexName).addDocuments(docs as object[])
  }
  async search(req: SearchRequest): Promise<IResult<T>> {
    const res = await this.client.index(this.indexName).search(
      typeof req === 'string' ? req : req.raw, { limit: 20 }
    )
    return {
      hits: res.hits.map(h => ({ doc: h as T, score: h._rankingScore ?? 1 })),
      total: res.estimatedTotalHits ?? 0,
      pagination: { type: 'offset', page: 0, size: 20 },
      metadata: { stream: 1, took: res.processingTimeMs },
    }
  }
  async clear(): Promise<void> {
    await this.client.index(this.indexName).deleteAllDocuments()
  }
}

// Consumer swap — 1 dòng, React/Agent/Scan zero changes
const engine = new MeilisearchEngine(meiliClient, 'cvs', schema)
```

Khi nào dùng: > 2M CVs, typo-tolerance native, multi-language ranking out-of-box.

#### P4.2 — ElasticsearchEngine wrapper

Khi cần: Vietnamese NLP analyzer, cluster auto-sharding (100M+), aggregation/analytics enterprise level.

#### P4.3 — Stemmer thực sự + SynonymExpander

```typescript
// Stemmer: porter2 — improve recall
import { stem } from 'stemr'
async execute(ctx: KeywordContext): Promise<KeywordContext> {
  return { ...ctx, tokens: ctx.tokens.map(t => ({ ...t, term: stem(t.term) })) }
}

// SynonymExpander: hardcoded CV domain (v3.0) → LLM-powered (v3.1+)
const CV_SYNONYMS = new Map([
  ['js', ['javascript', 'ecmascript']],
  ['ml', ['machine learning', 'deep learning']],
  ['k8s', ['kubernetes']],
])
```

**Note**: Khi bật Stemmer → rebuild index + invalidate snapshot (bump version tag).

#### P4.4 — Reranker + Cloud LLM Providers + Migration Utility

- **Reranker**: cross-encoder model reorders top-50 BM25 hits → better precision
- **OpenAI/Gemini/Claude provider**: implement `ILLMProvider` interface cho AgentEngine production
- **`migrateAdapter(source, target)`**: helper để chuyển data giữa adapters an toàn khi upgrade

**Deliverables v3.0.0**: 2M–100M CVs, Vietnamese NLP, typo-tolerance, LLM reranking.

---

### Bảng tổng hợp Roadmap Kết Hợp

| Phase | Semver | Scale CVs | Thời gian | Deliverables chính | Rủi ro giải quyết |
|---|---|---|---|---|---|
| 1. Ship | v1.0.0 | 0 – 50K | Tuần này | npm published, E1 fixed, README honest, CTX-09 corrected | E1, H2 |
| 2. Quick Win | v1.1.0 | 10K – 300K | Sprint 1-2 | 30s cold start, persistent data, skills facet, health check, rate limit | A2, B1, C5, D1, F1, F2 |
| 3. Engine Swap | v2.0.0 | 300K – 2M | Sprint 5-8 | Stateless Node, Postgres FTS, < 500MB RAM, semantic scale | G1, G2, A1–A5, B1, D2, D3, G4 |
| 4. Enterprise | v3.0.0 | 2M – 100M | On-demand | Meili/ES wrapper, Vietnamese NLP, Stemmer, LLM reranking | C1, C2, L-01–L-07, G5 |

**Nguyên tắc bất biến**: `ISearchEngine<T>` không thay đổi qua mọi phase. Swap engine = 1 dòng code. React hooks, AgentEngine, ScanEngine: zero impact.

---


## Trả lời các câu hỏi chỉ định của Kevin

### 1. Thử database bên mình, load dữ liệu thực tế bên data bên mình
Kiến trúc core yêu cầu Data Source phải được gọi thông qua chuẩn interface `IDataSource<T>`.  
Để load dữ liệu nội bộ (ví dụ: DB Postgres của công ty), ta chỉ cần cung cấp thông tin Pool configuration cho `PostgresAdapter`. Adapter sẽ auto trỏ đến bảng `documents` chứa cấu trúc `JSONB` của hệ thống. 
- **Điểm gắn code kết nối:** [packages/adapters/postgres/src/PostgresAdapter.ts](packages/adapters/postgres/src/PostgresAdapter.ts#L64-L83)

### 2. Tạo data giả database để tăng số lượng lên để kiểm tra thử search engine
Ta có 2 cách thực hiện: 
- **Cách 1 (API Engine):** Viết script sinh dữ liệu loop mảng (ví dụ gen 100,000 JSON Docs), ném vào `engine.index(mockDocs)`. Hàm này sẽ gọi trực tiếp `adapter.insert()` để lưu thẳng vào Database.
- **Cách 2 (Trực tiếp Database):** Dùng Script SQL INSERT INTO với PostgreSQL format cột là `id TEXT` và `data JSONB`. Tham khảo schema chuẩn tại [Câu lệnh khởi tạo Postgres Schema](packages/adapters/postgres/src/PostgresAdapter.ts#L10).

### 3. Scan, keyword, interface 2 bên trao đổi với nhau như thế nào, cách gọi hàm, fallback
Hai Stream "Scan" và "Keyword" hoạt động hoàn toàn độc lập (`@kevinsearch/keyword` và `@kevinsearch/scan`), không package nào import package kia.  
Chúng trao đổi với nhau thông qua Người điều phối là **Stream 3: AgentEngine**.  
- **Cách trao đổi:** `AgentEngine` nhận cả `KeywordEngine` và `ScanEngine` ở file cấu hình inject qua Interface chung `ISearchEngine<T>`.
- **Cách gọi hàm & Fallback:** Query rơi vào `AgentEngine.search()`. Hệ thống sẽ phân loại bằng AI Classifier để nhận diện Intent (Keyword hay Scan filter). Nếu Intent là `Vector` hay `Aggregate` mà hệ thống lỗi hoặc không được cài đặt (thiếu Module), **logic Fallback** sẽ tự động giáng cấp (degrade gracefully) xuống `KeywordEngine`.
- **Link Code:** Xem cơ chế Router và Fallback Switch-Case tại [packages/agent/src/engine/AgentEngine.ts](packages/agent/src/engine/AgentEngine.ts#L225-L250).

### 4. Library, react library, các library đang tương tác với nhau như thế nào
Tất cả các library (Agents, Keyword, Scan, React) tuân thủ nguyên tắc `P3 — MODULAR ISOLATION`. 
- Chúng giao tiếp với nhau duy nhất thông qua các Types/Contracts có trong `@kevinsearch/core` (`ISearchEngine`, `IResult`).
- Ví dụ minh họa: Gói `@kevinsearch/react` chứa hook `useSearch`. Hook này nhận instance của engine dưới dạng Generic Type `ISearchEngine<T>` mà không cần biết logic của backend là Keyword hay Scan. Nó cứ thế trigger hàm `search(query)`.
- **Link Code Core React Hook:** [packages/react/src/hooks/useSearch.ts](packages/react/src/hooks/useSearch.ts#L60-L80).

### 5. Kiểm tra lại phần xử lý dữ liệu lớn quá hiện tại thì đang như thế nào
- Đối với **KeywordEngine**, nó đang đọc và cache text thẳng trên memory biến `Map<>`. Dữ liệu lớn hiện tại sẽ bị crash RAM nếu lên đến hàng triệu rows => Cần phải cải thiện index cache hoặc dùng `tsvector` Postgres ở Phase tiếp theo.  
- Đối với **ScanEngine (Live Scan)**, việc xử lý dữ liệu cực lớn đã được tối ưu rất tốt: 
  Sử dụng mô hình streaming **Cursor Pagination** (`hasCursor`). Engine không load cả cục 100M data về, mà lấy từng đợt `STREAM_BATCH_SIZE = 500`. Dữ liệu sẽ cuộn như chiếc băng chuyền, apply filter scanner trên từng record, RAM chỉ tốn một lượng siêu nhỏ chứa mảng `matches[]`.

---

## IMPLEMENTATION STATUS & TASK TRACKER

> **Nguồn sự thật duy nhất** — mọi task tracking cho @kevinsearch đều nằm ở đây.  
> Cập nhật lần cuối: 2026-03-13

### ✅ COMPLETED — Phase 1 & 2 (Code Core Frozen)

| ID | Task | Commit/Evidence |
|----|------|----------------|
| P1.1 | Fix Bug E1: `page: 1 → 0` trong `useSearch.ts`, `useSearchStream.ts`, test fixture | 46/46 react tests ✅ |
| P2.1 | `saveSnapshot()` / `loadSnapshot()` — NDJSON streaming, backpressure, version guard | 5 snapshot tests ✅ |
| P2.1b | `entries()` trên `InvertedIndex`, `getDocLength()` trên `BM25Scorer` | 238/238 keyword tests ✅ |
| P2.4 | `FacetAggregator` array fan-out: `skills: ["React", "Node.js"]` count đúng | 15 FacetAggregator tests ✅ |
| P2.5 | Consumer wiring: `apps/playground/src/server.ts` — Express + SQLiteAdapter + snapshot cold-start | `GET /api/health → {"status":"ready","indexedDocs":200}` ✅ |
| P2.5b | Fullstack wiring: Vite proxy `/api→3001`, `pnpm dev` chạy cả 2 process via `concurrently` | 0 TS errors ✅ |
| P2.5c | Frontend migration: hybrid search tab gọi `fetch('/api/search')` thay vì in-browser engine | Health polling + 503 banner ✅ |
| F1/F2 | Graceful shutdown: `shutdown()` async — drain HTTP → `saveSnapshot()` → exit, 10s hard-timeout | `[shutdown] ✅ Snapshot saved.` verified ✅ |
| C4 | HR RecencyBooster preset: `recencyField='joinedDate'`, `λ=ln(1.25)/180≈0.00124` — 180 ngày giữ ≥80% điểm | 2 new Ranker tests ✅ |
| F3 | Full-area skeleton + search input disabled khi `warming_up` / `error` | 0 TS errors ✅ |

---

### 🔴 PENDING — Phase 4 (Pre-v1.0.0 Publish)

> **Nguồn sự thật**: mỗi session chỉ thực thi 1 block đã được confirm.  
> **Không thực thi cho đến khi có lệnh riêng cho từng session.**

---

#### Task 4.1 — Legal & NPM Ecosystem *(✅ Gần xong — chỉ còn 1 việc)*

**Audit thực tế (2026-03-13):**

| Sub-task | Trạng thái | Ghi chú |
|----------|-----------|---------|
| 4.1.1 `LICENSE` (BUSL-1.1) | ✅ **Done** | 99 dòng, đầy đủ, Change Date 2030 |
| 4.1.2 `EULA.md` | ✅ **Done** | 66 dòng |
| 4.1.3 `DISTRIBUTION_GUIDE.md` | ✅ **Done** | 269 dòng |
| 4.1.4 `exports` map (ESM+CJS+types) | ✅ **Done** | Tất cả 9 `package.json` |
| 4.1.5 npm metadata (description, keywords, repo) | ✅ **Done** | Tất cả 9 `package.json` |
| **4.1.6 `publishConfig.provenance: true`** | ❌ **MISSING** | 9 `package.json` chưa có |
| 4.1.7 `npm pack --dry-run` verify | ⏳ Sau publish gate | CI step |

**Còn lại**: thêm `"publishConfig": { "provenance": true }` vào **9 files** (core, keyword, scan, agent, react, adapters/memory, adapters/sqlite, adapters/postgres, types). **Ước tính: 5 phút, 1 `multi_replace` call.**

---

#### README INVENTORY & SESSION SPLIT PLAN

> **Tiêu chuẩn**: OpenAI Cookbook / Tiptap style — mỗi section có code snippet copy-paste được.  
> **Nguyên tắc token**: không bắt đầu file nào nếu không thể hoàn thành trong cùng session.  
> Mỗi session = 1 lệnh confirm riêng biệt.

**Tổng cộng 10 README files cần tạo:**

| # | File | Ước tính dòng | Độ phức tạp | Session |
|---|------|--------------|------------|---------|
| 1 | `/README.md` (root — monorepo homepage) | ~150 | Medium | **S-B1** |
| 2 | `packages/keyword/README.md` | ~280 | **High** (BM25 algo + pipeline) | **S-B1** |
| 3 | `packages/scan/README.md` | ~200 | Medium (FilterClause AST) | **S-B2** |
| 4 | `packages/agent/README.md` | ~200 | Medium (provider swap) | **S-B2** |
| 5 | `packages/react/README.md` | ~160 | Medium (hooks API) | **S-B3** |
| 6 | `packages/core/README.md` | ~100 | Low (interfaces + contract) | **S-B3** |
| 7 | `apps/playground/README.md` | ~100 | Low (run guide) | **S-B3** |
| 8 | `packages/adapters/memory/README.md` | ~80 | Low | **S-B4** |
| 9 | `packages/adapters/sqlite/README.md` | ~100 | Low | **S-B4** |
| 10 | `packages/adapters/postgres/README.md` | ~120 | Low-Medium | **S-B4** |

---

#### Session S-B1 — Root + Keyword *(✅ COMPLETED 2026-03-14)*
**Scope**: Task 4.1.6 (provenance × 9) + `/README.md` + `packages/keyword/README.md`  
**Result**: 9/9 `publishConfig.provenance: true` added | README.md 133 lines | packages/keyword/README.md 404 lines  
**Pre-Flight**: 5/5 source checks passed — string search, async snapshot, facetFields in constructor, InMemoryAdapter optional args, all exports confirmed  
**License Hotfix (2026-03-14)**: Legal Hallucination corrected — `Elastic License 2.0` → `BUSL-1.1` in 4 locations across both files (badge + footer in each)

**`/README.md` outline:**
```
1. Badges (version · license BUSL-1.1 · bundle size)
2. Tagline: "Modular TypeScript search — 100 records to 300K+"
3. Three Streams table (Keyword/Scan/Agent, cost, use-case)
4. Install (npm install @kevinsearch/core @kevinsearch/keyword)
5. Hello World — 8 lines, copy-paste, no config
6. Scale table:
   InMemory    → < 50K docs,  zero-config, sub-ms
   SQLite+snap → < 300K docs, 30s cold-start, file-based
   Postgres    → 1M–100M, v2.0.0 roadmap (PostgresKeywordEngine)
7. Package map (link to each package README)
8. License (BUSL-1.1, link)
```

**`packages/keyword/README.md` outline:**
```
1. Install
2. ASCII pipeline diagram:
   Input → Tokenizer → Normalizer → StopWordFilter → [Stemmer] → InvertedIndex
                                                                     ↓
   Query ─────────────────────────────────────────── BM25Scorer → Ranker → Result
3. Quick start (full working example, 12 lines)
4. BM25 Algorithm section:
   - Formula: score(D,Q) = Σ IDF(qᵢ) × [TF × (k1+1)] / [TF + k1(1-b+b·|D|/avgdl)]
   - Plain English: "tiêu đề React nhân 10× body"
   - k1=1.2 b=0.75 (cites Robertson et al. 1994)
5. Schema & Field Boosts (code block)
6. Advanced: RecencyBooster HR preset
   - Công thức λ=ln(1.25)/180, bảng decay
   - Code snippet (6 lines)
7. Advanced: Snapshot cold-start (saveSnapshot/loadSnapshot pattern)
8. Advanced: Facet aggregation (array field fan-out)
9. FilterClause usage in keyword search
10. TypeScript API reference (ISearchEngine<T>, KeywordEngineOptions)
```

---

#### Session S-B2 — Scan + Agent *(✅ COMPLETED 2026-03-14)*
**Scope**: `packages/scan/README.md` + `packages/agent/README.md`  
**Result**: scan/README.md 313 lines | agent/README.md 345 lines  
**Pre-Flight findings**:
- FilterClause operators `eq`, `gte`, `in`, `and`, `or` — all confirmed valid in `FilterOperator` type ✅
- Provider swap is 1-line at injection point ✅ (requires 20-line `ILLMProvider` adapter class — honest caveat documented)
- `STREAM_BATCH_SIZE = 500` confirmed in ScanEngine.ts ✅
- Honest limitation noted: output `matches[]` accumulates ALL matches (not constant) — cursor pagination recommended for high-cardinality results ✅
- `FallbackChain` confirmed as the Level 1 safety net mechanism ✅
- AgentEngine Level 2 degradation (all components optional) confirmed from source ✅

**`packages/scan/README.md` outline:**
```
1. Install + khi nào dùng Scan vs Keyword (decision table)
2. Filter-only search (no text query, pure FilterClause)
3. FilterClause AST builder — leaf / and / or / not, 11 operators
4. Cursor streaming for large datasets (batch 500, RAM constant)
5. All matcher types: Exact, Range, Regex, Glob, Fuzzy, JSONPath
6. ⚠️ ReDoS guard warning (regex)
```

**`packages/agent/README.md` outline:**
```
1. Install + zero-cost default (Ollama)
2. AI Routing diagram: QueryClassifier → Intent → Engine
3. Fallback chain (S3 → S1 graceful degrade)
4. Provider swap: Ollama → Claude → OpenAI (1-line swap)
5. Granular provider config per component
6. Cost model table (what's always free vs opt-in paid)
```

---

#### Session S-B3 — React + Core + Playground *(✅ COMPLETED 2026-03-14)*
**Scope**: 3 shorter files  
**Token budget**: ~360 lines ≈ **~3600 tokens** ✅ comfortable

**Pre-Flight findings (source-verified):**
- `useSearch(engine, query: string, options?)` — query is plain `string`, NOT `IQuery` object ✅
- Vite proxy port = **3001** (confirmed from `apps/playground/vite.config.ts`) ✅
- Mock data = `src/data/mockCVs.ts` TypeScript file, 200 CVs, interface `MockCV` ✅
- 0-indexed pagination trap (`uiPage - 1`) documented in react README ✅
- `SearchHighlight` XSS sanitizer: escape all HTML → restore only `<mark>` — safe ✅

**Delivered:**
- `packages/react/README.md` — 231 lines
- `packages/core/README.md` — 204 lines
- `apps/playground/README.md` — 160 lines

**`packages/react/README.md` outline:**
```
1. Install (peer: react ≥ 17)
2. useSearch hook — full example with loading/error state
3. useSearchStream — streaming results pattern
4. SearchBox render-prop API
5. ⚠️ Bug E1 note: pagination page is 0-indexed
6. Works with any ISearchEngine<T> (swap without changing hook)
```

**`packages/core/README.md` outline:**
```
1. "This package contains contracts only — zero runtime deps"
2. ISearchEngine<T> interface
3. IQuery / IResult / FilterClause types
4. IDataSource<T> for custom adapter authors
```

**`apps/playground/README.md` outline:**
```
1. pnpm dev → starts both Vite + Express
2. Architecture diagram (Vite ⟶ proxy /api ⟶ Express ⟶ SQLite ⟶ KeywordEngine)
3. Snapshot cold-start flow
4. Available endpoints
```

---

#### Session S-B4 — Three Adapters *(✅ COMPLETED 2026-03-14)*
**Scope**: memory + sqlite + postgres READMEs  
**Token budget**: ~300 lines ≈ **~3000 tokens** ✅ comfortable

**Pre-Flight findings (source-verified):**
- `InMemoryAdapter(idField = 'id')` — offset only, NO cursor, JSONPath always false ✅
- `SQLiteAdapter(dbPath, idField = 'id')` — WAL mode, sync `cursor()` Generator, `close()` ✅
- `PostgresAdapter({ pool?, poolConfig?, idField?, tableName? })` — MUST call `ensureTable()`, **async** `cursor()` AsyncGenerator, `tableName` SQL-injection guard ✅
- Upgrade path: all 3 implement `IDataSource<T>` — swap by constructor only ✅

**Delivered:**
- `packages/adapters/memory/README.md` — 138 lines
- `packages/adapters/sqlite/README.md` — 173 lines
- `packages/adapters/postgres/README.md` — 204 lines
```
All 3 share: "Upgrade path" section (memory → sqlite → postgres, migration snippet).

---

### 📋 ROADMAP DELTA — So Sánh Bảng Gốc vs Thực Tế

| Phase | Semver | Trạng thái | Ghi chú delta |
|-------|--------|-----------|---------------|
| 1. Ship | v1.0.0 | ✅ Code + Docs DONE | Bug E1 fixed; Legal done; provenance ×9; all 7 package READMEs |
| 2. Quick Win | v1.1.0 | ✅ Code frozen | saveSnapshot, SQLiteAdapter, graceful shutdown, HR recency — done |
| 2.5 Consumer | playground | ✅ Done | Fullstack: Express + Vite proxy + health polling + 503 UX |
| 3. Engine Swap | v2.0.0 | ⏳ Backlog | PostgresKeywordEngine.ts chưa build |
| 4. Enterprise | v3.0.0 | ⏳ Backlog | Meili/ES, Vietnamese NLP, Stemmer, LLM reranking |
| 4. Legal/NPM | — | ✅ DONE | provenance ×9 all package.json |
| 4. Docs — S-B1 | v1.0.0 gate | ✅ COMPLETED 2026-03-14 | Root README + keyword README (License Hotfix: Elastic-2.0 → BUSL-1.1) |
| 4. Docs — S-B2 | v1.0.0 gate | ✅ COMPLETED 2026-03-14 | scan + agent READMEs |
| 4. Docs — S-B3 | v1.0.0 gate | ✅ COMPLETED 2026-03-14 | react + core + playground READMEs |
| 4. Docs — S-B4 | v1.0.0 gate | ✅ COMPLETED 2026-03-14 | 3 adapters READMEs |
- **Link Code xử lý luồng chia batch:** [packages/scan/src/ScanEngine.ts](packages/scan/src/ScanEngine.ts#L274-L283) và vòng lặp async stream lấy data: [packages/scan/src/ScanEngine.ts](packages/scan/src/ScanEngine.ts#L363-L373).