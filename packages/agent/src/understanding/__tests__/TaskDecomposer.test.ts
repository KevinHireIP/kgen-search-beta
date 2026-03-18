import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { ILLMProvider, LLMMessage, LLMOptions, Tool, FunctionCallResult } from '@kevinsearch/core'
import { TaskDecomposer } from '../TaskDecomposer.js'
import type { SubTask } from '../TaskDecomposer.js'

// ─────────────────────────────────────────────────────────────
// MockLLMProvider
// ─────────────────────────────────────────────────────────────

class MockLLMProvider implements ILLMProvider {
  readonly modelName = 'mock-model'
  readonly provider = 'custom' as const

  complete = vi.fn<(messages: LLMMessage[], options?: LLMOptions) => Promise<string>>()

  async *stream(_messages: LLMMessage[], _options?: LLMOptions): AsyncGenerator<string> {
    // Not exercised in TaskDecomposer tests.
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
// Fixtures
// ─────────────────────────────────────────────────────────────

const TASK_SEMANTIC: SubTask = { intent: 'semantic', query: 'senior engineers' }
const TASK_FILTER: SubTask = {
  intent: 'filter',
  query: 'location: NYC',
  dependsOn: ['0'],
}
const TASK_TEMPORAL: SubTask = {
  intent: 'temporal',
  query: 'hired after 2022',
  dependsOn: ['0', '1'],
}

/** Wrap a JSON string in a markdown code fence — simulates local model output. */
const markdownJson = (json: string, lang = 'json'): string =>
  `\`\`\`${lang}\n${json}\n\`\`\``

// ─────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────

describe('TaskDecomposer', () => {
  let provider: MockLLMProvider
  let decomposer: TaskDecomposer

  beforeEach(() => {
    provider = new MockLLMProvider()
    decomposer = new TaskDecomposer(provider)
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  // ── Happy path — valid JSON ───────────────────────────────────

  it('parses a single plain JSON SubTask', async () => {
    provider.complete.mockResolvedValue(JSON.stringify([TASK_SEMANTIC]))
    const result = await decomposer.decompose('senior engineers')
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ intent: 'semantic', query: 'senior engineers' })
  })

  it('parses multiple SubTasks in order', async () => {
    provider.complete.mockResolvedValue(
      JSON.stringify([TASK_SEMANTIC, TASK_FILTER, TASK_TEMPORAL]),
    )
    const result = await decomposer.decompose('complex query')
    expect(result).toHaveLength(3)
    expect(result[0]?.intent).toBe('semantic')
    expect(result[1]?.intent).toBe('filter')
    expect(result[2]?.intent).toBe('temporal')
  })

  it('preserves dependsOn array on subtasks that carry it', async () => {
    provider.complete.mockResolvedValue(JSON.stringify([TASK_SEMANTIC, TASK_FILTER]))
    const result = await decomposer.decompose('q')
    expect(result[1]?.dependsOn).toEqual(['0'])
  })

  it('subtask without dependsOn does NOT have dependsOn key', async () => {
    provider.complete.mockResolvedValue(JSON.stringify([TASK_SEMANTIC]))
    const result = await decomposer.decompose('q')
    expect(result[0]).not.toHaveProperty('dependsOn')
  })

  // ── JSON cleaning (markdown fence stripping) ─────────────────

  it('cleans ```json fence before parsing (local model simulation)', async () => {
    const json = JSON.stringify([TASK_SEMANTIC, TASK_FILTER])
    provider.complete.mockResolvedValue(markdownJson(json, 'json'))
    const result = await decomposer.decompose('complex')
    expect(result).toHaveLength(2)
    expect(result[0]?.intent).toBe('semantic')
    expect(result[1]?.intent).toBe('filter')
  })

  it('cleans generic ``` fence (no language tag)', async () => {
    const json = JSON.stringify([TASK_SEMANTIC])
    provider.complete.mockResolvedValue(markdownJson(json, ''))
    const result = await decomposer.decompose('q')
    expect(result[0]?.intent).toBe('semantic')
  })

  it('cleans fence with UPPERCASE ```JSON tag', async () => {
    provider.complete.mockResolvedValue(
      `\`\`\`JSON\n${JSON.stringify([TASK_SEMANTIC])}\n\`\`\``,
    )
    const result = await decomposer.decompose('q')
    expect(result[0]?.intent).toBe('semantic')
  })

  it('handles extra whitespace inside fences', async () => {
    const json = JSON.stringify([TASK_TEMPORAL])
    provider.complete.mockResolvedValue(`\`\`\`json\n  ${json}  \n\`\`\``)
    const result = await decomposer.decompose('q')
    expect(result).toHaveLength(1)
    expect(result[0]?.intent).toBe('temporal')
  })

  // ── Fallback scenarios ────────────────────────────────────────

  it('falls back to [{intent: semantic, query}] on invalid JSON', async () => {
    provider.complete.mockResolvedValue('this is not json')
    const result = await decomposer.decompose('my query')
    expect(result).toEqual([{ intent: 'semantic', query: 'my query' }])
  })

  it('falls back when LLM returns a JSON object (not array)', async () => {
    provider.complete.mockResolvedValue('{"intent":"semantic","query":"x"}')
    const result = await decomposer.decompose('x')
    expect(result).toEqual([{ intent: 'semantic', query: 'x' }])
  })

  it('falls back when LLM returns null', async () => {
    provider.complete.mockResolvedValue('null')
    const result = await decomposer.decompose('q')
    expect(result).toEqual([{ intent: 'semantic', query: 'q' }])
  })

  it('falls back when all parsed items fail validation', async () => {
    provider.complete.mockResolvedValue('[{"wrong":"shape"}, 42, null]')
    const result = await decomposer.decompose('q')
    expect(result).toEqual([{ intent: 'semantic', query: 'q' }])
  })

  it('falls back when LLM returns an empty array', async () => {
    provider.complete.mockResolvedValue('[]')
    const result = await decomposer.decompose('q')
    expect(result).toEqual([{ intent: 'semantic', query: 'q' }])
  })

  it('falls back on provider.complete throwing', async () => {
    provider.complete.mockRejectedValue(new Error('LLM unavailable'))
    const result = await decomposer.decompose('query')
    expect(result).toEqual([{ intent: 'semantic', query: 'query' }])
  })

  it('NEVER throws — always returns at least one subtask', async () => {
    provider.complete.mockRejectedValue(new TypeError('unexpected'))
    await expect(decomposer.decompose('q')).resolves.toHaveLength(1)
  })

  // ── Mixed valid/invalid items ─────────────────────────────────

  it('keeps only valid SubTask items, discards malformed ones', async () => {
    const mixed = [TASK_SEMANTIC, { wrong: 'shape' }, TASK_FILTER]
    provider.complete.mockResolvedValue(JSON.stringify(mixed))
    const result = await decomposer.decompose('mixed')
    expect(result).toHaveLength(2)
    expect(result[0]?.intent).toBe('semantic')
    expect(result[1]?.intent).toBe('filter')
  })

  it('rejects subtask with dependsOn containing non-strings', async () => {
    const badDeps = [{ intent: 'filter', query: 'loc: NYC', dependsOn: [0, 1] }]
    provider.complete.mockResolvedValue(JSON.stringify(badDeps))
    // All items fail isSubTask → fallback
    const result = await decomposer.decompose('q')
    expect(result).toEqual([{ intent: 'semantic', query: 'q' }])
  })

  // ── Provider integration ──────────────────────────────────────

  it('passes the query as LLMMessage[] to provider.complete', async () => {
    provider.complete.mockResolvedValue(JSON.stringify([TASK_SEMANTIC]))
    await decomposer.decompose('test query')
    expect(provider.complete).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ role: 'user', content: expect.stringContaining('test query') }),
      ]),
    )
  })
})
