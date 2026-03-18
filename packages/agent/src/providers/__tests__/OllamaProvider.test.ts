import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { SearchError } from '@kevinsearch/core'
import type { Tool, LLMMessage } from '@kevinsearch/core'
import { OllamaProvider } from '../OllamaProvider.js'

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

/** Build a minimal mock fetch that returns a successful non-streaming /api/chat JSON response. */
function stubCompleteFetch(responsePayload: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue(responsePayload),
      body: null,
    }),
  )
}

/** Build a mock fetch that returns a streaming NDJSON /api/chat response. */
function stubStreamFetch(ndjsonLines: string[]): void {
  const encoder = new TextEncoder()
  // Encode all lines as a single Uint8Array chunk (simplest approach for tests)
  const fullText = ndjsonLines.join('\n') + '\n'
  const fullChunk = encoder.encode(fullText)

  let readCalled = false
  const mockReader = {
    read: vi.fn().mockImplementation(async () => {
      if (!readCalled) {
        readCalled = true
        return { done: false as const, value: fullChunk }
      }
      return { done: true as const, value: undefined }
    }),
    releaseLock: vi.fn(),
  }

  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: { getReader: () => mockReader },
    }),
  )
}

/** Build a mock fetch that returns an HTTP error. */
function stubErrorFetch(status: number): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: false,
      status,
    }),
  )
}

/** Build a mock fetch that throws a network error. */
function stubNetworkError(): void {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')))
}

// ─────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────

describe('OllamaProvider', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // ── Construction ────────────────────────────────────────────

  it('has default baseUrl and modelName', () => {
    const p = new OllamaProvider()
    expect(p.modelName).toBe('llama3')
    expect(p.provider).toBe('ollama')
  })

  it('accepts custom baseUrl and modelName', () => {
    const p = new OllamaProvider({ baseUrl: 'http://myhost:11434', modelName: 'mistral' })
    expect(p.modelName).toBe('mistral')
  })

  // Shared message fixture for complete() and stream() tests
  const userMsg: LLMMessage[] = [{ role: 'user', content: 'say hello' }]

  // ── complete() ──────────────────────────────────────────────

  it('returns response string from non-streaming call', async () => {
    stubCompleteFetch({ message: { role: 'assistant', content: 'hello world' }, done: true })
    const p = new OllamaProvider()
    const result = await p.complete(userMsg)
    expect(result).toBe('hello world')
  })

  it('sends correct POST body to /api/chat', async () => {
    stubCompleteFetch({ message: { role: 'assistant', content: 'ok' }, done: true })
    const p = new OllamaProvider({ modelName: 'mistral' })
    const testMsg: LLMMessage[] = [{ role: 'user', content: 'test prompt' }]
    await p.complete(testMsg)

    const mockFetch = vi.mocked(fetch as ReturnType<typeof vi.fn>)
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://localhost:11434/api/chat')
    const body = JSON.parse(init.body as string) as Record<string, unknown>
    expect(body).toMatchObject({ model: 'mistral', messages: testMsg, stream: false })
  })

  it('passes system messages through in the messages array', async () => {
    stubCompleteFetch({ message: { role: 'assistant', content: 'ok' }, done: true })
    const p = new OllamaProvider()
    const msgs: LLMMessage[] = [
      { role: 'system', content: 'be helpful' },
      { role: 'user', content: 'prompt' },
    ]
    await p.complete(msgs)

    const mockFetch = vi.mocked(fetch as ReturnType<typeof vi.fn>)
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit]
    const body = JSON.parse(init.body as string) as Record<string, unknown>
    const sentMessages = body['messages'] as LLMMessage[]
    expect(sentMessages[0]).toEqual({ role: 'system', content: 'be helpful' })
  })

  it('throws PROVIDER_CALL_FAILED on network error (complete)', async () => {
    stubNetworkError()
    const p = new OllamaProvider()
    await expect(p.complete(userMsg)).rejects.toMatchObject({ code: 'PROVIDER_CALL_FAILED' })
  })

  it('throws PROVIDER_CALL_FAILED on HTTP error response (complete)', async () => {
    stubErrorFetch(500)
    const p = new OllamaProvider()
    await expect(p.complete(userMsg)).rejects.toMatchObject({
      code: 'PROVIDER_CALL_FAILED',
    })
    await expect(p.complete(userMsg)).rejects.toBeInstanceOf(SearchError)
  })

  it('throws PROVIDER_CALL_FAILED on unexpected JSON shape', async () => {
    stubCompleteFetch({ unexpected: 'shape' })
    const p = new OllamaProvider()
    await expect(p.complete(userMsg)).rejects.toMatchObject({ code: 'PROVIDER_CALL_FAILED' })
  })

  // ── stream() ────────────────────────────────────────────────

  it('yields response chunks from streaming NDJSON', async () => {
    stubStreamFetch([
      '{"message":{"role":"assistant","content":"hello"},"done":false}',
      '{"message":{"role":"assistant","content":" world"},"done":false}',
      '{"message":{"role":"assistant","content":""},"done":true}',
    ])
    const p = new OllamaProvider()
    const chunks: string[] = []
    for await (const chunk of p.stream(userMsg)) {
      chunks.push(chunk)
    }
    expect(chunks).toEqual(['hello', ' world'])
  })

  it('stops yielding after done:true line', async () => {
    stubStreamFetch([
      '{"message":{"role":"assistant","content":"stop here"},"done":true}',
      '{"message":{"role":"assistant","content":"should not appear"},"done":false}',
    ])
    const p = new OllamaProvider()
    const chunks: string[] = []
    for await (const chunk of p.stream(userMsg)) {
      chunks.push(chunk)
    }
    expect(chunks).toEqual(['stop here'])
  })

  it('sends stream:true in request body', async () => {
    stubStreamFetch(['{"message":{"role":"assistant","content":"ok"},"done":true}'])
    const p = new OllamaProvider()
    for await (const _ of p.stream(userMsg)) {
      // consume
    }
    const mockFetch = vi.mocked(fetch as ReturnType<typeof vi.fn>)
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit]
    const body = JSON.parse(init.body as string) as Record<string, unknown>
    expect(body['stream']).toBe(true)
  })

  it('throws PROVIDER_CALL_FAILED on network error (stream)', async () => {
    stubNetworkError()
    const p = new OllamaProvider()
    const collect = async () => {
      for await (const _ of p.stream(userMsg)) {/* consume */}
    }
    await expect(collect()).rejects.toMatchObject({ code: 'PROVIDER_CALL_FAILED' })
  })

  // ── functionCall() ──────────────────────────────────────────

  const sampleTools: Tool[] = [
    {
      name: 'search',
      description: 'Search documents',
      parameters: { query: { type: 'string' } },
    },
  ]

  it('parses tool name and arguments from JSON response', async () => {
    stubCompleteFetch({
      message: { role: 'assistant', content: '{"tool":"search","arguments":{"query":"hello world"}}' },
      done: true,
    })
    const p = new OllamaProvider()
    const result = await p.functionCall([{ role: 'user', content: 'find docs about hello' }], sampleTools)
    expect(result.tool).toBe('search')
    expect(result.arguments['query']).toBe('hello world')
  })

  it('extracts JSON even when model adds preamble text', async () => {
    stubCompleteFetch({
      message: { role: 'assistant', content: 'Sure, here is the result:\n{"tool":"search","arguments":{"query":"test"}}' },
      done: true,
    })
    const p = new OllamaProvider()
    const result = await p.functionCall([{ role: 'user', content: 'search for test' }], sampleTools)
    expect(result.tool).toBe('search')
  })

  it('throws PROVIDER_CALL_FAILED when no JSON found in response', async () => {
    stubCompleteFetch({ message: { role: 'assistant', content: 'I cannot help with that.' }, done: true })
    const p = new OllamaProvider()
    await expect(p.functionCall([{ role: 'user', content: 'task' }], sampleTools)).rejects.toMatchObject({
      code: 'PROVIDER_CALL_FAILED',
    })
  })

  it('throws PROVIDER_CALL_FAILED when JSON missing required fields', async () => {
    stubCompleteFetch({ message: { role: 'assistant', content: '{"action":"do_something"}' }, done: true })
    const p = new OllamaProvider()
    await expect(p.functionCall([{ role: 'user', content: 'task' }], sampleTools)).rejects.toMatchObject({
      code: 'PROVIDER_CALL_FAILED',
    })
  })

  it('injects tools as system message in the messages array', async () => {
    stubCompleteFetch({ message: { role: 'assistant', content: '{"tool":"search","arguments":{}}' }, done: true })
    const p = new OllamaProvider()
    await p.functionCall([{ role: 'user', content: 'find docs' }], sampleTools)

    const mockFetch = vi.mocked(fetch as ReturnType<typeof vi.fn>)
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit]
    const body = JSON.parse(init.body as string) as Record<string, unknown>
    const messages = body['messages'] as Array<{ role: string; content: string }>
    const systemMsg = messages[0]
    expect(systemMsg?.role).toBe('system')
    expect(systemMsg?.content.includes('search')).toBe(true)
  })
})
