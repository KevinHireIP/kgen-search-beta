# Hướng dẫn Tích hợp AI — @kevinsearch/agent

> Phiên bản: Phase 3 | Cập nhật: 2026-03-11

---

## Mục lục

1. [Kiến trúc Tổng quan](#1-kiến-trúc-tổng-quan)
2. [Cắm nhiều AI Model khác nhau (ILLMProvider)](#2-cắm-nhiều-ai-model-khác-nhau-illmprovider)
3. [Kiểm soát hành vi AI bằng Meta Prompt (System Prompt)](#3-kiểm-soát-hành-vi-ai-bằng-meta-prompt-system-prompt)
4. [Lớp ứng dụng cuối: RAG — Dùng kết quả tìm kiếm làm ngữ cảnh cho AI](#4-lớp-ứng-dụng-cuối-rag)

---

## 1. Kiến trúc Tổng quan

`@kevinsearch/agent` được thiết kế theo nguyên tắc **P1 — Zero Cost by Default**.
Tất cả chi phí AI là **tùy chọn** và chỉ phát sinh khi bạn chủ động bật lên.

```
Luồng xử lý của AgentEngine:

User Query
    │
    ▼
QueryClassifier ──► intent: 'keyword' | 'semantic' | 'filter' | 'aggregate' | ...
    │
    ▼
┌───┴──────────────────────────────────────────────────────┐
│                     Switch-case Router                    │
├───────────────┬──────────────┬────────────┬──────────────┤
│   'keyword'   │  'semantic'  │  'filter'  │ 'aggregate'  │
│  (+ rewriter) │ (+ vector)   │  'scan'    │ (decomposer) │
│      │        │      │       │    + scan  │      │       │
│  KeywordEng.  │  VectorStore │  ScanEng.  │ SubTasks +   │
│               │  + Keyword   │            │ HybridScorer │
│               │  HybridRRF   │            │              │
└───────────────┴──────────────┴────────────┴──────────────┘
    │
    ▼
IResult<T>  (metadata.stream = 3)
```

---

## 2. Cắm nhiều AI Model khác nhau (ILLMProvider)

### 2.1 Interface cốt lõi

Tất cả AI model đều phải triển khai interface `ILLMProvider` từ `@kevinsearch/core`:

```typescript
import type { ILLMProvider, LLMOptions } from '@kevinsearch/core'

// Interface bạn cần triển khai:
// interface ILLMProvider {
//   readonly model: string
//   complete(prompt: string, options?: LLMOptions): Promise<string>
//   functionCall(prompt: string, tools: Tool[], options?: LLMOptions): Promise<FunctionCallResult>
// }
```

### 2.2 Provider có sẵn (miễn phí)

#### Ollama (local — 100% miễn phí, chạy offline)

```typescript
import { OllamaProvider } from '@kevinsearch/agent'

const ollamaProvider = new OllamaProvider({
  model: 'llama3',           // Tên model trong Ollama
  baseUrl: 'http://localhost:11434', // Địa chỉ Ollama server
})
```

#### @xenova/transformers (local embeddings — 100% miễn phí)

```typescript
import { TransformersJSProvider } from '@kevinsearch/agent'

const embeddingProvider = new TransformersJSProvider({
  localModelPath: 'Xenova/all-MiniLM-L6-v2', // Model từ HuggingFace Hub
})
```

### 2.3 Tích hợp OpenAI / Gemini / Claude (tùy chọn trả phí)

Bạn tự viết một lớp `ILLMProvider` để bọc API bên ngoài:

```typescript
import type { ILLMProvider, LLMOptions, FunctionCallResult, Tool } from '@kevinsearch/core'

export class OpenAIProvider implements ILLMProvider {
  readonly model: string

  constructor(private readonly apiKey: string, model = 'gpt-4o') {
    this.model = model
  }

  async complete(prompt: string, options?: LLMOptions): Promise<string> {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          ...(options?.systemPrompt ? [{ role: 'system', content: options.systemPrompt }] : []),
          { role: 'user', content: prompt },
        ],
        temperature: options?.temperature ?? 0.7,
        max_tokens: options?.maxTokens ?? 512,
      }),
    })
    const json = await response.json() as { choices: Array<{ message: { content: string } }> }
    return json.choices[0]?.message.content ?? ''
  }

  async functionCall(
    _prompt: string,
    _tools: Tool[],
    _options?: LLMOptions,
  ): Promise<FunctionCallResult> {
    // Triển khai function calling nếu cần
    return { tool: 'none', arguments: {} }
  }
}
```

### 2.4 FallbackChain — Tự động chuyển sang provider dự phòng

`FallbackChain` cho phép bạn xếp hạng ưu tiên nhiều provider. Nếu provider đầu tiên lỗi (rate limit, mất mạng, ...) sẽ tự động thử provider tiếp theo:

```typescript
import { FallbackChain, OllamaProvider } from '@kevinsearch/agent'

const provider = new FallbackChain([
  new OllamaProvider({ model: 'llama3' }),      // Thử Ollama local trước
  new OpenAIProvider(process.env.OPENAI_KEY!),  // Fallback sang OpenAI nếu Ollama lỗi
])
```

### 2.5 Khởi tạo AgentEngine đầy đủ

```typescript
import {
  AgentEngine,
  OllamaProvider,
  TransformersJSProvider,
  EmbeddingGenerator,
  VectorStore,
  HybridScorer,
  LLMRewriter,
  TaskDecomposer,
  QueryClassifier,
} from '@kevinsearch/agent'
import { KeywordEngine } from '@kevinsearch/keyword'
import { ScanEngine } from '@kevinsearch/scan'

type MyDoc = { id: string; title: string; content: string }

// 1. Khởi tạo các provider
const llmProvider = new OllamaProvider({ model: 'llama3' })
const embeddingProvider = new TransformersJSProvider({
  localModelPath: 'Xenova/all-MiniLM-L6-v2',
})

// 2. Khởi tạo các sub-engine
const keywordEngine = new KeywordEngine<MyDoc>({ idField: 'id', fields: ['title', 'content'] })
const scanEngine = new ScanEngine<MyDoc>({ idField: 'id' })
const embeddingGenerator = new EmbeddingGenerator({ provider: embeddingProvider })
const vectorStore = new VectorStore()
const hybridScorer = new HybridScorer<MyDoc>((doc) => doc.id)

// 3. Khởi tạo AgentEngine
const engine = new AgentEngine<MyDoc>({
  keywordEngine,
  scanEngine,
  idExtractor: (doc) => doc.id,
  embeddingGenerator,
  vectorStore,
  hybridScorer,
  classifier: new QueryClassifier(),
  rewriter: new LLMRewriter(llmProvider),
  decomposer: new TaskDecomposer(llmProvider),
})

// 4. Index dữ liệu
await engine.index([
  { id: '1', title: 'React Developer', content: 'Frontend engineer với kinh nghiệm React' },
  { id: '2', title: 'Node.js Backend', content: 'Backend developer chuyên Node.js' },
])

// 5. Tìm kiếm
const result = await engine.search('lập trình viên frontend')
console.log(result.hits)
```

---

## 3. Kiểm soát hành vi AI bằng Meta Prompt (System Prompt)

### 3.1 Meta Prompt là gì?

**Meta Prompt** (hay **System Prompt**) là tập lệnh cấp cao nhất bạn đưa cho AI trước khi nó xử lý bất kỳ câu hỏi nào của người dùng. Nó xác định:

- **Vai trò** của AI (là gì, làm gì)
- **Ngôn ngữ** trả lời
- **Giới hạn** hành vi (chỉ trả lời trong domain X)
- **Định dạng** output bắt buộc

### 3.2 Truyền System Prompt vào provider

```typescript
import type { LLMOptions } from '@kevinsearch/core'

const options: LLMOptions = {
  systemPrompt: `
Bạn là trợ lý tìm kiếm việc làm chuyên nghiệp.
Chỉ trả lời các câu hỏi liên quan đến tuyển dụng, công việc, và kỹ năng.
Luôn trả lời bằng Tiếng Việt.
Nếu câu hỏi nằm ngoài phạm vi tuyển dụng, hãy từ chối lịch sự.
  `.trim(),
  temperature: 0.3,   // Thấp hơn → ổn định hơn, ít sáng tạo hơn
  maxTokens: 256,
}

const response = await llmProvider.complete('tìm lập trình viên React', options)
```

### 3.3 System Prompt của các component nội bộ

`LLMRewriter` và `TaskDecomposer` đều có system prompt **nội bộ cứng** (hardcoded) tối ưu hoá cho các mô hình local nhỏ (Llama 3 8B, Mistral 7B). Bạn không cần truyền thêm — nhưng nếu muốn tuỳ chỉnh cho domain cụ thể, hãy subclass và override:

```typescript
import { LLMRewriter } from '@kevinsearch/agent'
import type { ILLMProvider } from '@kevinsearch/core'

// Rewriter chuyên cho domain tuyển dụng
class JobRewriter extends LLMRewriter {
  override async rewrite(query: string): Promise<string[]> {
    // Trước khi gọi LLM, bổ sung ngữ cảnh domain
    const enriched = `[Tuyển dụng IT] ${query}`
    return super.rewrite(enriched)
  }
}
```

### 3.4 Kiểm soát chi phí qua LLMOptions.temperature

| temperature | Hành vi | Dùng khi nào |
|-------------|---------|--------------|
| 0.0 – 0.2   | Rất ổn định, ít đa dạng | Phân loại intent, trích xuất entities |
| 0.3 – 0.5   | Cân bằng | Query rewriting, task decomposition |
| 0.7 – 1.0   | Sáng tạo, đa dạng | Sinh văn bản, gợi ý, brainstorm |

---

## 4. Lớp ứng dụng cuối: RAG

### 4.1 RAG là gì?

**RAG (Retrieval-Augmented Generation)** là kiến trúc kết hợp tìm kiếm truyền thống với AI sinh văn bản:

```
User Question
      │
      ▼
  AgentEngine.search()       ← Đây là vai trò của @kevinsearch
      │
      ▼
  IResult<T> (top-K docs)    ← Ngữ cảnh thực tế, chính xác
      │
      ▼
  Nhét vào prompt của LLM    ← Đây là "Lớp ứng dụng cuối" của bạn
      │
      ▼
  LLM trả lời có căn cứ      ← Không bịa đặt vì đã có ngữ cảnh
```

### 4.2 Ví dụ: Chat Bot HR dùng RAG

```typescript
import type { IResult } from '@kevinsearch/core'
import type { OllamaProvider } from '@kevinsearch/agent'

type Candidate = { id: string; name: string; skills: string; experience: string }

async function chatWithHRBot(
  userQuestion: string,
  engine: AgentEngine<Candidate>,
  llmProvider: OllamaProvider,
): Promise<string> {
  // Bước 1: Dùng AgentEngine tìm kiếm các ứng viên liên quan
  const searchResult: IResult<Candidate> = await engine.search(userQuestion)

  // Bước 2: Chuyển kết quả tìm kiếm thành context text
  const context = searchResult.hits
    .slice(0, 5) // Chỉ lấy top-5 để không vượt context window
    .map((hit, i) =>
      `[${i + 1}] Tên: ${hit.doc.name}\n` +
      `    Kỹ năng: ${hit.doc.skills}\n` +
      `    Kinh nghiệm: ${hit.doc.experience}`
    )
    .join('\n\n')

  // Bước 3: Xây dựng prompt RAG
  const ragPrompt = `
Dựa trên danh sách ứng viên sau đây:

${context}

Câu hỏi của người dùng: ${userQuestion}

Hãy trả lời câu hỏi dựa HOÀN TOÀN vào thông tin ứng viên đã cung cấp.
Nếu không có ứng viên phù hợp, hãy nói rõ.
  `.trim()

  // Bước 4: Gọi LLM để sinh câu trả lời tự nhiên
  const answer = await llmProvider.complete(ragPrompt, {
    systemPrompt: 'Bạn là trợ lý HR chuyên nghiệp. Chỉ dùng thông tin được cung cấp để trả lời.',
    temperature: 0.3,
    maxTokens: 512,
  })

  return answer
}

// Sử dụng
const answer = await chatWithHRBot(
  'Có ứng viên nào biết React và có trên 3 năm kinh nghiệm không?',
  engine,
  llmProvider,
)
console.log(answer)
```

### 4.3 Kiến trúc nhiều tầng (Multi-turn RAG)

Với ứng dụng chat hội thoại nhiều lượt, lưu lại lịch sử cuộc trò chuyện:

```typescript
type ChatMessage = { role: 'user' | 'assistant'; content: string }

async function multiTurnChat(
  userQuestion: string,
  history: ChatMessage[],
  engine: AgentEngine<Candidate>,
  llmProvider: OllamaProvider,
): Promise<string> {
  // Tìm kiếm ngữ cảnh mới cho câu hỏi hiện tại
  const result = await engine.search(userQuestion)
  const context = result.hits
    .slice(0, 3)
    .map(h => `- ${h.doc.name}: ${h.doc.skills}`)
    .join('\n')

  // Tái cấu trúc lịch sử thành chuỗi hội thoại
  const historyText = history
    .map(m => `${m.role === 'user' ? 'Người dùng' : 'Trợ lý'}: ${m.content}`)
    .join('\n')

  const prompt = [
    historyText,
    `Ngữ cảnh mới:\n${context}`,
    `Người dùng: ${userQuestion}`,
  ].filter(Boolean).join('\n\n')

  return llmProvider.complete(prompt, {
    systemPrompt: 'Bạn là trợ lý HR. Dùng ngữ cảnh và lịch sử hội thoại để trả lời nhất quán.',
    temperature: 0.4,
  })
}
```

### 4.4 Nguyên tắc thiết kế RAG an toàn

| Nguyên tắc | Mô tả |
|-----------|-------|
| **Giới hạn context window** | Chỉ đưa top-3 đến top-5 kết quả vào prompt — quá nhiều sẽ vượt giới hạn token |
| **Source grounding** | Luôn bảo LLM chỉ dùng thông tin được cung cấp — tránh hallucination |
| **Score threshold** | Lọc `hit.score < 0.3` trước khi đưa vào RAG — loại bỏ kết quả không liên quan |
| **Metadata rõ ràng** | Ghi rõ nguồn gốc dữ liệu trong prompt (`[1] Từ hồ sơ ứng viên #123`) |
| **Fallback rõ ràng** | Nếu `result.hits.length === 0`, không gọi LLM — trả về "Không tìm thấy kết quả phù hợp" ngay |

### 4.5 Ví dụ: Fallback an toàn khi không có kết quả

```typescript
async function safeRAG(
  question: string,
  engine: AgentEngine<Candidate>,
  llmProvider: OllamaProvider,
): Promise<string> {
  const result = await engine.search(question)

  // Fallback khi không có kết quả — không gọi LLM, không tốn chi phí
  if (result.hits.length === 0) {
    return 'Không tìm thấy ứng viên phù hợp với yêu cầu của bạn.'
  }

  // Lọc kết quả chất lượng thấp
  const goodHits = result.hits.filter(h => h.score >= 0.3)
  if (goodHits.length === 0) {
    return 'Tìm thấy một số ứng viên nhưng độ phù hợp thấp. Hãy thử từ khóa khác.'
  }

  // Tiếp tục RAG bình thường...
  const context = goodHits.map(h => h.doc.name).join(', ')
  return llmProvider.complete(`Phân tích các ứng viên: ${context}. Câu hỏi: ${question}`)
}
```
