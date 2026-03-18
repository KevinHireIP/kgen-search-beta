import type { ISchemaMap } from '@kevinsearch/core'
import { FieldBooster } from './FieldBooster.js'
import { RecencyBooster } from './RecencyBooster.js'

/**
 * Interface for any booster that participates in the Ranker scoring chain.
 *
 * Two built-in implementations:
 * - `FieldBooster` — multiplies by schema field weight
 * - `RecencyBooster` — applies exponential time-decay
 *
 * Custom boosters can implement this interface and be injected into Ranker.
 */
export interface IBooster {
  /**
   * Compute a multiplicative factor to apply to the running score.
   *
   * @param baseScore   Current running score.
   * @param doc         The document being scored.
   * @param matchField  The field that matched the query term.
   * @param schema      Optional schema map for field metadata.
   * @returns           The adjusted score (typically `baseScore × factor`).
   */
  boost(
    baseScore: number,
    doc: Record<string, unknown>,
    matchField: string,
    schema?: ISchemaMap,
  ): number
}

/**
 * Adapter: wraps `FieldBooster` into the `IBooster` interface.
 * FieldBooster.boost only needs (baseScore, field, schema).
 * This adapter ignores `doc` and delegates to the wrapped instance.
 */
export class FieldBoosterAdapter implements IBooster {
  constructor(private readonly inner: FieldBooster) {}

  boost(
    baseScore: number,
    _doc: Record<string, unknown>,
    matchField: string,
    schema?: ISchemaMap,
  ): number {
    return this.inner.boost(baseScore, matchField, schema)
  }
}

/**
 * Adapter: wraps `RecencyBooster` into the `IBooster` interface.
 * RecencyBooster.boost only needs (baseScore, doc, nowMs).
 * This adapter ignores `matchField` and `schema`, delegates to the wrapped instance.
 */
export class RecencyBoosterAdapter implements IBooster {
  constructor(
    private readonly inner: RecencyBooster,
    private readonly nowMs?: number,
  ) {}

  boost(
    baseScore: number,
    doc: Record<string, unknown>,
    _matchField: string,
    _schema?: ISchemaMap,
  ): number {
    return this.inner.boost(baseScore, doc, this.nowMs)
  }
}

/**
 * Final scoring checkpoint — composes a chain of boosters to produce the ultimate score.
 *
 * ### How it works
 * Starting from a raw BM25 score, the Ranker pipes the score through each booster
 * in sequence. Each booster returns a (potentially modified) score that becomes
 * the input to the next booster. This is **multiplicative chaining**.
 *
 * ```
 * finalScore = booster[n]( ... booster[1]( booster[0]( bm25Score ) ) )
 * ```
 *
 * ### Default chain (when used by KeywordEngine)
 * ```
 * BM25 → FieldBooster (schema weight) → RecencyBooster (time decay) → final
 * ```
 *
 * ### Empty chain
 * If no boosters are provided, `computeFinalScore` returns the raw BM25 score unchanged.
 *
 * @example
 * ```typescript
 * const ranker = new Ranker([
 *   new FieldBoosterAdapter(new FieldBooster()),
 *   new RecencyBoosterAdapter(new RecencyBooster({ dateField: 'createdAt' })),
 * ])
 * const final = ranker.computeFinalScore(1.5, doc, 'title', schema)
 * // BM25=1.5 → FieldBooster(title boost=10) → 15.0 → RecencyBooster(7 days) → 10.575
 * ```
 */
export class Ranker {
  constructor(private readonly boosters: IBooster[] = []) {}

  /**
   * Runs the BM25 score through all registered boosters and returns the final score.
   *
   * @param bm25Score   Raw BM25 relevance score from BM25Scorer.
   * @param doc         The document being scored — passed to boosters that need doc fields.
   * @param matchField  The field that matched — passed to FieldBooster.
   * @param schema      Optional schema map — passed to FieldBooster for boost lookup.
   * @returns           Final score after all boosters have been applied. Always ≥ 0.
   */
  computeFinalScore(
    bm25Score: number,
    doc: Record<string, unknown>,
    matchField: string,
    schema?: ISchemaMap,
  ): number {
    let score = bm25Score
    for (const booster of this.boosters) {
      score = booster.boost(score, doc, matchField, schema)
    }
    return Math.max(0, score)
  }
}
