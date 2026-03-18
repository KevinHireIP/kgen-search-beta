import { describe, it, expect, beforeEach } from 'vitest'
import { SearchError } from '@kevinsearch/core'
import { VectorStore } from '../VectorStore.js'

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

/** L2-normalize a number[] to a unit vector. */
const normalize = (v: number[]): number[] => {
  const norm = Math.sqrt(v.reduce((sum, x) => sum + x * x, 0))
  return norm === 0 ? [...v] : v.map((x) => x / norm)
}

// ─────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────

describe('VectorStore', () => {
  let store: VectorStore

  beforeEach(() => {
    store = new VectorStore()
  })

  // ── Mutators ─────────────────────────────────────────────────

  it('starts empty', () => {
    expect(store.size).toBe(0)
  })

  it('insert increases size', () => {
    store.insert('doc-1', [1, 0])
    expect(store.size).toBe(1)
    store.insert('doc-2', [0, 1])
    expect(store.size).toBe(2)
  })

  it('insert with same id overwrites without increasing size', () => {
    store.insert('doc-1', [1, 0])
    store.insert('doc-1', [0, 1])
    expect(store.size).toBe(1)
  })

  it('delete decreases size', () => {
    store.insert('doc-1', [1, 0])
    store.insert('doc-2', [0, 1])
    store.delete('doc-1')
    expect(store.size).toBe(1)
  })

  it('delete of non-existent id is a no-op', () => {
    store.insert('doc-1', [1, 0])
    store.delete('does-not-exist')
    expect(store.size).toBe(1)
  })

  it('clear empties the store', () => {
    store.insert('a', [1, 0])
    store.insert('b', [0, 1])
    store.clear()
    expect(store.size).toBe(0)
  })

  // ── search() validation ───────────────────────────────────────

  it('search on empty store returns empty array', () => {
    expect(store.search([1, 0], 10)).toEqual([])
  })

  it('search with topK ≤ 0 throws SearchError INVALID_QUERY', () => {
    store.insert('doc-1', [1, 0])
    expect(() => store.search([1, 0], 0)).toThrow(SearchError)
    expect(() => store.search([1, 0], 0)).toThrow(
      expect.objectContaining({ code: 'INVALID_QUERY' }),
    )
    expect(() => store.search([1, 0], -1)).toThrow(SearchError)
  })

  // ── search() results ──────────────────────────────────────────

  it('search returns results sorted by score descending', () => {
    // [1,0] and [0,1] are orthogonal unit vectors.
    // Query [1,0] → doc-a: dot([1,0],[1,0])=1 (identical), doc-b: dot([1,0],[0,1])=0 (orthogonal)
    store.insert('doc-a', normalize([1, 0]))
    store.insert('doc-b', normalize([0, 1]))

    const results = store.search([1, 0], 10)
    expect(results[0]?.id).toBe('doc-a')
    expect(results[1]?.id).toBe('doc-b')
    expect(results[0]?.score).toBeGreaterThan(results[1]?.score ?? 0)
  })

  it('search respects topK limit', () => {
    store.insert('doc-1', normalize([1, 0]))
    store.insert('doc-2', normalize([0, 1]))
    store.insert('doc-3', normalize([1, 1]))

    const results = store.search([1, 0], 2)
    expect(results).toHaveLength(2)
  })

  it('search with topK > store size returns all stored results', () => {
    store.insert('doc-1', normalize([1, 0]))
    store.insert('doc-2', normalize([0, 1]))

    const results = store.search([1, 0], 100)
    expect(results).toHaveLength(2)
  })

  it('dot product of identical unit vectors equals 1', () => {
    const v = normalize([3, 4])
    store.insert('same', v)
    const results = store.search(v, 1)
    expect(results[0]?.score).toBeCloseTo(1)
  })

  it('dot product of orthogonal unit vectors equals 0', () => {
    store.insert('ortho', normalize([0, 1]))
    const results = store.search(normalize([1, 0]), 1)
    expect(results[0]?.score).toBeCloseTo(0)
  })

  it('dot product of opposing unit vectors is close to -1', () => {
    store.insert('opposite', normalize([-1, 0]))
    const results = store.search(normalize([1, 0]), 1)
    expect(results[0]?.score).toBeCloseTo(-1)
  })

  it('deleted document does not appear in search results', () => {
    store.insert('doc-a', normalize([1, 0]))
    store.insert('doc-b', normalize([1, 0]))
    store.delete('doc-a')

    const results = store.search([1, 0], 10)
    const ids = results.map((r) => r.id)
    expect(ids).not.toContain('doc-a')
    expect(ids).toContain('doc-b')
  })

  it('overwritten vector affects similarity score', () => {
    // Insert doc-1 pointing toward [1, 0]
    store.insert('doc-1', normalize([1, 0]))

    const before = store.search(normalize([1, 0]), 1)
    expect(before[0]?.score).toBeCloseTo(1)

    // Overwrite with [0, 1] — now orthogonal to query [1, 0]
    store.insert('doc-1', normalize([0, 1]))
    const after = store.search(normalize([1, 0]), 1)
    expect(after[0]?.score).toBeCloseTo(0)
  })
})
