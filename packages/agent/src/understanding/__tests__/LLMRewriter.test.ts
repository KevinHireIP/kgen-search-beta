import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { ILLMProvider, LLMMessage, LLMOptions, Tool, FunctionCallResult } from '@kevinsearch/core'
import { LLMRewriter } from '../LLMRewriter.js'

// ─────────────────────────────────────────────────────────────
// MockLLMProvider — custom mock implementing ILLMProvider
// Controls what `complete()` returns per test via vi.fn().
// ─────────────────────────────────────────────────────────────

class MockLLMProvider implements ILLMProvider {
  readonly modelName = 'mock-model'
  readonly provider = 'custom' as const

  /** Controlled per-test via .mockResolvedValue() / .mockRejectedValue(). */
  complete = vi.fn<(messages: LLMMessage[], options?: LLMOptions) => Promise<string>>()

  async *stream(_messages: LLMMessage[], _options?: LLMOptions): AsyncGenerator<string> {
    // Not exercised in LLMRewriter tests.
  }

  async functionCall(
    _messages: LLMMessage[],
    _tools: Tool[],
    _opts?: LLMOptions,
  ): Promise<FunctionCallResult> {
    return { tool: 'stub', arguments: {} }
  }
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

/** Wrap a JSON string in a markdown code fence — simulates local model output. */
const markdownJson = (json: string, lang = 'json'): string =>
  `\`\`\`${lang}\n${json}\n\`\`\``

// ─────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────

describe('LLMRewriter', () => {
  let provider: MockLLMProvider
  let rewriter: LLMRewriter

  beforeEach(() => {
    provider = new MockLLMProvider()
    rewriter = new LLMRewriter(provider)
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  // ── Happy path ────────────────────────────────────────────────

  it('parses a plain JSON string array from LLM', async () => {
    provider.complete.mockResolvedValue('["react developer", "reactjs engineer", "frontend dev"]')
    const result = await rewriter.rewrite('react dev')
    expect(result).toEqual(['react developer', 'reactjs engineer', 'frontend dev'])
  })

  it('cleans ```json code fence before parsing (local model simulation)', async () => {
    const json = '["react developer", "js engineer"]'
    provider.complete.mockResolvedValue(markdownJson(json, 'json'))
    const result = await rewriter.rewrite('react dev')
    expect(result).toEqual(['react developer', 'js engineer'])
  })

  it('cleans generic ``` fence (no language tag)', async () => {
    const json = '["term-a", "term-b"]'
    provider.complete.mockResolvedValue(markdownJson(json, ''))
    const result = await rewriter.rewrite('query')
    expect(result).toEqual(['term-a', 'term-b'])
  })

  it('handles extra whitespace inside fences', async () => {
    provider.complete.mockResolvedValue('```json\n  ["spaced", "terms"]  \n```')
    const result = await rewriter.rewrite('query')
    expect(result).toEqual(['spaced', 'terms'])
  })

  it('passes the original query to provider.complete as user message', async () => {
    provider.complete.mockResolvedValue('["synonym"]')
    await rewriter.rewrite('my query')
    const callArgs = provider.complete.mock.calls[0]
    const messages = callArgs?.[0] as LLMMessage[]
    // Last message should be the user query
    const userMsg = messages[messages.length - 1]
    expect(userMsg?.role).toBe('user')
    expect(userMsg?.content).toBe('my query')
  })

  it('includes a system message with format instructions', async () => {
    provider.complete.mockResolvedValue('["x"]')
    await rewriter.rewrite('q')
    const callArgs = provider.complete.mock.calls[0]
    const messages = callArgs?.[0] as LLMMessage[]
    expect(messages[0]?.role).toBe('system')
  })
  // ── JSON shape validation ─────────────────────────────────────

  it('falls back to [query] when LLM returns invalid JSON', async () => {
    provider.complete.mockResolvedValue('this is not json at all')
    const result = await rewriter.rewrite('original query')
    expect(result).toEqual(['original query'])
  })

  it('falls back to [query] when LLM returns a JSON object (not array)', async () => {
    provider.complete.mockResolvedValue('{"key": "value"}')
    const result = await rewriter.rewrite('query')
    expect(result).toEqual(['query'])
  })

  it('falls back to [query] when LLM returns an array of non-strings', async () => {
    provider.complete.mockResolvedValue('[1, 2, 3]')
    const result = await rewriter.rewrite('query')
    expect(result).toEqual(['query'])
  })

  it('falls back to [query] when LLM returns a mixed array', async () => {
    provider.complete.mockResolvedValue('["valid", 42, null]')
    const result = await rewriter.rewrite('query')
    expect(result).toEqual(['query'])
  })

  it('falls back to [query] when LLM returns null', async () => {
    provider.complete.mockResolvedValue('null')
    const result = await rewriter.rewrite('query')
    expect(result).toEqual(['query'])
  })

  // ── Provider errors ───────────────────────────────────────────

  it('falls back to [query] when provider.complete throws', async () => {
    provider.complete.mockRejectedValue(new Error('network timeout'))
    const result = await rewriter.rewrite('the query')
    expect(result).toEqual(['the query'])
  })

  it('NEVER throws — always returns a non-empty array', async () => {
    provider.complete.mockRejectedValue(new TypeError('unexpected'))
    await expect(rewriter.rewrite('q')).resolves.toEqual(['q'])
  })

  // ── Markdown JSON with model-specific preamble ────────────────

  it('cleans markdown fence even when text is UPPERCASE ```JSON', async () => {
    provider.complete.mockResolvedValue('```JSON\n["result"]\n```')
    const result = await rewriter.rewrite('q')
    expect(result).toEqual(['result'])
  })
})
