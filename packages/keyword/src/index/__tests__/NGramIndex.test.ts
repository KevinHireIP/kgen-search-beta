import { describe, it, expect, beforeEach } from 'vitest'
import { NGramIndex } from '../NGramIndex.js'

describe('NGramIndex', () => {
  // ── constructor validation ─────────────────────────────────────────────────

  it('throws RangeError when n < 1', () => {
    expect(() => new NGramIndex(0)).toThrow(RangeError)
    expect(() => new NGramIndex(-3)).toThrow(RangeError)
  })

  it('defaults to n=3 (trigram)', () => {
    const idx = new NGramIndex()
    idx.add('react', 'doc1')
    const candidates = idx.search('react')
    expect(candidates.has('doc1')).toBe(true)
  })

  // ── trigram decomposition (ASCII) ─────────────────────────────────────────

  it('indexes all trigrams for a 5-char English term', () => {
    const idx = new NGramIndex(3)
    idx.add('react', 'doc1')
    // 'react' → 'rea', 'eac', 'act', 'ctr' — wait, 5 chars → 3 trigrams: 'rea','eac','act'
    // search('rea') should find doc1
    const byRea = idx.search('rea')
    const byEac = idx.search('eac')
    const byAct = idx.search('act')
    expect(byRea.has('doc1')).toBe(true)
    expect(byEac.has('doc1')).toBe(true)
    expect(byAct.has('doc1')).toBe(true)
  })

  it('size reflects distinct ngrams stored', () => {
    const idx = new NGramIndex(3)
    expect(idx.size).toBe(0)
    idx.add('react', 'doc1') // 3 trigrams: rea, eac, act
    expect(idx.size).toBe(3)
  })

  // ── bigram decomposition — Korean (CJK) proof ─────────────────────────────

  it('Korean bigram: "한국을" with n=2 produces "한국" and "국을"', () => {
    const idx = new NGramIndex(2)
    idx.add('한국을', 'doc1')

    const byHanGuk = idx.search('한국') // '한국'
    const byGukEul = idx.search('국을') // '국을'

    expect(byHanGuk.has('doc1')).toBe(true)
    expect(byGukEul.has('doc1')).toBe(true)
  })

  it('CJK characters each count as exactly 1 code unit (Array.from)', () => {
    // '한국을' is 3 Unicode code points — with n=2 → 2 bigrams (not more)
    const idx = new NGramIndex(2)
    idx.add('한국을', 'doc1')
    // size should be exactly 2 distinct bigrams
    expect(idx.size).toBe(2)
  })

  it('Japanese bigram: "東京都" with n=2 produces "東京" and "京都"', () => {
    const idx = new NGramIndex(2)
    idx.add('東京都', 'doc1')
    expect(idx.search('東京').has('doc1')).toBe(true)
    expect(idx.search('京都').has('doc1')).toBe(true)
  })

  it('emoji (multi-byte) counted as 1 code point per Array.from', () => {
    // '🔥🎯' → 2 code points, with n=2 → 1 bigram: '🔥🎯'
    const idx = new NGramIndex(2)
    idx.add('🔥🎯', 'doc1')
    expect(idx.size).toBe(1)
    expect(idx.search('🔥🎯').has('doc1')).toBe(true)
  })

  // ── short term fallback ────────────────────────────────────────────────────

  it('term shorter than n is stored as-is (no crash, no padding)', () => {
    const idx = new NGramIndex(3)
    idx.add('go', 'doc1') // 'go' has 2 chars, n=3 → store 'go' as-is
    const candidates = idx.search('go')
    expect(candidates.has('doc1')).toBe(true)
    // Only 1 key in the index
    expect(idx.size).toBe(1)
  })

  it('single-char term stored as-is for any n > 1', () => {
    const idx = new NGramIndex(4)
    idx.add('a', 'doc1')
    expect(idx.search('a').has('doc1')).toBe(true)
  })

  it('term exactly equal to n is stored as a single ngram', () => {
    const idx = new NGramIndex(3)
    idx.add('cat', 'doc1') // 'cat' has 3 chars = n → 1 trigram: 'cat'
    expect(idx.size).toBe(1)
    expect(idx.search('cat').has('doc1')).toBe(true)
  })

  // ── multi-doc support ──────────────────────────────────────────────────────

  it('multiple docs sharing the same ngram are all returned', () => {
    const idx = new NGramIndex(3)
    idx.add('react', 'doc1')
    idx.add('reactive', 'doc2') // both contain 'rea', 'eac'
    const candidates = idx.search('rea')
    expect(candidates.has('doc1')).toBe(true)
    expect(candidates.has('doc2')).toBe(true)
  })

  it('search returns empty Set for unknown ngram', () => {
    const idx = new NGramIndex(3)
    idx.add('react', 'doc1')
    expect(idx.search('xyz').size).toBe(0)
  })

  // ── search: full-term lookup decomposes and unions results ─────────────────

  it('search("searching") finds docs that contain any sub-trigram', () => {
    const idx = new NGramIndex(3)
    idx.add('search', 'doc1')   // sea, ear, arc, rch
    idx.add('searching', 'doc2') // sea, ear, arc, rch, chi, hin, ing
    const candidates = idx.search('search')
    // Both share 'sea','ear','arc','rch' — both should be candidates
    expect(candidates.has('doc1')).toBe(true)
    expect(candidates.has('doc2')).toBe(true)
  })

  // ── remove ────────────────────────────────────────────────────────────────

  it('remove(docId) removes docId from all ngram entries', () => {
    const idx = new NGramIndex(3)
    idx.add('react', 'doc1')
    idx.add('react', 'doc2')
    idx.remove('doc1')
    expect(idx.search('rea').has('doc1')).toBe(false)
    expect(idx.search('rea').has('doc2')).toBe(true)
  })

  it('remove cleans up ngram keys whose doc sets become empty', () => {
    const idx = new NGramIndex(3)
    idx.add('react', 'doc1') // 3 trigrams
    idx.remove('doc1')
    expect(idx.size).toBe(0)
  })

  it('remove is a no-op for unknown docId', () => {
    const idx = new NGramIndex(3)
    idx.add('react', 'doc1')
    expect(() => idx.remove('nonexistent')).not.toThrow()
    expect(idx.size).toBe(3)
  })

  // ── clear ─────────────────────────────────────────────────────────────────

  it('clear empties the entire index', () => {
    const idx = new NGramIndex(3)
    idx.add('react', 'doc1')
    idx.add('angular', 'doc2')
    idx.clear()
    expect(idx.size).toBe(0)
    expect(idx.search('rea').size).toBe(0)
  })
})
