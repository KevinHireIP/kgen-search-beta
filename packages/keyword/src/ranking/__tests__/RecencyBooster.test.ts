import { describe, it, expect } from 'vitest'
import { RecencyBooster } from '../RecencyBooster.js'

const MS_PER_DAY = 86_400_000

// Fixed "now" for deterministic tests: 2026-03-10T00:00:00Z
const NOW = new Date('2026-03-10T00:00:00Z').getTime()

const booster = new RecencyBooster({ dateField: 'createdAt', lambda: 0.05 })

describe('RecencyBooster', () => {
  // ── core exponential decay ────────────────────────────────────────────────

  it('returns full score for a document created now (0 days old)', () => {
    const doc = { createdAt: new Date('2026-03-10T00:00:00Z') }
    expect(booster.boost(1.0, doc, NOW)).toBeCloseTo(1.0, 10)
  })

  it('decays score for a 7-day-old document', () => {
    const doc = { createdAt: new Date('2026-03-03T00:00:00Z') }
    const expected = 1.5 * Math.exp(-0.05 * 7)
    expect(booster.boost(1.5, doc, NOW)).toBeCloseTo(expected, 10)
  })

  it('decays score for a 30-day-old document', () => {
    const doc = { createdAt: new Date('2026-02-08T00:00:00Z') }
    const expected = 2.0 * Math.exp(-0.05 * 30)
    expect(booster.boost(2.0, doc, NOW)).toBeCloseTo(expected, 10)
  })

  it('decays score for a 90-day-old document', () => {
    const doc = { createdAt: new Date('2025-12-10T00:00:00Z') }
    const expected = 1.0 * Math.exp(-0.05 * 90)
    expect(booster.boost(1.0, doc, NOW)).toBeCloseTo(expected, 5)
  })

  // ── edge cases ────────────────────────────────────────────────────────────

  it('returns baseScore when date field is missing', () => {
    expect(booster.boost(1.5, {}, NOW)).toBe(1.5)
  })

  it('returns baseScore when date field is null', () => {
    expect(booster.boost(1.5, { createdAt: null }, NOW)).toBe(1.5)
  })

  it('returns baseScore when date field is undefined', () => {
    expect(booster.boost(1.5, { createdAt: undefined }, NOW)).toBe(1.5)
  })

  it('clamps future dates to 0 days old (no boost above 1.0)', () => {
    const futureDoc = { createdAt: new Date('2026-03-20T00:00:00Z') }
    // Future → daysOld clamped to 0 → multiplier = e^0 = 1.0
    expect(booster.boost(1.5, futureDoc, NOW)).toBeCloseTo(1.5, 10)
  })

  it('returns baseScore for unparseable string date', () => {
    expect(booster.boost(1.5, { createdAt: 'not-a-date' }, NOW)).toBe(1.5)
  })

  it('returns baseScore for NaN value', () => {
    expect(booster.boost(1.5, { createdAt: NaN }, NOW)).toBe(1.5)
  })

  it('returns baseScore for non-date type (boolean)', () => {
    expect(booster.boost(1.5, { createdAt: true }, NOW)).toBe(1.5)
  })

  // ── different date formats ────────────────────────────────────────────────

  it('accepts epoch milliseconds (number)', () => {
    const epochMs = NOW - 14 * MS_PER_DAY // 14 days ago
    const doc = { createdAt: epochMs }
    const expected = 1.0 * Math.exp(-0.05 * 14)
    expect(booster.boost(1.0, doc, NOW)).toBeCloseTo(expected, 10)
  })

  it('accepts ISO 8601 string', () => {
    const doc = { createdAt: '2026-03-03T00:00:00Z' } // 7 days ago
    const expected = 1.0 * Math.exp(-0.05 * 7)
    expect(booster.boost(1.0, doc, NOW)).toBeCloseTo(expected, 10)
  })

  it('accepts Date object', () => {
    const doc = { createdAt: new Date('2026-03-03T00:00:00Z') }
    const expected = 1.0 * Math.exp(-0.05 * 7)
    expect(booster.boost(1.0, doc, NOW)).toBeCloseTo(expected, 10)
  })

  // ── custom lambda ─────────────────────────────────────────────────────────

  it('applies custom lambda for faster decay', () => {
    const fastBooster = new RecencyBooster({ dateField: 'createdAt', lambda: 0.1 })
    const doc = { createdAt: new Date('2026-03-03T00:00:00Z') }
    const expected = 1.0 * Math.exp(-0.1 * 7)
    expect(fastBooster.boost(1.0, doc, NOW)).toBeCloseTo(expected, 10)
  })

  it('applies lambda=0 for no decay', () => {
    const noDecay = new RecencyBooster({ dateField: 'createdAt', lambda: 0 })
    const doc = { createdAt: new Date('2020-01-01T00:00:00Z') } // very old
    expect(noDecay.boost(1.5, doc, NOW)).toBeCloseTo(1.5, 10)
  })

  // ── baseScore edge cases ──────────────────────────────────────────────────

  it('returns 0 when baseScore is 0', () => {
    const doc = { createdAt: new Date('2026-03-03T00:00:00Z') }
    expect(booster.boost(0, doc, NOW)).toBe(0)
  })
})
