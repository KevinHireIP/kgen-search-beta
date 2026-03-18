/**
 * FallbackChain — Chain-of-Responsibility pattern for ILLMProvider.
 *
 * Wraps an ordered list of `ILLMProvider` instances.
 * For every call (complete / stream / functionCall), tries each provider in
 * sequence. If the active provider throws, logs a warning and moves to the
 * next. If all providers fail, a `SearchError('PROVIDER_CALL_FAILED')` is thrown.
 *
 * CTX-08 safeguard: guarantees that a single provider failure never propagates
 * to the caller — the chain always falls back to a cheaper or local provider.
 *
 * @module @kevinsearch/agent
 */

import { SearchError } from '@kevinsearch/core'
import type { ILLMProvider, LLMMessage, LLMOptions, FunctionCallResult, Tool } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// FallbackChain
// ─────────────────────────────────────────────────────────────

export class FallbackChain implements ILLMProvider {
  private readonly providers: ILLMProvider[]

  /**
   * @param providers - Ordered list of providers to try (index 0 = highest priority).
   * @throws `SearchError('PROVIDER_NOT_CONFIGURED')` if the list is empty.
   */
  constructor(providers: ILLMProvider[]) {
    if (providers.length === 0) {
      throw new SearchError(
        'FallbackChain requires at least one provider',
        'PROVIDER_NOT_CONFIGURED',
      )
    }
    this.providers = providers
  }

  // ─────────────────────────────────────────────────────────
  // ILLMProvider — Identity (delegates to first provider)
  // ─────────────────────────────────────────────────────────

  get modelName(): string {
    const first = this.providers[0]
    return first !== undefined ? first.modelName : 'fallback-chain'
  }

  get provider(): 'claude' | 'gemini' | 'openai' | 'ollama' | 'custom' {
    const first = this.providers[0]
    return first !== undefined ? first.provider : 'custom'
  }

  // ─────────────────────────────────────────────────────────
  // Private helper — shared retry logic for Promise-based methods
  // ─────────────────────────────────────────────────────────

  private async tryAll<R>(
    method: string,
    fn: (provider: ILLMProvider) => Promise<R>,
  ): Promise<R> {
    for (const p of this.providers) {
      try {
        return await fn(p)
      } catch (err) {
        console.warn(
          `[FallbackChain] "${method}" failed on ${p.provider}/${p.modelName}:`,
          err,
        )
      }
    }
    throw new SearchError(
      `All ${this.providers.length} provider(s) failed for "${method}"`,
      'PROVIDER_CALL_FAILED',
      { method, providerCount: this.providers.length },
    )
  }

  // ─────────────────────────────────────────────────────────
  // ILLMProvider — Core Methods
  // ─────────────────────────────────────────────────────────

  complete(messages: LLMMessage[], options?: LLMOptions): Promise<string> {
    return this.tryAll('complete', (p) => p.complete(messages, options))
  }

  functionCall(
    messages: LLMMessage[],
    tools: Tool[],
    options?: LLMOptions,
  ): Promise<FunctionCallResult> {
    return this.tryAll('functionCall', (p) => p.functionCall(messages, tools, options))
  }

  /**
   * Tries each provider's stream in sequence.
   * If a provider's stream throws during iteration, moves to the next provider.
   */
  async *stream(messages: LLMMessage[], options?: LLMOptions): AsyncIterable<string> {
    for (const p of this.providers) {
      try {
        for await (const chunk of p.stream(messages, options)) {
          yield chunk
        }
        return // success — stop after first working provider
      } catch (err) {
        console.warn(
          `[FallbackChain] "stream" failed on ${p.provider}/${p.modelName}:`,
          err,
        )
      }
    }
    throw new SearchError(
      `All ${this.providers.length} provider(s) failed for "stream"`,
      'PROVIDER_CALL_FAILED',
      { method: 'stream', providerCount: this.providers.length },
    )
  }
}
