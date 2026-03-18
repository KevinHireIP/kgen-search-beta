/**
 * KeywordEngine — architecture contract tests (CTX-11).
 *
 * 1. Runs the 10-contract shared harness from @kevinsearch/core to prove
 *    KeywordEngine satisfies the ISearchEngine<T> contract.
 * 2. Adds Stream-1–specific test cases: Boolean AND/OR, phrase search,
 *    wildcard search, field boosting, and highlight generation.
 *
 * All 10 contracts (C-01 through C-10) MUST pass for Phase 1 to be
 * considered complete.  Any regression here is a blocking issue.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { runEngineContractTests } from '@kevinsearch/core/testing'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'
import { KeywordEngine } from '../KeywordEngine.js'
import type { ISchemaMap } from '@kevinsearch/core'

// ── fixtures ──────────────────────────────────────────────────────────────────

interface Article {
  id: string
  title: string
  body: string
  category?: string
  createdAt?: string
}

const schema: ISchemaMap = {
  id: { type: 'keyword', searchable: false },
  title: { type: 'text', searchable: true, boost: 3 },
  body: { type: 'text', searchable: true, boost: 1 },
  category: { type: 'keyword', searchable: false, filterable: true },
  createdAt: { type: 'date', searchable: false },
}

const docs: Article[] = [
  {
    id: '1',
    title: 'Hello World',
    body: 'A classic greeting used in programming tutorials.',
    category: 'tutorial',
    createdAt: '2026-03-01T00:00:00Z',
  },
  {
    id: '2',
    title: 'TypeScript Developer',
    body: 'TypeScript is a strongly typed superset of JavaScript.',
    category: 'guide',
    createdAt: '2026-03-05T00:00:00Z',
  },
  {
    id: '3',
    title: 'React and TypeScript',
    body: 'Building modern web applications with React and TypeScript together.',
    category: 'tutorial',
    createdAt: '2026-03-08T00:00:00Z',
  },
  {
    id: '4',
    title: 'Node.js Backend',
    body: 'Server-side JavaScript with Node.js and Express framework.',
    category: 'guide',
    createdAt: '2026-02-20T00:00:00Z',
  },
]

function createEngine(): KeywordEngine<Article> {
  return new KeywordEngine<Article>(schema, new InMemoryAdapter<Article>('id'))
}

// ── C-01 through C-10: shared harness ─────────────────────────────────────────

runEngineContractTests('KeywordEngine', createEngine, {
  docs,
  matchingQuery: 'hello',
})

// ── Stream-1 specific tests ────────────────────────────────────────────────────

describe('KeywordEngine — Stream 1 feature tests', () => {
  let engine: KeywordEngine<Article>

  beforeEach(async () => {
    engine = createEngine()
    await engine.index(docs)
  })

  // ── simple search ──────────────────────────────────────────────────────────

  describe('simple search', () => {
    it('finds a document by single term', async () => {
      const result = await engine.search('hello')
      expect(result.hits.length).toBeGreaterThanOrEqual(1)
      expect(result.hits[0]?.doc.id).toBe('1')
    })

    it('returns metadata: stream=1, took>=0, indexSize>0', async () => {
      const result = await engine.search('typescript')
      expect(result.metadata.stream).toBe(1)
      expect(result.metadata.took).toBeGreaterThanOrEqual(0)
      expect(result.metadata.indexSize).toBeGreaterThan(0)
    })

    it('returns total matching the full candidate count (before pagination)', async () => {
      const result = await engine.search({
        raw: 'typescript',
        pagination: { type: 'offset', page: 0, size: 1 },
      })
      // docs 2 and 3 both contain 'typescript'; total > page size
      expect(result.total).toBeGreaterThanOrEqual(2)
      expect(result.hits).toHaveLength(1)
    })

    it('returns empty result for term not in index', async () => {
      const result = await engine.search('xyzzy123notaword')
      expect(result.hits).toEqual([])
      expect(result.total).toBe(0)
    })

    it('echoes back pagination in response', async () => {
      const pagination = { type: 'offset' as const, page: 0, size: 5 }
      const result = await engine.search({ raw: 'hello', pagination })
      expect(result.pagination).toEqual(pagination)
    })
  })

  // ── boolean AND ────────────────────────────────────────────────────────────

  describe('Boolean AND', () => {
    it('AND: returns only docs containing BOTH terms', async () => {
      // doc3: "React and TypeScript" + "Building modern web applications with React and TypeScript"
      const result = await engine.search('React AND TypeScript')
      expect(result.total).toBeGreaterThanOrEqual(1)
      // Every returned doc must contain both 'react' and 'typescript' tokens
      for (const hit of result.hits) {
        const text = (hit.doc.title + ' ' + hit.doc.body).toLowerCase()
        expect(text).toContain('react')
        expect(text).toContain('typescript')
      }
    })

    it('AND: excludes docs that only have one of the two terms', async () => {
      const result = await engine.search('Hello AND TypeScript')
      // doc1 has 'hello' but not 'typescript'; doc2 has 'typescript' but not 'hello'
      // → no doc satisfies both (assuming clean data)
      for (const hit of result.hits) {
        const text = (hit.doc.title + ' ' + hit.doc.body).toLowerCase()
        expect(text).toContain('hello')
        expect(text).toContain('typescript')
      }
    })
  })

  // ── boolean OR ─────────────────────────────────────────────────────────────

  describe('Boolean OR', () => {
    it('OR: returns docs containing EITHER term', async () => {
      const result = await engine.search('Hello OR TypeScript')
      expect(result.total).toBeGreaterThanOrEqual(2)
      // Every returned doc must contain 'hello' or 'typescript'
      for (const hit of result.hits) {
        const text = (hit.doc.title + ' ' + hit.doc.body).toLowerCase()
        expect(text.includes('hello') || text.includes('typescript')).toBe(true)
      }
    })

    it('OR: union result is >= each individual term result', async () => {
      const r1 = await engine.search('Hello')
      const r2 = await engine.search('TypeScript')
      const rOr = await engine.search('Hello OR TypeScript')
      expect(rOr.total).toBeGreaterThanOrEqual(Math.max(r1.total, r2.total))
    })
  })

  // ── boolean NOT ────────────────────────────────────────────────────────────

  describe('Boolean NOT', () => {
    it('NOT: excludes matching docs from result set', async () => {
      // React docs exist but should be excluded
      const result = await engine.search('TypeScript NOT React')
      for (const hit of result.hits) {
        const text = (hit.doc.title + ' ' + hit.doc.body).toLowerCase()
        expect(text).not.toContain('react')
      }
    })
  })

  // ── phrase search ──────────────────────────────────────────────────────────

  describe('Phrase search', () => {
    it('phrase: returns docs containing the exact phrase', async () => {
      const result = await engine.search('"Hello World"')
      expect(result.total).toBeGreaterThanOrEqual(1)
      for (const hit of result.hits) {
        const text = (hit.doc.title + ' ' + hit.doc.body).toLowerCase()
        expect(text).toContain('hello world')
      }
    })

    it('phrase: does NOT return docs where words appear separately but not adjacent', async () => {
      // "Node backend" — these words do NOT appear together in any doc
      const result = await engine.search('"Node backend"')
      // doc4 has "Node.js Backend" — "node" and "backend" are separate tokens
      // The phrase "node backend" might not appear verbatim
      // Whether it matches depends on normalization — test that it only matches verbatim
      for (const hit of result.hits) {
        const text = (hit.doc.title + ' ' + hit.doc.body).toLowerCase()
        expect(text).toContain('node backend')
      }
    })

    it('phrase: non-existent phrase returns no results', async () => {
      const result = await engine.search('"absolutely nonexistent phrase xyz"')
      expect(result.total).toBe(0)
    })
  })

  // ── wildcard search ────────────────────────────────────────────────────────

  describe('Wildcard search', () => {
    it('wildcard: finds docs with terms sharing n-grams with the prefix', async () => {
      // "type*" should match TypeScript (and any other "type..." terms)
      const result = await engine.search('type*')
      expect(result.total).toBeGreaterThanOrEqual(1)
    })

    it('wildcard: all scores >= 0', async () => {
      const result = await engine.search('react*')
      for (const hit of result.hits) {
        expect(hit.score).toBeGreaterThanOrEqual(0)
      }
    })
  })

  // ── pagination ─────────────────────────────────────────────────────────────

  describe('Pagination', () => {
    it('page 0 and page 1 return non-overlapping docs', async () => {
      const page0 = await engine.search({
        raw: 'typescript OR react OR node',
        pagination: { type: 'offset', page: 0, size: 2 },
      })
      const page1 = await engine.search({
        raw: 'typescript OR react OR node',
        pagination: { type: 'offset', page: 1, size: 2 },
      })
      const ids0 = page0.hits.map((h) => h.doc.id)
      const ids1 = page1.hits.map((h) => h.doc.id)
      // No doc should appear on both pages
      for (const id of ids0) {
        expect(ids1).not.toContain(id)
      }
    })

    it('out-of-range page returns empty hits but correct total', async () => {
      const result = await engine.search({
        raw: 'typescript',
        pagination: { type: 'offset', page: 999, size: 20 },
      })
      expect(result.hits).toEqual([])
      expect(result.total).toBeGreaterThanOrEqual(0)
    })
  })

  // ── highlighting ───────────────────────────────────────────────────────────

  describe('Highlighting', () => {
    it('returns highlights when options.highlight = true', async () => {
      const result = await engine.search({
        raw: 'typescript',
        pagination: { type: 'offset', page: 0, size: 10 },
        options: { highlight: true },
      })
      expect(result.hits.length).toBeGreaterThanOrEqual(1)
      const firstHit = result.hits[0]!
      // At least one field should have highlight snippets
      const hasHighlight = Object.values(firstHit.highlights ?? {}).some(
        (snippets) => snippets.length > 0,
      )
      expect(hasHighlight).toBe(true)
    })

    it('each highlight snippet contains <mark> tags', async () => {
      const result = await engine.search({
        raw: 'hello',
        pagination: { type: 'offset', page: 0, size: 5 },
        options: { highlight: true },
      })
      for (const hit of result.hits) {
        for (const snippets of Object.values(hit.highlights ?? {})) {
          for (const snippet of snippets) {
            expect(snippet).toContain('<mark>')
            expect(snippet).toContain('</mark>')
          }
        }
      }
    })

    it('does NOT return highlights when highlight option is absent', async () => {
      const result = await engine.search('hello')
      for (const hit of result.hits) {
        expect(hit.highlights).toBeUndefined()
      }
    })
  })

  // ── idempotent re-indexing ─────────────────────────────────────────────────

  describe('Idempotent re-indexing (C-10 extension)', () => {
    it('re-indexing same docs does not produce duplicate results', async () => {
      const before = await engine.search('typescript')
      await engine.index(docs) // re-index
      const after = await engine.search('typescript')
      expect(after.total).toBe(before.total)
    })

    it('re-indexing with updated doc reflects the update', async () => {
      const updated: Article[] = [
        { id: '1', title: 'Updated Greeting', body: 'No longer hello world.' },
      ]
      await engine.index(updated)
      // Original query for 'hello' should now miss because doc1 title changed
      // (body might contain 'hello' so we check the specific title word 'greeting')
      const result = await engine.search('greeting')
      expect(result.total).toBeGreaterThanOrEqual(1)
      const ids = result.hits.map((h) => h.doc.id)
      expect(ids).toContain('1')
    })
  })

  // ── symmetric pipeline (index/query symmetry for hyphenated terms) ────────
  //
  // UAX #29 word-break rules govern Intl.Segmenter:
  //   U+002D (hyphen) = MidNum → BREAKS between letters:  "react-developer" → ["react","developer"]
  //   U+002E (period) = MidNumLet → NO break between letters: "Node.js" → ["Node.js"] (one token)
  //
  // Pre-fix: normaliseQueryTerm() skipped Tokenizer, so a query for "full-stack"
  // would look up the literal string "full-stack" in the inverted index, which
  // never exists (index stores "full" and "stack" separately) → 0 results.
  //
  // Post-fix: normaliseQueryTerms() runs Tokenizer first, splitting "full-stack"
  // → ["full","stack"] → AND-intersection finds docs where both terms appear.

  describe('Symmetric pipeline — hyphenated query terms', () => {
    let hyphenEngine: KeywordEngine<Article>

    beforeEach(async () => {
      hyphenEngine = createEngine()
      await hyphenEngine.index([
        ...docs,
        {
          id: '5',
          title: 'Full-Stack Developer',
          body: 'Building full-stack web applications with React and Node.js.',
          category: 'guide',
        },
        // EC extra: dot-in-name tech terms (period = MidNumLet → 1 token)
        {
          id: '6',
          title: 'React.js Frontend Engineer',
          body: 'Expert in React.js, Vue.js and Next.js frameworks. Works with socket.io for real-time features.',
          category: 'guide',
        },
        // EC extra: compound hyphen e2e, fine-tuning
        {
          id: '7',
          title: 'LLM Fine-Tuning Specialist',
          body: 'Fine-tuning pre-trained models with LoRA. Building e2e-testing pipelines.',
          category: 'guide',
        },
      ])
    })

    it('hyphenated query finds doc indexed with the same hyphenated term', async () => {
      const result = await hyphenEngine.search('full-stack')
      expect(result.total).toBeGreaterThanOrEqual(1)
      const ids = result.hits.map((h) => h.doc.id)
      expect(ids).toContain('5')
    })

    it('hyphenated query returns same candidates as space-separated equivalent', async () => {
      const withHyphen = await hyphenEngine.search('full-stack')
      const withSpace  = await hyphenEngine.search('full stack')
      expect(withHyphen.total).toBe(withSpace.total)
      const idsHyphen = withHyphen.hits.map((h) => h.doc.id).sort()
      const idsSpace  = withSpace.hits.map((h) => h.doc.id).sort()
      expect(idsHyphen).toEqual(idsSpace)
    })

    it('node.js query still finds docs (period is NOT a separator — UAX #29 MidNumLet regression guard)', async () => {
      const result = await hyphenEngine.search('node.js')
      expect(result.total).toBeGreaterThanOrEqual(1)
      const ids = result.hits.map((h) => h.doc.id)
      expect(ids).toContain('4')  // doc4: title "Node.js Backend"
    })

    it('react.js query finds doc containing "React.js" (period = 1 token, symmetric)', async () => {
      // "React.js" indexed as 1 token "react.js" (UAX #29 MidNumLet).
      // query "react.js" → normaliseQueryTerms → Tokenizer → also 1 token "react.js" → match.
      const result = await hyphenEngine.search('react.js')
      expect(result.total).toBeGreaterThanOrEqual(1)
      const ids = result.hits.map((h) => h.doc.id)
      expect(ids).toContain('6')  // doc6 body: "React.js, Vue.js and Next.js"
    })

    it('fine-tuning query finds doc indexed with hyphenated term', async () => {
      const result = await hyphenEngine.search('fine-tuning')
      expect(result.total).toBeGreaterThanOrEqual(1)
      const ids = result.hits.map((h) => h.doc.id)
      expect(ids).toContain('7')
    })

    it('"fine-tuning" == "fine tuning" (symmetric)', async () => {
      const r1 = await hyphenEngine.search('fine-tuning')
      const r2 = await hyphenEngine.search('fine tuning')
      expect(r1.total).toBe(r2.total)
      expect(r1.hits.map((h) => h.doc.id).sort()).toEqual(r2.hits.map((h) => h.doc.id).sort())
    })

    it('phrase search with hyphenated text is unchanged (uses separate code path)', async () => {
      const result = await hyphenEngine.search('"full stack"')
      for (const hit of result.hits) {
        const text = (hit.doc.title + ' ' + hit.doc.body).toLowerCase()
        expect(text).toContain('full stack')
      }
    })

    it('phrase "React.js" finds docs containing verbatim substring React.js', async () => {
      const result = await hyphenEngine.search('"React.js"')
      expect(result.total).toBeGreaterThanOrEqual(1)
      for (const hit of result.hits) {
        const text = (hit.doc.title + ' ' + hit.doc.body).toLowerCase()
        expect(text).toContain('react.js')
      }
    })

    it('wildcard react* is unaffected — still returns results', async () => {
      const result = await hyphenEngine.search('react*')
      expect(result.total).toBeGreaterThanOrEqual(1)
    })
  })

  // ── clear ──────────────────────────────────────────────────────────────────

  describe('clear()', () => {
    it('indexSize becomes 0 after clear()', async () => {
      await engine.clear()
      const result = await engine.search('typescript')
      expect(result.metadata.indexSize).toBe(0)
    })

    it('search after clear returns empty result', async () => {
      await engine.clear()
      const result = await engine.search('typescript')
      expect(result.hits).toEqual([])
      expect(result.total).toBe(0)
    })
  })
})
