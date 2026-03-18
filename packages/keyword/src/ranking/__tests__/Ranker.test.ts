import { describe, it, expect } from 'vitest'
import type { ISchemaMap } from '@kevinsearch/core'
import { FieldBooster } from '../FieldBooster.js'
import { RecencyBooster } from '../RecencyBooster.js'
import {
  Ranker,
  FieldBoosterAdapter,
  RecencyBoosterAdapter,
} from '../Ranker.js'
import type { IBooster } from '../Ranker.js'

const MS_PER_DAY = 86_400_000
const NOW = new Date('2026-03-10T00:00:00Z').getTime()

const schema: ISchemaMap = {
  title: { type: 'text', boost: 10 },
  body: { type: 'text', boost: 1 },
}

describe('Ranker', () => {
  // ── empty chain ───────────────────────────────────────────────────────────

  it('returns raw BM25 score with no boosters', () => {
    const ranker = new Ranker()
    const doc = { title: 'Test', createdAt: '2026-03-10' }
    expect(ranker.computeFinalScore(1.5, doc, 'title', schema)).toBe(1.5)
  })

  // ── FieldBooster only ─────────────────────────────────────────────────────

  it('applies FieldBooster alone', () => {
    const ranker = new Ranker([
      new FieldBoosterAdapter(new FieldBooster()),
    ])
    const doc = { title: 'React' }
    // 1.5 × 10 (title boost) = 15.0
    expect(ranker.computeFinalScore(1.5, doc, 'title', schema)).toBe(15)
  })

  it('FieldBooster with body (boost=1) returns unchanged', () => {
    const ranker = new Ranker([
      new FieldBoosterAdapter(new FieldBooster()),
    ])
    expect(ranker.computeFinalScore(2.0, {}, 'body', schema)).toBe(2.0)
  })

  // ── RecencyBooster only ───────────────────────────────────────────────────

  it('applies RecencyBooster alone', () => {
    const recency = new RecencyBooster({ dateField: 'createdAt', lambda: 0.05 })
    const ranker = new Ranker([
      new RecencyBoosterAdapter(recency, NOW),
    ])
    const doc = { createdAt: new Date('2026-03-03T00:00:00Z') } // 7 days ago
    const expected = 1.5 * Math.exp(-0.05 * 7)
    expect(ranker.computeFinalScore(1.5, doc, 'title', schema)).toBeCloseTo(expected, 10)
  })

  // ── full chain: FieldBooster → RecencyBooster ─────────────────────────────

  it('chains FieldBooster then RecencyBooster (multiplicative)', () => {
    const recency = new RecencyBooster({ dateField: 'createdAt', lambda: 0.05 })
    const ranker = new Ranker([
      new FieldBoosterAdapter(new FieldBooster()),
      new RecencyBoosterAdapter(recency, NOW),
    ])
    const doc = { title: 'React', createdAt: new Date('2026-03-03T00:00:00Z') }
    // Step 1: 1.5 × 10 (title boost) = 15.0
    // Step 2: 15.0 × e^(-0.05 × 7)
    const expected = 1.5 * 10 * Math.exp(-0.05 * 7)
    expect(ranker.computeFinalScore(1.5, doc, 'title', schema)).toBeCloseTo(expected, 10)
  })

  it('chains correctly with body field (boost=1)', () => {
    const recency = new RecencyBooster({ dateField: 'createdAt', lambda: 0.05 })
    const ranker = new Ranker([
      new FieldBoosterAdapter(new FieldBooster()),
      new RecencyBoosterAdapter(recency, NOW),
    ])
    const doc = { body: 'text', createdAt: new Date('2026-03-03T00:00:00Z') }
    // Step 1: 2.0 × 1 (body boost) = 2.0
    // Step 2: 2.0 × e^(-0.05 × 7)
    const expected = 2.0 * 1 * Math.exp(-0.05 * 7)
    expect(ranker.computeFinalScore(2.0, doc, 'body', schema)).toBeCloseTo(expected, 10)
  })

  // ── score floor ───────────────────────────────────────────────────────────

  it('guarantees score >= 0 (floor at zero)', () => {
    // Custom booster that returns negative
    const negativeBooster: IBooster = {
      boost: () => -5,
    }
    const ranker = new Ranker([negativeBooster])
    expect(ranker.computeFinalScore(1.0, {}, 'title')).toBe(0)
  })

  // ── custom booster ────────────────────────────────────────────────────────

  it('accepts custom IBooster implementation', () => {
    const doubler: IBooster = {
      boost: (score) => score * 2,
    }
    const tripler: IBooster = {
      boost: (score) => score * 3,
    }
    const ranker = new Ranker([doubler, tripler])
    // 1.0 → 2.0 → 6.0
    expect(ranker.computeFinalScore(1.0, {}, 'any')).toBe(6.0)
  })

  it('applies 3 boosters in sequence', () => {
    const add10: IBooster = { boost: (s) => s + 10 }
    const multiply2: IBooster = { boost: (s) => s * 2 }
    const subtract5: IBooster = { boost: (s) => s - 5 }
    const ranker = new Ranker([add10, multiply2, subtract5])
    // 1.0 → 11.0 → 22.0 → 17.0
    expect(ranker.computeFinalScore(1.0, {}, 'any')).toBe(17.0)
  })

  // ── zero BM25 input ──────────────────────────────────────────────────────

  it('returns 0 when BM25 is 0 (field boost does not help)', () => {
    const ranker = new Ranker([
      new FieldBoosterAdapter(new FieldBooster()),
    ])
    expect(ranker.computeFinalScore(0, {}, 'title', schema)).toBe(0)
  })

  // ── HR use-case: gentle decay preset ─────────────────────────────────────
  // Spec (FIX C4): CV 6 months (180 days) old MUST retain ≥ 80% of base score.
  // Formula:  0.80 = e^(−λ × 180)  →  λ = ln(1.25) / 180 ≈ 0.001240

  it('HR preset (lambda=ln(1.25)/180): CV 180 days old retains ≥ 80% score', () => {
    const HR_LAMBDA = Math.log(1.25) / 180  // ≈ 0.001240
    const recency = new RecencyBooster({ dateField: 'joinedDate', lambda: HR_LAMBDA })
    const sixMonthsAgo = new Date(NOW - 180 * MS_PER_DAY).toISOString()
    const boosted = recency.boost(100, { joinedDate: sixMonthsAgo }, NOW)
    // Must retain 80 – 100 % of the original 100-point score
    expect(boosted).toBeGreaterThanOrEqual(80)
    expect(boosted).toBeLessThanOrEqual(100)
  })

  it('HR preset: 30-day-old CV retains ≥ 95% score', () => {
    const HR_LAMBDA = Math.log(1.25) / 180
    const recency = new RecencyBooster({ dateField: 'joinedDate', lambda: HR_LAMBDA })
    const thirtyDaysAgo = new Date(NOW - 30 * MS_PER_DAY).toISOString()
    const boosted = recency.boost(100, { joinedDate: thirtyDaysAgo }, NOW)
    expect(boosted).toBeGreaterThanOrEqual(95)
  })
})
