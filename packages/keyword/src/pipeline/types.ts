/**
 * Pipeline context and token types for @kevinsearch/keyword.
 * These flow through every IPipelineStep<KeywordContext> in the processing chain.
 */

/**
 * A single extracted token with its start character offset in the original string.
 * `position` is the character index in `ctx.raw` — required for Phrase Search (Task 4)
 * and the Highlighter (Task 6A).
 */
export interface TokenResult {
  /** Term text — raw after tokenization, normalized after Normalizer runs. */
  term: string
  /** Start character offset of this token in the original `ctx.raw` string. */
  position: number
}

/**
 * Pipeline context flowing through every keyword processing step.
 * Passed by reference through IPipelineStep<KeywordContext>.execute() calls.
 *
 * @example
 * ```typescript
 * const ctx: KeywordContext = { raw: 'hello world', tokens: [] }
 * ```
 */
export interface KeywordContext {
  /** The original raw input string — never mutated by pipeline steps. */
  raw: string
  /**
   * Token list — set by Tokenizer, then mutated by Normalizer → StopWordFilter → Stemmer.
   * Each step returns a new context object (immutable update pattern).
   */
  tokens: TokenResult[]
  /**
   * BCP-47 locale tag passed via the caller (Dependency Injection).
   * Examples: 'en', 'vi', 'ja', 'zh', 'ko', 'fr'.
   * Pipeline steps MUST NOT hardcode language rules — read this field instead.
   */
  locale?: string
}
