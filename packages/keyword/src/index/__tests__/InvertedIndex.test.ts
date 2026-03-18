import { describe, it, expect, beforeEach } from 'vitest'
import { InvertedIndex } from '../InvertedIndex.js'

describe('InvertedIndex', () => {
  let idx: InvertedIndex

  beforeEach(() => {
    idx = new InvertedIndex()
  })

  // ── add + get ──────────────────────────────────────────────────────────────

  it('add a single (term, doc, position) and retrieve it', () => {
    idx.add('react', 'doc1', 0)
    const postings = idx.get('react')
    expect(postings).toBeDefined()
    expect(postings?.get('doc1')).toEqual([0])
  })

  it('add same term + same doc twice → positions merged into one array', () => {
    idx.add('react', 'doc1', 0)
    idx.add('react', 'doc1', 7)
    expect(idx.get('react')?.get('doc1')).toEqual([0, 7])
  })

  it('add same term to multiple docs → separate posting entries', () => {
    idx.add('react', 'doc1', 0)
    idx.add('react', 'doc2', 3)
    const postings = idx.get('react')
    expect(postings?.get('doc1')).toEqual([0])
    expect(postings?.get('doc2')).toEqual([3])
  })

  it('add multiple terms', () => {
    idx.add('react', 'doc1', 0)
    idx.add('developer', 'doc1', 6)
    expect(idx.get('react')?.has('doc1')).toBe(true)
    expect(idx.get('developer')?.has('doc1')).toBe(true)
  })

  it('get returns undefined for unknown term', () => {
    expect(idx.get('unknown')).toBeUndefined()
  })

  // ── size ───────────────────────────────────────────────────────────────────

  it('size reflects the number of distinct terms', () => {
    expect(idx.size).toBe(0)
    idx.add('a', 'doc1', 0)
    idx.add('b', 'doc1', 2)
    expect(idx.size).toBe(2)
    idx.add('a', 'doc2', 0) // same term — no new entry
    expect(idx.size).toBe(2)
  })

  // ── remove ─────────────────────────────────────────────────────────────────

  it('remove deletes docId from all posting lists', () => {
    idx.add('react', 'doc1', 0)
    idx.add('developer', 'doc1', 6)
    idx.add('react', 'doc2', 0)
    idx.remove('doc1')
    expect(idx.get('react')?.has('doc1')).toBe(false)
    expect(idx.get('developer')).toBeUndefined() // posting list empty → term deleted
    expect(idx.get('react')?.has('doc2')).toBe(true) // other doc unaffected
  })

  it('remove purges term entry when posting list becomes empty', () => {
    idx.add('solo', 'doc1', 0)
    expect(idx.size).toBe(1)
    idx.remove('doc1')
    expect(idx.size).toBe(0)
    expect(idx.get('solo')).toBeUndefined()
  })

  it('remove is a no-op for unknown docId', () => {
    idx.add('react', 'doc1', 0)
    idx.remove('nonexistent')
    expect(idx.size).toBe(1)
  })

  // ── clear ──────────────────────────────────────────────────────────────────

  it('clear empties the entire index', () => {
    idx.add('react', 'doc1', 0)
    idx.add('developer', 'doc2', 0)
    idx.clear()
    expect(idx.size).toBe(0)
    expect(idx.get('react')).toBeUndefined()
  })
})
