import { describe, it, expect, beforeEach } from 'vitest'
import type { ISearchEngine, SearchRequest } from '../interfaces.js'

/**
 * Fixture data passed to runEngineContractTests.
 * The caller controls what docs and query to use — making the harness engine-agnostic.
 */
export interface ContractFixtures<T extends object> {
  /** At least 1 document to index. */
  docs: T[]
  /**
   * A SearchRequest that is expected to match at least 1 doc from `docs`.
   * The engine under test MUST return hits for this query after indexing.
   */
  matchingQuery: SearchRequest
}

/**
 * Shared contract test suite for ALL ISearchEngine<T> implementations.
 *
 * Call this from each engine package's `*.contract.test.ts` file.
 * Every stream engine (Keyword, Scan, Agent) MUST pass all 10 contracts.
 *
 * Contracts enforced (per CTX-11):
 * - C-01: search on empty index → hits:[], total:0
 * - C-02: index(docs) then search → at least 1 hit
 * - C-03: clear() then search → hits:[], total:0
 * - C-04: all hit.score >= 0
 * - C-05: metadata.took >= 0
 * - C-06: total >= hits.length
 * - C-07: metadata.stream ∈ {1, 2, 3}
 * - C-08: result.pagination has a valid type discriminant ('offset' | 'cursor')
 * - C-09: each hit.doc is defined (not null/undefined)
 * - C-10: re-indexing the same docs is idempotent (total unchanged)
 *
 * @example
 * ```typescript
 * // packages/keyword/src/__tests__/KeywordEngine.contract.test.ts
 * import { runEngineContractTests } from '../../../core/src/__tests__/contractTests.js'
 * import { KeywordEngine } from '../KeywordEngine.js'
 *
 * runEngineContractTests('KeywordEngine', () => new KeywordEngine(schema, adapter), {
 *   docs: [{ id: '1', title: 'Hello World' }],
 *   matchingQuery: 'hello',
 * })
 * ```
 */
export function runEngineContractTests<T extends object>(
  suiteName: string,
  createEngine: () => ISearchEngine<T>,
  fixtures: ContractFixtures<T>,
): void {
  describe(`[Contract] ${suiteName}`, () => {
    let engine: ISearchEngine<T>

    beforeEach(() => {
      engine = createEngine()
    })

    it('C-01: search on empty index returns hits:[], total:0', async () => {
      const result = await engine.search(fixtures.matchingQuery)
      expect(result.hits).toEqual([])
      expect(result.total).toBe(0)
    })

    it('C-02: index(docs) then search returns at least 1 hit', async () => {
      await engine.index(fixtures.docs)
      const result = await engine.search(fixtures.matchingQuery)
      expect(result.hits.length).toBeGreaterThanOrEqual(1)
    })

    it('C-03: clear() empties the engine — search returns hits:[], total:0', async () => {
      await engine.index(fixtures.docs)
      await engine.clear()
      const result = await engine.search(fixtures.matchingQuery)
      expect(result.hits).toEqual([])
      expect(result.total).toBe(0)
    })

    it('C-04: all hit.score values are >= 0', async () => {
      await engine.index(fixtures.docs)
      const result = await engine.search(fixtures.matchingQuery)
      for (const hit of result.hits) {
        expect(hit.score).toBeGreaterThanOrEqual(0)
      }
    })

    it('C-05: result.metadata.took is >= 0', async () => {
      await engine.index(fixtures.docs)
      const result = await engine.search(fixtures.matchingQuery)
      expect(result.metadata.took).toBeGreaterThanOrEqual(0)
    })

    it('C-06: result.total >= result.hits.length', async () => {
      await engine.index(fixtures.docs)
      const result = await engine.search(fixtures.matchingQuery)
      expect(result.total).toBeGreaterThanOrEqual(result.hits.length)
    })

    it('C-07: result.metadata.stream is 1, 2, or 3', async () => {
      await engine.index(fixtures.docs)
      const result = await engine.search(fixtures.matchingQuery)
      expect(([1, 2, 3] as const).includes(result.metadata.stream as 1 | 2 | 3)).toBe(true)
    })

    it('C-08: result.pagination has a valid type discriminant', async () => {
      await engine.index(fixtures.docs)
      const result = await engine.search(fixtures.matchingQuery)
      expect(result.pagination).toBeDefined()
      expect(['offset', 'cursor']).toContain(result.pagination.type)
    })

    it('C-09: each hit.doc is defined (not null or undefined)', async () => {
      await engine.index(fixtures.docs)
      const result = await engine.search(fixtures.matchingQuery)
      for (const hit of result.hits) {
        expect(hit.doc).toBeDefined()
      }
    })

    it('C-10: re-indexing the same docs is idempotent (no duplicate entries)', async () => {
      await engine.index(fixtures.docs)
      const before = await engine.search(fixtures.matchingQuery)
      await engine.index(fixtures.docs)
      const after = await engine.search(fixtures.matchingQuery)
      expect(after.total).toBe(before.total)
    })
  })
}
