import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SearchError } from '@kevinsearch/core'
import type { ILLMProvider, LLMMessage, LLMOptions, FunctionCallResult, Tool } from '@kevinsearch/core'
import { FallbackChain } from '../FallbackChain.js'

// ─────────────────────────────────────────────────────────────
// Test helpers
// ─────────────────────────────────────────────────────────────

function makeProvider(
  name: string,
  opts: { fail?: boolean } = {},
): ILLMProvider {
  const { fail = false } = opts
  const providerErr = () => new Error(`${name} provider error`)

  return {
    modelName: name,
    provider: 'custom',

    complete: vi.fn().mockImplementation(async (_messages: LLMMessage[], _opts?: LLMOptions) => {
      if (fail) throw providerErr()
      return `response from ${name}`
    }),

    stream: vi.fn().mockImplementation(async function* (
      _messages: LLMMessage[],
      _opts?: LLMOptions,
    ) {
      if (fail) throw providerErr()
      yield `chunk from ${name}`
    }),

    functionCall: vi.fn().mockImplementation(
      async (_messages: LLMMessage[], _tools: Tool[], _opts?: LLMOptions) => {
        if (fail) throw providerErr()
        return { tool: 'search', arguments: { source: name } } satisfies FunctionCallResult
      },
    ),
  }
}

// ─────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────

describe('FallbackChain', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  // ── Construction ────────────────────────────────────────────

  it('throws PROVIDER_NOT_CONFIGURED when constructed with empty array', () => {
    expect(() => new FallbackChain([])).toThrow(SearchError)
    try {
      new FallbackChain([])
    } catch (err) {
      expect(err).toBeInstanceOf(SearchError)
      if (err instanceof SearchError) {
        expect(err.code).toBe('PROVIDER_NOT_CONFIGURED')
      }
    }
  })

  it('exposes modelName and provider from first provider', () => {
    const p1 = makeProvider('llama3-local')
    const chain = new FallbackChain([p1])
    expect(chain.modelName).toBe('llama3-local')
    expect(chain.provider).toBe('custom')
  })

  // ── complete() ──────────────────────────────────────────────

  it('returns result from first provider when it succeeds', async () => {
    const p1 = makeProvider('p1')
    const p2 = makeProvider('p2')
    const chain = new FallbackChain([p1, p2])

    const result = await chain.complete([{ role: 'user', content: 'hello' }])
    expect(result).toBe('response from p1')
    expect(p2.complete).not.toHaveBeenCalled()
  })

  it('falls back to second provider when first fails (complete)', async () => {
    const p1 = makeProvider('p1', { fail: true })
    const p2 = makeProvider('p2')
    const chain = new FallbackChain([p1, p2])

    const result = await chain.complete([{ role: 'user', content: 'hello' }])
    expect(result).toBe('response from p2')
    expect(console.warn).toHaveBeenCalledOnce()
  })

  it('throws PROVIDER_CALL_FAILED when all providers fail (complete)', async () => {
    const p1 = makeProvider('p1', { fail: true })
    const p2 = makeProvider('p2', { fail: true })
    const chain = new FallbackChain([p1, p2])

    await expect(chain.complete([{ role: 'user', content: 'hello' }])).rejects.toMatchObject({
      code: 'PROVIDER_CALL_FAILED',
    })
  })

  it('forwards messages and options to provider (complete)', async () => {
    const p1 = makeProvider('p1')
    const chain = new FallbackChain([p1])
    const opts: LLMOptions = { temperature: 0.5, maxTokens: 100 }
    const msgs: LLMMessage[] = [{ role: 'user', content: 'my prompt' }]

    await chain.complete(msgs, opts)
    expect(p1.complete).toHaveBeenCalledWith(msgs, opts)
  })

  // ── functionCall() ──────────────────────────────────────────

  it('returns result from first provider (functionCall)', async () => {
    const p1 = makeProvider('p1')
    const p2 = makeProvider('p2')
    const chain = new FallbackChain([p1, p2])

    const result = await chain.functionCall([{ role: 'user', content: 'task' }], [])
    expect(result.arguments['source']).toBe('p1')
    expect(p2.functionCall).not.toHaveBeenCalled()
  })

  it('falls back to second provider when first fails (functionCall)', async () => {
    const p1 = makeProvider('p1', { fail: true })
    const p2 = makeProvider('p2')
    const chain = new FallbackChain([p1, p2])

    const result = await chain.functionCall([{ role: 'user', content: 'task' }], [])
    expect(result.arguments['source']).toBe('p2')
  })

  it('throws PROVIDER_CALL_FAILED when all providers fail (functionCall)', async () => {
    const p1 = makeProvider('p1', { fail: true })
    const p2 = makeProvider('p2', { fail: true })
    const chain = new FallbackChain([p1, p2])

    await expect(chain.functionCall([{ role: 'user', content: 'task' }], [])).rejects.toMatchObject({
      code: 'PROVIDER_CALL_FAILED',
    })
  })

  // ── stream() ────────────────────────────────────────────────

  it('yields chunks from first provider (stream)', async () => {
    const p1 = makeProvider('p1')
    const p2 = makeProvider('p2')
    const chain = new FallbackChain([p1, p2])

    const chunks: string[] = []
    for await (const chunk of chain.stream([{ role: 'user', content: 'hello' }])) {
      chunks.push(chunk)
    }
    expect(chunks).toEqual(['chunk from p1'])
    expect(p2.stream).not.toHaveBeenCalled()
  })

  it('falls back to second provider when first fails (stream)', async () => {
    const p1 = makeProvider('p1', { fail: true })
    const p2 = makeProvider('p2')
    const chain = new FallbackChain([p1, p2])

    const chunks: string[] = []
    for await (const chunk of chain.stream([{ role: 'user', content: 'hello' }])) {
      chunks.push(chunk)
    }
    expect(chunks).toEqual(['chunk from p2'])
    expect(console.warn).toHaveBeenCalledOnce()
  })

  it('throws PROVIDER_CALL_FAILED when all providers fail (stream)', async () => {
    const p1 = makeProvider('p1', { fail: true })
    const p2 = makeProvider('p2', { fail: true })
    const chain = new FallbackChain([p1, p2])

    const collect = async () => {
      for await (const _ of chain.stream([{ role: 'user', content: 'hello' }])) {
        // consume
      }
    }
    await expect(collect()).rejects.toMatchObject({ code: 'PROVIDER_CALL_FAILED' })
  })

  // ── console.warn behaviour ───────────────────────────────────

  it('logs a warning for each failing provider', async () => {
    const p1 = makeProvider('p1', { fail: true })
    const p2 = makeProvider('p2', { fail: true })
    const p3 = makeProvider('p3')
    const chain = new FallbackChain([p1, p2, p3])

    await chain.complete([{ role: 'user', content: 'hello' }])
    expect(console.warn).toHaveBeenCalledTimes(2)
  })
})
