/**
 * LLMRewriter — Expand and correct a search query via an LLM.
 *
 * Returns a set of alternative query strings (synonyms, spelling corrections)
 * to improve recall when passed to a keyword engine. Operates on Stream 3 but
 * adds zero cost when an Ollama-local provider is injected (P1 compliant).
 *
 * ## JSON Safety (Architectural Constraint #1)
 *
 * Locally-hosted models (Llama 3, Mistral, etc.) routinely wrap their JSON output
 * in markdown code fences:
 *
 * ```
 * ```json
 * ["term1", "term2", "term3"]
 * ```
 * ```
 *
 * `cleanLLMJson()` strips those fences before passing the string to `JSON.parse`.
 * If the result still fails to parse — or produces an unexpected shape — the method
 * logs a warning and returns `[query]` (the original query). The search pipeline
 * MUST NOT crash because an LLM returned unexpected text.
 *
 * @module @kevinsearch/agent
 */

import type { ILLMProvider, LLMMessage } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// System prompt
// ─────────────────────────────────────────────────────────────

/**
 * Zero-shot prompt designed for small local models (Llama 3 8B / Mistral 7B).
 * Short and direct — reduces hallucination risk vs. longer few-shot prompts.
 * MUST NOT change without re-validating against Llama 3 8B responses.
 */
const SYSTEM_PROMPT =
  'You are a search query rewriter. Given a user query, return a JSON array of 3 to 5 ' +
  'related search terms — include synonyms and spelling corrections to improve recall. ' +
  'Return ONLY a valid JSON array of strings. ' +
  'Example output: ["javascript developer", "js engineer", "front-end developer"]'

// ─────────────────────────────────────────────────────────────
// JSON cleaning utility
// ─────────────────────────────────────────────────────────────

/**
 * Strip markdown code fences from an LLM response.
 *
 * Handles the two most common local-model output patterns:
 *   ` ```json\n[...]\n``` `  ← Llama / Mistral default
 *   ` ```\n[...]\n``` `       ← generic fence
 *
 * Algorithm:
 *   1. Try to match a ` ` ```(json)? ... ``` ` block via regex.
 *   2. If found, return the inner content (after trimming whitespace).
 *   3. If no fence found, return `raw.trim()`.
 *
 * Any text that still fails `JSON.parse` after cleaning will be caught by the
 * caller's `try/catch` block and result in the safe fallback being returned.
 *
 * @param raw - Raw string returned by the LLM provider.
 * @returns Cleaned string ready for `JSON.parse`.
 * @internal
 */
function cleanLLMJson(raw: string): string {
  // Capture group 1 = content between the fences (greedy `[\s\S]*?` is non-greedy).
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(raw)
  if (fenceMatch !== null) {
    // fenceMatch[1] is `string | undefined` under noUncheckedIndexedAccess —
    // fall back to raw if the capture group is somehow empty.
    return (fenceMatch[1] ?? '').trim()
  }
  return raw.trim()
}

// ─────────────────────────────────────────────────────────────
// LLMRewriter
// ─────────────────────────────────────────────────────────────

/**
 * Wraps an `ILLMProvider` to rewrite a search query into a set of alternative terms.
 *
 * Typical use: pass the returned array to `KeywordEngine.search()` as separate
 * sub-queries and merge results, or join them as a multi-term keyword query.
 *
 * @example
 * ```typescript
 * const rewriter = new LLMRewriter(new OllamaProvider())
 * const variants = await rewriter.rewrite('react developer') // free — local Ollama
 * // → ["react developer", "reactjs engineer", "frontend developer", "ui developer"]
 * ```
 */
export class LLMRewriter {
  private readonly _provider: ILLMProvider
  private _systemPrompt: string | undefined

  constructor(provider: ILLMProvider, options?: { systemPrompt?: string }) {
    this._provider = provider
    this._systemPrompt = options?.systemPrompt
  }

  /** @internal — used by AgentEngine to inject the engine-level systemPrompt. */
  setSystemPrompt(prompt: string): void {
    this._systemPrompt = prompt
  }

  /**
   * Rewrite a query into a list of alternative search terms.
   *
   * Builds a 2-tier `LLMMessage[]`:
   *   1. `system` — library format instruction (JSON array output, non-negotiable)
   *   2. `system` — customer domain prompt (optional mega-prompt)
   *   3. `user`   — the end-user query
   *
   * Both LLM errors and JSON parse failures are caught silently — the original
   * query is returned as a single-element array so the search pipeline degrades
   * gracefully.
   *
   * @param query - The original user query (as typed).
   * @returns Array of search terms including synonyms / corrections.
   *          Falls back to `[query]` on any error — NEVER throws.
   */
  async rewrite(query: string): Promise<string[]> {
    try {
      const messages: LLMMessage[] = [
        { role: 'system', content: SYSTEM_PROMPT },
      ]
      if (this._systemPrompt !== undefined) {
        messages.push({ role: 'system', content: this._systemPrompt })
      }
      messages.push({ role: 'user', content: query })

      const raw = await this._provider.complete(messages)
      const cleaned = cleanLLMJson(raw)
      const parsed: unknown = JSON.parse(cleaned)

      if (
        !Array.isArray(parsed) ||
        !parsed.every((s): s is string => typeof s === 'string')
      ) {
        console.warn(
          '[LLMRewriter] unexpected LLM response shape — falling back to original query',
          { raw },
        )
        return [query]
      }

      return parsed
    } catch (err) {
      console.warn(
        '[LLMRewriter] rewrite failed — falling back to original query',
        err,
      )
      return [query]
    }
  }
}
