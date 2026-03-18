import { describe, it, expect, beforeEach } from 'vitest'
import { BM25Scorer } from '../BM25Scorer.js'

describe('BM25Scorer', () => {
  let bm25: BM25Scorer

  beforeEach(() => {
    bm25 = new BM25Scorer()
  })

  // ── constants ──────────────────────────────────────────────────────────────

  it('K1 = 1.2 and B = 0.75 (Robertson et al. 1994 standard values)', () => {
    expect(BM25Scorer.K1).toBe(1.2)
    expect(BM25Scorer.B).toBe(0.75)
  })

  // ── addDocLength / removeDocLength ─────────────────────────────────────────

  it('totalDocs and avgDocLength are 0 on empty scorer', () => {
    expect(bm25.totalDocs).toBe(0)
    expect(bm25.avgDocLength).toBe(0)
  })

  it('addDocLength tracks docCount and avgDocLength correctly', () => {
    bm25.addDocLength('doc1', 10)
    bm25.addDocLength('doc2', 20)
    expect(bm25.totalDocs).toBe(2)
    expect(bm25.avgDocLength).toBe(15)
  })

  it('addDocLength with same docId replaces previous length', () => {
    bm25.addDocLength('doc1', 10)
    bm25.addDocLength('doc1', 30) // re-index
    expect(bm25.totalDocs).toBe(1)
    expect(bm25.avgDocLength).toBe(30)
  })

  it('removeDocLength decrements docCount and adjusts avgDocLength', () => {
    bm25.addDocLength('doc1', 10)
    bm25.addDocLength('doc2', 20)
    bm25.removeDocLength('doc1')
    expect(bm25.totalDocs).toBe(1)
    expect(bm25.avgDocLength).toBe(20)
  })

  it('removeDocLength is a no-op for unknown docId', () => {
    bm25.addDocLength('doc1', 10)
    bm25.removeDocLength('nonexistent')
    expect(bm25.totalDocs).toBe(1)
  })

  // ── score: contract guarantees ─────────────────────────────────────────────

  it('score returns 0 when corpus is empty', () => {
    expect(bm25.score(3, 1, 'doc1')).toBe(0)
  })

  it('score returns 0 when tf = 0', () => {
    bm25.addDocLength('doc1', 10)
    expect(bm25.score(0, 1, 'doc1')).toBe(0)
  })

  it('score is always >= 0', () => {
    bm25.addDocLength('doc1', 5)
    bm25.addDocLength('doc2', 100)
    const s1 = bm25.score(1, 1, 'doc1')
    const s2 = bm25.score(5, 2, 'doc2')
    expect(s1).toBeGreaterThanOrEqual(0)
    expect(s2).toBeGreaterThanOrEqual(0)
  })

  // ── score: higher tf → higher score (same docLength) ──────────────────────

  it('higher tf produces higher score when docFreq and docLength are equal', () => {
    bm25.addDocLength('docA', 20)
    bm25.addDocLength('docB', 20)
    // docFreq=1 — term appears in 1 of 2 docs (realistic; IDF > 0)
    const lowTF  = bm25.score(1, 1, 'docA')
    const highTF = bm25.score(4, 1, 'docA')
    expect(highTF).toBeGreaterThan(lowTF)
  })

  it('tf saturates — doubling tf does not double the score (sub-linear growth)', () => {
    bm25.addDocLength('doc1', 10)
    // docFreq=1 — term appears in the only registered doc (IDF > 0)
    const s1 = bm25.score(1, 1, 'doc1')
    const s2 = bm25.score(2, 1, 'doc1')
    const s4 = bm25.score(4, 1, 'doc1')
    // s2 < 2×s1 and s4 < 2×s2 (saturation)
    expect(s2).toBeLessThan(2 * s1)
    expect(s4).toBeLessThan(2 * s2)
  })

  // ── score: longer doc → lower score (length penalisation) ─────────────────

  it('longer document receives a lower score for the same tf and docFreq', () => {
    bm25.addDocLength('short', 5)
    bm25.addDocLength('long',  100)
    // docFreq=1 — term in 1 of 2 docs (IDF > 0)
    const shortScore = bm25.score(3, 1, 'short')
    const longScore  = bm25.score(3, 1, 'long')
    expect(shortScore).toBeGreaterThan(longScore)
  })

  it('document at average length has a neutral length penalty', () => {
    // When docLength === avgdl, the denominator simplifies to tf + k1 (B cancels out)
    bm25.addDocLength('doc1', 20)
    bm25.addDocLength('doc2', 20) // avgdl = 20
    const sAvg = bm25.score(2, 3, 'doc1')
    // Compare with a shorter doc (5 tokens) — shorter should score higher
    bm25.addDocLength('short', 1) // now avgdl shifts, but short is still well below avg
    const sShort = bm25.score(2, 3, 'short')
    expect(sShort).toBeGreaterThan(sAvg)
  })

  // ── score: higher docFreq → lower score (rarer term is more informative) ──

  it('higher docFreq produces lower score (rarer term is more informative)', () => {
    bm25.addDocLength('doc1', 20)
    const rare   = bm25.score(2, 1,  'doc1') // only 1 doc has this term
    const common = bm25.score(2, 50, 'doc1') // 50 docs have this term (but only 1 in corpus)
    // IDF is lower for high-docFreq terms
    expect(rare).toBeGreaterThan(common)
  })

  // ── score: unknown docId (no docLength) ───────────────────────────────────

  it('score with unknown docId treats docLength as 0 (no crash)', () => {
    bm25.addDocLength('doc1', 10)
    const s = bm25.score(2, 1, 'unknown-doc')
    // docLength = 0 → length term < 1 → score is defined and >= 0
    expect(s).toBeGreaterThanOrEqual(0)
  })
})
