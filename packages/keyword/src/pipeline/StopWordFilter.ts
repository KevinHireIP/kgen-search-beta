import type { IPipelineStep } from '@kevinsearch/core'
import type { KeywordContext } from './types.js'

/**
 * Removes tokens whose `term` exactly matches a word in the provided stop-word Set.
 *
 * ARCHITECTURE — Dependency Injection (Multi-language constraint):
 * Stop words are injected via the constructor. This class contains NO hardcoded word
 * lists and has NO knowledge of any specific language. The caller is responsible for
 * passing the correct language-specific Set:
 *
 * ```typescript
 * import { EN_STOP_WORDS } from '../data/stopWords/en.js'
 * import { VI_STOP_WORDS } from '../data/stopWords/vi.js'
 * const filter = new StopWordFilter(locale === 'vi' ? VI_STOP_WORDS : EN_STOP_WORDS)
 * ```
 *
 * Pipeline position: runs AFTER Normalizer (so terms are already lowercased/de-accented).
 * Stop-word lists passed in MUST match the normalized form used by Normalizer.
 *
 * Matching is exact (Set.has). Case-sensitivity is the caller's responsibility.
 *
 * @example
 * ```typescript
 * const filter = new StopWordFilter(new Set(['the', 'a', 'an', 'is', 'are']))
 * // 'the quick brown fox' → ['quick', 'brown', 'fox']
 * ```
 */
export class StopWordFilter implements IPipelineStep<KeywordContext> {
  readonly name = 'StopWordFilter'

  constructor(private readonly stopWords: Set<string>) {}

  execute(ctx: KeywordContext): Promise<KeywordContext> {
    const tokens = ctx.tokens.filter((token) => !this.stopWords.has(token.term))
    return Promise.resolve({ ...ctx, tokens })
  }
}
