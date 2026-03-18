/**
 * OllamaProvider — ILLMProvider implementation for a local Ollama server.
 *
 * API reference: https://github.com/ollama/ollama/blob/main/docs/api.md
 * Default endpoint : http://localhost:11434
 * Default model    : llama3
 *
 * P1 compliance: runs entirely locally — zero external API cost.
 * Prerequisites: `ollama serve` running + model pulled (`ollama pull llama3`).
 *
 * functionCall implementation note: Ollama does not yet have a stable native
 * tool-calling API. Instead, we embed the tool schema as a JSON system prompt
 * and parse the model's raw text output as a JSON tool invocation.
 *
 * @module @kevinsearch/agent
 */

import { SearchError } from '@kevinsearch/core'
import type { ILLMProvider, LLMMessage, LLMOptions, FunctionCallResult, Tool } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// Public config
// ─────────────────────────────────────────────────────────────

export interface OllamaProviderOptions {
  /** Ollama server base URL. Default: `'http://localhost:11434'` */
  baseUrl?: string
  /** Model name as recognised by Ollama. Default: `'llama3'` */
  modelName?: string
}

// ─────────────────────────────────────────────────────────────
// Internal types + guards
// ─────────────────────────────────────────────────────────────

/** Shape returned by /api/chat for non-streaming calls. */
interface OllamaChatResponse {
  message: { role: string; content: string }
  done: boolean
}

/** Shape returned by /api/chat for each streaming chunk. */
interface OllamaChatChunk {
  message: { role: string; content: string }
  done: boolean
}

function isOllamaChatResponse(v: unknown): v is OllamaChatResponse {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  if (typeof o['done'] !== 'boolean') return false
  if (typeof o['message'] !== 'object' || o['message'] === null) return false
  const msg = o['message'] as Record<string, unknown>
  return typeof msg['content'] === 'string'
}

function isOllamaChatChunk(v: unknown): v is OllamaChatChunk {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  if (typeof o['done'] !== 'boolean') return false
  if (typeof o['message'] !== 'object' || o['message'] === null) return false
  const msg = o['message'] as Record<string, unknown>
  return typeof msg['content'] === 'string'
}

// ─────────────────────────────────────────────────────────────
// OllamaProvider
// ─────────────────────────────────────────────────────────────

export class OllamaProvider implements ILLMProvider {
  readonly modelName: string
  /** Always `'ollama'` — identifies this as a local Ollama-backed provider. */
  readonly provider = 'ollama' as const

  private readonly baseUrl: string

  constructor(options?: OllamaProviderOptions) {
    this.baseUrl = options?.baseUrl ?? 'http://localhost:11434'
    this.modelName = options?.modelName ?? 'llama3'
  }

  // ─────────────────────────────────────────────────────────
  // Private helpers
  // ─────────────────────────────────────────────────────────

  private get chatUrl(): string {
    return `${this.baseUrl}/api/chat`
  }

  /**
   * Execute a raw HTTP POST to /api/chat.
   * Throws `SearchError('PROVIDER_CALL_FAILED')` on network errors or non-2xx status.
   */
  private async doFetch(body: Record<string, unknown>): Promise<Response> {
    let response: Response
    try {
      response = await fetch(this.chatUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    } catch (err) {
      throw new SearchError(
        `Ollama network error: ${String(err)}`,
        'PROVIDER_CALL_FAILED',
        { baseUrl: this.baseUrl, model: this.modelName },
      )
    }
    if (!response.ok) {
      throw new SearchError(
        `Ollama returned HTTP ${response.status}`,
        'PROVIDER_CALL_FAILED',
        { status: response.status, model: this.modelName },
      )
    }
    return response
  }

  // ─────────────────────────────────────────────────────────
  // ILLMProvider — core methods
  // ─────────────────────────────────────────────────────────

  /**
   * One-shot text generation via /api/chat.
   * Accepts a `LLMMessage[]` array (native chat format) and returns the assistant response.
   */
  async complete(messages: LLMMessage[], options?: LLMOptions): Promise<string> {
    const body: Record<string, unknown> = {
      model: this.modelName,
      messages,
      stream: false,
    }
    if (options?.temperature !== undefined) body['options'] = { ...((body['options'] as Record<string, unknown>) ?? {}), temperature: options.temperature }
    if (options?.maxTokens !== undefined) body['options'] = { ...((body['options'] as Record<string, unknown>) ?? {}), num_predict: options.maxTokens }

    const response = await this.doFetch(body)
    const json: unknown = await response.json()

    if (!isOllamaChatResponse(json)) {
      throw new SearchError(
        'Unexpected Ollama response shape',
        'PROVIDER_CALL_FAILED',
        { actual: json },
      )
    }
    return json.message.content
  }

  /**
   * Streaming text generation via /api/chat.
   * Yields each content fragment from the NDJSON response body.
   */
  async *stream(messages: LLMMessage[], options?: LLMOptions): AsyncGenerator<string> {
    const body: Record<string, unknown> = {
      model: this.modelName,
      messages,
      stream: true,
    }
    if (options?.temperature !== undefined) body['options'] = { ...((body['options'] as Record<string, unknown>) ?? {}), temperature: options.temperature }
    if (options?.maxTokens !== undefined) body['options'] = { ...((body['options'] as Record<string, unknown>) ?? {}), num_predict: options.maxTokens }

    const response = await this.doFetch(body)
    const responseBody = response.body

    if (!responseBody) {
      throw new SearchError(
        'Ollama stream body is null',
        'PROVIDER_CALL_FAILED',
        { model: this.modelName },
      )
    }

    const reader = responseBody.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })

        // Process all complete newline-terminated lines in the buffer
        let newlinePos: number
        while ((newlinePos = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, newlinePos).trim()
          buffer = buffer.slice(newlinePos + 1)

          if (!line) continue

          let parsed: unknown
          try {
            parsed = JSON.parse(line)
          } catch {
            continue // skip partial / malformed line
          }

          if (isOllamaChatChunk(parsed)) {
            if (parsed.message.content) yield parsed.message.content
            if (parsed.done) return
          }
        }
      }
    } finally {
      reader.releaseLock()
    }
  }

  /**
   * Structured function calling via prompt-engineering.
   *
   * Because Ollama lacks a stable native tool-call API, this method:
   * 1. Injects all tool definitions as a JSON schema in the system prompt.
   * 2. Calls `complete()` and expects the model to respond with a JSON object.
   * 3. Extracts the first `{...}` block from the response and parses it.
   *
   * @throws `SearchError('PROVIDER_CALL_FAILED')` if the model returns non-JSON
   *         or a JSON object missing the `tool` / `arguments` fields.
   */
  async functionCall(
    messages: LLMMessage[],
    tools: Tool[],
    options?: LLMOptions,
  ): Promise<FunctionCallResult> {
    const toolsJson = JSON.stringify(tools, null, 2)
    const toolSystemMessage: LLMMessage = {
      role: 'system',
      content: [
        'You are a structured tool dispatcher. Select the best tool for the task.',
        'Available tools (JSON Schema):',
        toolsJson,
        '',
        'Respond ONLY with valid JSON (no markdown fences, no explanation):',
        '{"tool": "<tool_name>", "arguments": {<key_value_pairs>}}',
      ].join('\n'),
    }

    // Prepend tool system message before caller's messages
    const fullMessages: LLMMessage[] = [toolSystemMessage, ...messages]

    const rawResponse = await this.complete(fullMessages, options)

    // Extract the first JSON object — model may prefix with natural-language preamble
    const match = rawResponse.match(/\{[\s\S]*\}/)
    if (!match || match[0] === undefined) {
      throw new SearchError(
        'Ollama did not produce a JSON tool call',
        'PROVIDER_CALL_FAILED',
        { response: rawResponse },
      )
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(match[0])
    } catch {
      throw new SearchError(
        'Ollama tool call JSON parse failed',
        'PROVIDER_CALL_FAILED',
        { raw: match[0] },
      )
    }

    if (typeof parsed !== 'object' || parsed === null) {
      throw new SearchError(
        'Ollama tool call must be a JSON object',
        'PROVIDER_CALL_FAILED',
        { parsed },
      )
    }

    const obj = parsed as Record<string, unknown>
    if (
      typeof obj['tool'] !== 'string' ||
      typeof obj['arguments'] !== 'object' ||
      obj['arguments'] === null
    ) {
      throw new SearchError(
        'Ollama tool call missing required fields: tool (string) and arguments (object)',
        'PROVIDER_CALL_FAILED',
        { parsed },
      )
    }

    return {
      tool: obj['tool'],
      arguments: obj['arguments'] as Record<string, unknown>,
    }
  }
}
