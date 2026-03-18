import { describe, it, expect } from 'vitest'
import type { IResult } from '@kevinsearch/core'
import { HybridScorer } from '../HybridScorer.js'

// ─────────────────────────────────────────────────────────────
// Shared document type
// ─────────────────────────────────────────────────────────────

type Doc = { id: string; title: string }

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

/**
 * Build an IResult<Doc> from an ordered list of docs.
 * Hits are in given order; original scores are irrelevant to RRF (only rank matters).
 */
function makeResult(docs: Doc[], stream: 1 | 2 | 3 = 1): IResult<Doc> {
  return {
    hits: docs.map((doc) => ({ doc, score: 1 })),
    total: docs.length,
    pagination: { type: 'offset', page: 0, size: docs.length },
    metadata: { stream, took: 10 },
  }
}

const A: Doc = { id: 'a', title: 'Alpha' }
const B: Doc = { id: 'b', title: 'Beta' }
const C: Doc = { id: 'c', title: 'Gamma' }
const D: Doc = { id: 'd', title: 'Delta' }

// ─────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────

describe('HybridScorer', () => {
  const scorer = new HybridScorer<Doc>((doc) => doc.id)

  // ── Construction ─────────────────────────────────────────────

  it('constructs without error', () => {
    expect(() => new HybridScorer<Doc>((d) => d.id)).not.toThrow()
  })

  // ── Empty inputs ──────────────────────────────────────────────

  it('returns empty hits when both input arrays are empty', () => {
    const result = scorer.mergeAndRank([], [])
    expect(result.hits).toEqual([])
    expect(result.total).toBe(0)
  })

  it('returns empty hits when both IResult arrays contain no hits', () => {
    const empty = makeResult([])
    const result = scorer.mergeAndRank([empty], [empty])
    expect(result.hits).toEqual([])
    expect(result.total).toBe(0)
  })

  // ── Single-list contributions ─────────────────────────────────

  it('doc in keyword-only list gets RRF score 1/(k+rank)', () => {
    // k=60, A at rank 1 → score = 1/(60+1) = 1/61
    const result = scorer.mergeAndRank([makeResult([A])], [])
    expect(result.hits[0]?.doc.id).toBe('a')
    expect(result.hits[0]?.score).toBeCloseTo(1 / 61)
  })

  it('doc in vector-only list gets RRF score 1/(k+rank)', () => {
    const result = scorer.mergeAndRank([], [makeResult([A])])
    expect(result.hits[0]?.doc.id).toBe('a')
    expect(result.hits[0]?.score).toBeCloseTo(1 / 61)
  })

  // ── Multi-list score accumulation ────────────────────────────

  it('doc in both lists gets higher score than doc in one list only', () => {
    // A appears in keyword (rank 1) and vector (rank 1) → 1/61 + 1/61 = 2/61
    // B appears only in keyword (rank 2) → 1/62
    const kwResult = makeResult([A, B])
    const vecResult = makeResult([A])

    const merged = scorer.mergeAndRank([kwResult], [vecResult])
    const scoreA = merged.hits.find((h) => h.doc.id === 'a')?.score ?? 0
    const scoreB = merged.hits.find((h) => h.doc.id === 'b')?.score ?? 0

    expect(scoreA).toBeCloseTo(2 / 61) // both lists
    expect(scoreB).toBeCloseTo(1 / 62) // keyword only
    expect(scoreA).toBeGreaterThan(scoreB)
  })

  it('RRF formula: 1/(k + rank_keyword) + 1/(k + rank_vector)', () => {
    // A: keyword rank 1, vector rank 3 → 1/61 + 1/63
    // B: keyword rank 2, vector rank 1 → 1/62 + 1/61
    const kwResult = makeResult([A, B])
    const vecResult = makeResult([C, B, A]) // A at rank 3, B at rank 2 in vector

    const merged = scorer.mergeAndRank([kwResult], [vecResult])
    const hitA = merged.hits.find((h) => h.doc.id === 'a')
    const hitB = merged.hits.find((h) => h.doc.id === 'b')

    expect(hitA?.score).toBeCloseTo(1 / 61 + 1 / 63)
    expect(hitB?.score).toBeCloseTo(1 / 62 + 1 / 61)
  })

  // ── Sorting ───────────────────────────────────────────────────

  it('merged hits are sorted by RRF score descending', () => {
    // A at rank 1 in both lists (highest score), D at rank 4 in both (lowest)
    const kwResult = makeResult([A, B, C, D])
    const vecResult = makeResult([A, B, C, D])

    const merged = scorer.mergeAndRank([kwResult], [vecResult])
    const scores = merged.hits.map((h) => h.score)

    for (let i = 1; i < scores.length; i++) {
      const prev = scores[i - 1] ?? 0
      const curr = scores[i] ?? 0
      expect(prev).toBeGreaterThanOrEqual(curr)
    }
  })

  it('doc at rank 1 in both lists outscores doc at rank 1 in one list only', () => {
    // A: keyword rank 1 + vector rank 1 → 2/61
    // B: keyword rank 2 (not in vector)  → 1/62
    const merged = scorer.mergeAndRank([makeResult([A, B])], [makeResult([A])])
    expect(merged.hits[0]?.doc.id).toBe('a')
  })

  // ── Deduplication ─────────────────────────────────────────────

  it('duplicate doc across both lists appears only once in output', () => {
    const merged = scorer.mergeAndRank([makeResult([A])], [makeResult([A])])
    const aHits = merged.hits.filter((h) => h.doc.id === 'a')
    expect(aHits).toHaveLength(1)
  })

  it('total equals number of unique documents', () => {
    // A and B in keyword, B and C in vector — 3 unique docs
    const merged = scorer.mergeAndRank(
      [makeResult([A, B])],
      [makeResult([B, C])],
    )
    expect(merged.total).toBe(3)
    expect(merged.hits).toHaveLength(3)
  })

  // ── Custom k ──────────────────────────────────────────────────

  it('custom k=10 produces different scores than k=60', () => {
    const scorerK10 = new HybridScorer<Doc>((d) => d.id, { k: 10 })
    const scorerK60 = new HybridScorer<Doc>((d) => d.id, { k: 60 })

    const inputK10 = scorerK10.mergeAndRank([makeResult([A])], [])
    const inputK60 = scorerK60.mergeAndRank([makeResult([A])], [])

    // k=10: 1/(10+1)=1/11 ≈ 0.0909   k=60: 1/(60+1)=1/61 ≈ 0.0164
    expect(inputK10.hits[0]?.score).toBeCloseTo(1 / 11)
    expect(inputK60.hits[0]?.score).toBeCloseTo(1 / 61)
  })

  // ── IResult<T> output structure ───────────────────────────────

  it('output metadata.stream is 3', () => {
    const result = scorer.mergeAndRank([makeResult([A])], [])
    expect(result.metadata.stream).toBe(3)
  })

  it('pagination echoed from first keyword result', () => {
    const kwResult: IResult<Doc> = {
      hits: [{ doc: A, score: 1 }],
      total: 1,
      pagination: { type: 'offset', page: 2, size: 5 },
      metadata: { stream: 1, took: 0 },
    }
    const merged = scorer.mergeAndRank([kwResult], [])
    expect(merged.pagination).toEqual({ type: 'offset', page: 2, size: 5 })
  })

  it('pagination falls back to first vector result when no keyword results', () => {
    const vecResult: IResult<Doc> = {
      hits: [{ doc: A, score: 1 }],
      total: 1,
      pagination: { type: 'offset', page: 0, size: 20 },
      metadata: { stream: 3, took: 0 },
    }
    const merged = scorer.mergeAndRank([], [vecResult])
    expect(merged.pagination).toEqual({ type: 'offset', page: 0, size: 20 })
  })

  // ── Multiple IResult in each array ───────────────────────────

  it('multiple keyword results all contribute ranks', () => {
    // Two separate keyword result sets:
    // kwResult1: [A] (rank 1)
    // kwResult2: [B] (rank 1 in its own list)
    // Both A and B should get 1/(60+1)
    const merged = scorer.mergeAndRank(
      [makeResult([A]), makeResult([B])],
      [],
    )
    const scoreA = merged.hits.find((h) => h.doc.id === 'a')?.score ?? 0
    const scoreB = merged.hits.find((h) => h.doc.id === 'b')?.score ?? 0
    expect(scoreA).toBeCloseTo(1 / 61)
    expect(scoreB).toBeCloseTo(1 / 61)
    expect(merged.total).toBe(2)
  })
})
