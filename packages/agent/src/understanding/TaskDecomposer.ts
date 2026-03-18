/**
 * TaskDecomposer — Break a complex multi-hop query into atomic sub-tasks via an LLM.
 *
 * Complex questions like "show me senior engineers in NYC hired after 2022 with Python skills"
 * involve multiple independent information needs. This class asks an LLM to decompose them
 * into a directed acyclic graph of `SubTask` objects, each with a single intent and query.
 *
 * ## JSON Safety (Architectural Constraint #1)
 *
 * Local models wrap their JSON in markdown fences. `cleanLLMJson()` strips those fences
 * before `JSON.parse`. If parsing or validation fails for any reason the decomposer
 * returns a single `{ intent: 'semantic', query }` — the original query untouched.
 * The search pipeline MUST NOT crash because an LLM returned unexpected text.
 *
 * ## SubTask shape validation
 *
 * `isSubTask()` validates each parsed element individually. Items failing validation
 * are silently discarded. If ALL items fail, the fallback `[{ intent: 'semantic', query }]`
 * is returned so the caller always receives at least one usable sub-task.
 *
 * @module @kevinsearch/agent
 */

import type { ILLMProvider, LLMMessage } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// SubTask (public interface)
// ─────────────────────────────────────────────────────────────

/**
 * A single atomic search task produced by decomposing a complex query.
 *
 * `intent`    — semantic category of this sub-task. Maps to the agent's routing table.
 * `query`     — the isolated sub-query string for this step.
 * `dependsOn` — optional IDs (0-based string indices) of sub-tasks that must run first.
 *               Enables sequential or fan-in execution patterns.
 *
 * @example
 * ```typescript
 * // Decomposed from: "senior engineers in NYC hired after 2022"
 * [
 *   { intent: 'semantic', query: 'senior software engineers' },
 *   { intent: 'filter',   query: 'location: New York City', dependsOn: ['0'] },
 *   { intent: 'temporal', query: 'hire date after 2022',    dependsOn: ['0', '1'] },
 * ]
 * ```
 */
export interface SubTask {
  /** Logical category: 'keyword' | 'semantic' | 'filter' | 'temporal' | 'aggregate' */
  intent: string
  /** The isolated search query for this step. */
  query: string
  /**
   * IDs of sub-tasks this step depends on (0-based string indices into the SubTask array).
   * Omitted when the sub-task has no dependencies.
   */
  dependsOn?: string[]
}

// ─────────────────────────────────────────────────────────────
// System prompt
// ─────────────────────────────────────────────────────────────

/**
 * Zero-shot prompt for local models (Llama 3 8B / Mistral 7B).
 * Enumerates the available intents and provides a concrete JSON example.
 * MUST NOT change without re-validating against Llama 3 8B responses.
 */
const SYSTEM_PROMPT =
  'You are a search task decomposer. Split a complex query into atomic sub-tasks.\n' +
  'Available intents: keyword, semantic, filter, temporal, aggregate.\n' +
  'For each sub-task, produce:\n' +
  '  { "intent": "<intent>", "query": "<sub-query>", "dependsOn": ["<index>"] }\n' +
  'Rules:\n' +
  '- Return ONLY a valid JSON array of sub-task objects — no extra text.\n' +
  '- Use "dependsOn" only when a step truly requires a prior step\'s result.\n' +
  '- Example:\n' +
  '  [{"intent":"semantic","query":"senior engineers"},\n' +
  '   {"intent":"filter","query":"location NYC","dependsOn":["0"]}]'

// ─────────────────────────────────────────────────────────────
// JSON cleaning utility (same logic as LLMRewriter)
// ─────────────────────────────────────────────────────────────

/**
 * Strip markdown code fences from an LLM response before calling `JSON.parse`.
 *
 * Handles ` ```json\n...\n``` ` and ` ```\n...\n``` ` patterns (case-insensitive).
 * Returns the trimmed inner content, or the original `raw.trim()` if no fence found.
 *
 * @param raw - Raw string returned by the LLM provider.
 * @returns Cleaned string ready for `JSON.parse`.
 * @internal
 */
function cleanLLMJson(raw: string): string {
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(raw)
  if (fenceMatch !== null) {
    return (fenceMatch[1] ?? '').trim()
  }
  return raw.trim()
}

// ─────────────────────────────────────────────────────────────
// SubTask type guard
// ─────────────────────────────────────────────────────────────

/**
 * Runtime type guard: returns `true` when `v` matches the `SubTask` contract.
 *
 * Validates:
 *   - `intent`    — present, string
 *   - `query`     — present, string
 *   - `dependsOn` — if present, must be `string[]` (each element a string)
 *
 * Any object not matching these rules is discarded by `decompose()`.
 *
 * @internal
 */
function isSubTask(v: unknown): v is SubTask {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  if (typeof o['intent'] !== 'string') return false
  if (typeof o['query'] !== 'string') return false
  // dependsOn is optional — validate only when present.
  if ('dependsOn' in o) {
    const dep = o['dependsOn']
    if (!Array.isArray(dep) || !dep.every((d): d is string => typeof d === 'string')) {
      return false
    }
  }
  return true
}

/**
 * Reconstruct a clean `SubTask` from a validated source object.
 *
 * Builds the returned value explicitly to satisfy `exactOptionalPropertyTypes`:
 * `dependsOn` is only included in the result when the source object carries it,
 * so we never assign `undefined` to an optional property.
 *
 * @internal
 */
function toSubTask(v: SubTask): SubTask {
  if ('dependsOn' in v) {
    return { intent: v.intent, query: v.query, dependsOn: v.dependsOn }
  }
  return { intent: v.intent, query: v.query }
}

// ─────────────────────────────────────────────────────────────
// TaskDecomposer
// ─────────────────────────────────────────────────────────────

/**
 * Decomposes a complex multi-hop query into an ordered list of `SubTask` objects
 * by consulting an `ILLMProvider`.
 *
 * @example
 * ```typescript
 * const decomposer = new TaskDecomposer(new OllamaProvider())
 * const tasks = await decomposer.decompose(
 *   'senior engineers in NYC hired after 2022 with Python skills'
 * )
 * // tasks[0] = { intent: 'semantic', query: 'senior engineers' }
 * // tasks[1] = { intent: 'filter', query: 'location: NYC', dependsOn: ['0'] }
 * // tasks[2] = { intent: 'temporal', query: 'hired after 2022', dependsOn: ['0', '1'] }
 * // tasks[3] = { intent: 'keyword', query: 'Python skills', dependsOn: ['0'] }
 * ```
 */
export class TaskDecomposer {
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
   * Decompose a query into an ordered array of `SubTask` objects.
   *
   * Builds a 2-tier `LLMMessage[]`:
   *   1. `system` — library format instruction (SubTask JSON output, non-negotiable)
   *   2. `system` — customer domain prompt (optional mega-prompt)
   *   3. `user`   — the end-user complex query
   *
   * Any exception at any step results in the fallback — NEVER throws.
   *
   * @param query - The complex user query to decompose.
   * @returns Array of `SubTask` objects, at least one element guaranteed.
   */
  async decompose(query: string): Promise<SubTask[]> {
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

      if (!Array.isArray(parsed)) {
        console.warn(
          '[TaskDecomposer] LLM did not return a JSON array — falling back',
          { raw },
        )
        return [{ intent: 'semantic', query }]
      }

      const valid = parsed.filter(isSubTask).map(toSubTask)

      if (valid.length === 0) {
        console.warn(
          '[TaskDecomposer] no valid SubTask objects found in LLM response — falling back',
          { raw },
        )
        return [{ intent: 'semantic', query }]
      }

      return valid
    } catch (err) {
      console.warn(
        '[TaskDecomposer] decompose failed — falling back to single semantic task',
        err,
      )
      return [{ intent: 'semantic', query }]
    }
  }
}
