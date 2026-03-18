/**
 * Exponential time-decay boosting for recency-sensitive scoring.
 *
 * ### Algorithm
 * ```
 * boostedScore = baseScore × e^(−λ × daysOld)
 * ```
 *
 * Where:
 * - `λ` (lambda) controls the decay rate. Higher λ = faster decay.
 * - `daysOld` = `(now − docDate) / MS_PER_DAY`
 *
 * ### Default λ = 0.05
 * | Days old | Multiplier |
 * |----------|------------|
 * | 0 | 1.000 |
 * | 7 | 0.705 |
 * | 14 | 0.497 |
 * | 30 | 0.223 |
 * | 90 | 0.011 |
 *
 * ### Edge cases
 * - Missing date field → returns `baseScore` unchanged (no penalty).
 * - Future dates (daysOld < 0) → clamped to 0 (no boost above 1.0).
 * - Non-date values (unparseable) → returns `baseScore` unchanged.
 *
 * ### Design
 * RecencyBooster reads a configurable `dateField` from the document (e.g. `'createdAt'`).
 * The field value can be a `Date` object, a number (epoch ms), or an ISO 8601 string.
 *
 * Ref: Exponential decay is a standard time-relevance model used by Elasticsearch
 * (function_score → exp decay) and Solr (recip boost function).
 *
 * @example
 * ```typescript
 * const booster = new RecencyBooster({ dateField: 'createdAt', lambda: 0.05 })
 * const score = booster.boost(1.5, { createdAt: '2026-03-01T00:00:00Z' })
 * // 9 days old (from Mar 10) → 1.5 × e^(-0.05 × 9) ≈ 0.957
 * ```
 */
export class RecencyBooster {
  private static readonly MS_PER_DAY = 86_400_000

  private readonly lambda: number
  private readonly dateField: string

  /**
   * @param options.dateField  Document field containing the date value.
   * @param options.lambda     Decay rate. Default: `0.05`.
   */
  constructor(options: { dateField: string; lambda?: number }) {
    this.dateField = options.dateField
    this.lambda = options.lambda ?? 0.05
  }

  /**
   * Applies exponential time-decay to a base score.
   *
   * @param baseScore  Input score (typically BM25 × field boost).
   * @param doc        Document record — must contain the configured `dateField`.
   * @param nowMs      Current time in epoch milliseconds. Default: `Date.now()`.
   *                   Injected for deterministic testing.
   * @returns          `baseScore × e^(−λ × daysOld)`, or `baseScore` if date is missing/invalid.
   */
  boost(baseScore: number, doc: Record<string, unknown>, nowMs: number = Date.now()): number {
    const raw = doc[this.dateField]
    if (raw === undefined || raw === null) return baseScore

    const dateMs = this.toEpochMs(raw)
    if (dateMs === undefined) return baseScore

    const daysOld = Math.max(0, (nowMs - dateMs) / RecencyBooster.MS_PER_DAY)
    return baseScore * Math.exp(-this.lambda * daysOld)
  }

  /**
   * Attempts to parse a value into epoch milliseconds.
   * Accepts: `Date`, `number` (epoch ms), ISO 8601 `string`.
   * Returns `undefined` for unparseable values (NaN, invalid date, wrong type).
   */
  private toEpochMs(value: unknown): number | undefined {
    if (value instanceof Date) {
      const ms = value.getTime()
      return Number.isNaN(ms) ? undefined : ms
    }
    if (typeof value === 'number') {
      return Number.isNaN(value) ? undefined : value
    }
    if (typeof value === 'string') {
      const ms = new Date(value).getTime()
      return Number.isNaN(ms) ? undefined : ms
    }
    return undefined
  }
}
