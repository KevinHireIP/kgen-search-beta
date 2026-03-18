/**
 * KeywordEngine — saveSnapshot() / loadSnapshot() tests.
 *
 * Each test writes to a unique tmp file and cleans up in a finally block.
 * Tests verify: round-trip fidelity, NGram reconstruction, version guard,
 * empty-file guard, and clear-before-load semantics.
 */

import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { rm, writeFile } from 'node:fs/promises'
import { KeywordEngine } from '../KeywordEngine.js'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'
import type { ISchemaMap } from '@kevinsearch/core'
import { SearchError } from '@kevinsearch/core'

// ── fixtures ──────────────────────────────────────────────────────────────────

interface CV {
  id: string
  title: string
}

const SCHEMA: ISchemaMap = {
  title: { type: 'text', searchable: true },
}

const DOCS: CV[] = [
  { id: '1', title: 'React Developer' },
  { id: '2', title: 'Node.js Engineer' },
  { id: '3', title: 'TypeScript Consultant' },
]

function tmpPath(label: string): string {
  return join(tmpdir(), `kgen-snap-${label}-${Date.now()}.ndjson`)
}

// ── tests ─────────────────────────────────────────────────────────────────────

describe('KeywordEngine.snapshot', () => {
  it('round-trip: search results match after saveSnapshot + loadSnapshot', async () => {
    const path = tmpPath('roundtrip')
    try {
      const original = new KeywordEngine<CV>(SCHEMA, new InMemoryAdapter())
      await original.index(DOCS)
      const before = await original.search('react')

      await original.saveSnapshot(path)

      const restored = new KeywordEngine<CV>(SCHEMA, new InMemoryAdapter())
      await restored.loadSnapshot(path)
      const after = await restored.search('react')

      expect(after.total).toBe(before.total)
      expect(after.hits[0]?.doc.id).toBe(before.hits[0]?.doc.id)
      expect(after.hits[0]?.score).toBeCloseTo(before.hits[0]!.score, 5)
    } finally {
      await rm(path, { force: true })
    }
  })

  it('NGram / wildcard search works after load (NGramIndex reconstructed)', async () => {
    const path = tmpPath('ngram')
    try {
      const original = new KeywordEngine<CV>(SCHEMA, new InMemoryAdapter())
      await original.index(DOCS)
      await original.saveSnapshot(path)

      const restored = new KeywordEngine<CV>(SCHEMA, new InMemoryAdapter())
      await restored.loadSnapshot(path)

      // 'reac*' triggers NGram wildcard lookup → should hit 'React Developer'
      const result = await restored.search({
        raw: 'reac*',
        pagination: { type: 'offset', page: 0, size: 10 },
      })
      expect(result.total).toBeGreaterThan(0)
      expect(result.hits[0]?.doc.id).toBe('1')
    } finally {
      await rm(path, { force: true })
    }
  })

  it('loadSnapshot() throws SearchError on snapshot version mismatch', async () => {
    const path = tmpPath('badver')
    try {
      await writeFile(path, JSON.stringify({ t: 'h', v: 999 }) + '\n')

      const engine = new KeywordEngine<CV>(SCHEMA, new InMemoryAdapter())
      await expect(engine.loadSnapshot(path)).rejects.toThrow(SearchError)
    } finally {
      await rm(path, { force: true })
    }
  })

  it('loadSnapshot() throws SearchError on empty file', async () => {
    const path = tmpPath('empty')
    try {
      await writeFile(path, '')

      const engine = new KeywordEngine<CV>(SCHEMA, new InMemoryAdapter())
      await expect(engine.loadSnapshot(path)).rejects.toThrow(SearchError)
    } finally {
      await rm(path, { force: true })
    }
  })

  it('loadSnapshot() clears prior state: old docs not present after load', async () => {
    const path = tmpPath('clear')
    try {
      const original = new KeywordEngine<CV>(SCHEMA, new InMemoryAdapter())
      await original.index(DOCS)
      await original.saveSnapshot(path)

      const restored = new KeywordEngine<CV>(SCHEMA, new InMemoryAdapter())
      await restored.index([{ id: 'stale', title: 'Stale Document To Be Cleared' }])

      await restored.loadSnapshot(path)

      expect((await restored.search('stale')).total).toBe(0)
      expect((await restored.search('react')).total).toBe(1)
      expect((await restored.search('typescript')).total).toBe(1)
    } finally {
      await rm(path, { force: true })
    }
  })
})
