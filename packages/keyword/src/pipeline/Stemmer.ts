import type { IPipelineStep } from '@kevinsearch/core'
import type { KeywordContext } from './types.js'

/**
 * Passthrough hook for future stemming algorithms.
 *
 * ### Current behaviour — Passthrough (safe default)
 * This implementation returns `ctx` unchanged. No tokens are modified.
 * This is intentional and correct for the following use cases:
 * - **Vietnamese** — morphologically isolating language; stemming is harmful
 *   (removing affixes would damage meaning, e.g. "đường" must stay "đường")
 * - **Chinese / Japanese / Korean** — character-based languages; stemming is undefined
 * - **Any language in Phase 1** — BM25 + NGram matching does not require stemming
 *
 * ### Design — Extension Hook (điểm neo)
 * This class is architected as a hook point for morphologically rich languages.
 * When English or Spanish stemming is required, the caller has two options:
 *
 * **Option A — Subclass** (recommended, stays Zero-dependency by default):
 * ```typescript
 * import { Stemmer } from '@kevinsearch/keyword'
 *
 * export class SnowballStemmer extends Stemmer {
 *   override execute(ctx: KeywordContext): Promise<KeywordContext> {
 *     const tokens = ctx.tokens.map((t) => ({
 *       ...t,
 *       term: snowball.stem(t.term, ctx.locale ?? 'en'),  // external lib kept in consumer
 *     }))
 *     return Promise.resolve({ ...ctx, tokens })
 *   }
 * }
 * ```
 *
 * **Option B — Replace at construction** (for the KeywordEngine pipeline):
 * ```typescript
 * const engine = new KeywordEngine(schema, adapter, {
 *   stemmer: new SnowballStemmer(),   // injected via KeywordEngineOptions
 * })
 * ```
 *
 * ### Zero-dependency guarantee
 * No stemming library is bundled in `@kevinsearch/keyword`.
 * Snowball / Porter / other algorithms are opt-in consumer-side dependencies.
 * This preserves P1 (ZERO COST BY DEFAULT) and P3 (MODULAR ISOLATION).
 *
 * ### Pipeline position
 * Runs AFTER StopWordFilter, BEFORE InvertedIndex ingestion.
 * Must use the SAME instance at both index time and query time (pipeline symmetry).
 *
 * Ref: Snowball algorithm — Lovins 1968, Porter 1980 (M.F. Porter, "An algorithm for
 * suffix stripping", Program, 14(3):130–137). Passthrough default per P5 correctness rule:
 * implement the spec exactly — no approximations without explicit opt-in.
 */
export class Stemmer implements IPipelineStep<KeywordContext> {
  readonly name = 'Stemmer'

  /**
   * Passthrough — returns `ctx` unchanged.
   * Override in a subclass to apply a real stemming algorithm.
   */
  execute(ctx: KeywordContext): Promise<KeywordContext> {
    return Promise.resolve(ctx)
  }
}
