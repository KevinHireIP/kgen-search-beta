import type { ISchemaMap } from '@kevinsearch/core'

/**
 * Multiplies a base BM25 score by the field's configured boost weight.
 *
 * ### How it works
 * If `schema[field].boost` exists (e.g. `title: { boost: 10 }`),
 * the returned score is `baseScore × boost`. Otherwise the score passes through unchanged.
 *
 * ### Why a separate class?
 * FieldBooster is a scoring step in the Ranker pipeline — it is NOT baked into BM25Scorer.
 * This keeps BM25Scorer pure (algorithm-only) and allows FieldBooster to be independently
 * tested, swapped, or omitted when no schema boosts are defined.
 *
 * ### Usage by Ranker (Task 5C)
 * ```typescript
 * const booster = new FieldBooster()
 * const boosted = booster.boost(1.5, 'title', schema)
 * // If schema.title.boost === 10 → 15.0
 * // If schema.title.boost undefined → 1.5
 * ```
 *
 * @see Ranker — composes FieldBooster with other boosters into a scoring chain.
 */
export class FieldBooster {
  /**
   * Applies field-level boost to a base score.
   *
   * @param baseScore  Raw BM25 score for this (term, doc) pair.
   * @param field      Name of the field that matched (e.g. 'title', 'body').
   * @param schema     Optional schema map. When absent or field has no boost, returns `baseScore` unchanged.
   * @returns          Boosted score (`baseScore × boost`) or `baseScore` if no boost configured.
   */
  boost(baseScore: number, field: string, schema?: ISchemaMap): number {
    if (schema === undefined) return baseScore
    const fieldSchema = schema[field]
    if (fieldSchema === undefined || fieldSchema.boost === undefined) return baseScore
    return baseScore * fieldSchema.boost
  }
}
