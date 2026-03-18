/**
 * AgentEngine — unit tests
 *
 * Strategy: all sub-engines and AI components are manual mocks (plain objects
 * implementing the necessary interface shape). No module-level vi.mock() needed —
 * all behaviour is controlled via .mockResolvedValue() / .mockRejectedValue().
 *
 * Critical case tested explicitly (per spec):
 *   "VectorStore throws → AgentEngine still returns KeywordEngine result"
 *
 * Note: test strings do NOT use triple-backtick code fences containing 'json'
 * (constraint: avoid triggering third-party UI parser issues).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type {
  ISearchEngine,
  IResult,
  SearchRequest,
  Hit,
  Pagination,
} from '@kevinsearch/core'
import { AgentEngine } from '../AgentEngine.js'
import type { AgentEngineOptions } from '../AgentEngine.js'
import type { RouteDecision, IntentType } from '../../interfaces/types.js'
import type { SubTask } from '../../understanding/TaskDecomposer.js'
import type { VectorSearchResult } from '../../vector/VectorStore.js'

// ─────────────────────────────────────────────────────────────
// Test document type
// ─────────────────────────────────────────────────────────────

type Doc = { id: string; title: string }

// ─────────────────────────────────────────────────────────────
// Factories
// ─────────────────────────────────────────────────────────────

function makeDoc(id: string, title = `Doc ${id}`): Doc {
  return { id, title }
}

function makeHit(doc: Doc, score = 1): Hit<Doc> {
  return { doc, score }
}

function makePagination(): Pagination {
  return { type: 'offset', page: 0, size: 20 }
}

function makeResult(docs: Doc[], stream: 1 | 2 | 3 = 1): IResult<Doc> {
  return {
    hits: docs.map((d) => makeHit(d)),
    total: docs.length,
    pagination: makePagination(),
    metadata: { stream, took: 0 },
  }
}

function makeDecision(intent: IntentType): RouteDecision {
  return {
    intent,
    primaryRoute: 'keyword',
    confidence: 1.0,
    language: 'en',
    entities: [],
    shouldUseEmbedding: false,
    shouldUseLLM: false,
    estimatedCost: 'free',
  }
}

// ─────────────────────────────────────────────────────────────
// Mock builders
// ─────────────────────────────────────────────────────────────

function makeEngine(result: () => IResult<Doc>): ISearchEngine<Doc> {
  return {
    index: vi.fn().mockResolvedValue(undefined),
    search: vi.fn().mockImplementation(() => Promise.resolve(result())),
    clear: vi.fn().mockResolvedValue(undefined),
  }
}

function makeClassifier(intent: IntentType): { classify: ReturnType<typeof vi.fn> } {
  return {
    classify: vi.fn().mockResolvedValue(makeDecision(intent)),
  }
}

function makeRewriter(variants: string[]): { rewrite: ReturnType<typeof vi.fn> } {
  return {
    rewrite: vi.fn().mockResolvedValue(variants),
  }
}

function makeDecomposer(tasks: SubTask[]): { decompose: ReturnType<typeof vi.fn> } {
  return {
    decompose: vi.fn().mockResolvedValue(tasks),
  }
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

function idExtractor(doc: Doc): string {
  return doc.id
}

function baseOpts(
  keywordResult: IResult<Doc> = makeResult([makeDoc('k1')]),
  scanResult: IResult<Doc> = makeResult([makeDoc('s1')]),
): AgentEngineOptions<Doc> {
  return {
    keywordEngine: makeEngine(() => keywordResult),
    scanEngine: makeEngine(() => scanResult),
    idExtractor,
  }
}

// ─────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────

describe('AgentEngine', () => {
  // ───────────────────────────────────────────────────────────
  // Default routing (no classifier)
  // ───────────────────────────────────────────────────────────

  describe('default routing — no classifier', () => {
    it('routes to keywordEngine when no classifier is provided', async () => {
      const kwDoc = makeDoc('k1', 'keyword result')
      const engine = new AgentEngine(baseOpts(makeResult([kwDoc])))

      const result = await engine.search('hello')

      expect(result.hits[0]?.doc).toEqual(kwDoc)
    })

    it('returns metadata.stream = 3 always', async () => {
      const engine = new AgentEngine(baseOpts())
      const result = await engine.search('any query')
      expect(result.metadata.stream).toBe(3)
    })

    it('sets metadata.took to a non-negative number', async () => {
      const engine = new AgentEngine(baseOpts())
      const result = await engine.search('hello')
      expect(result.metadata.took).toBeGreaterThanOrEqual(0)
    })

    it('accepts a full SearchRequest object (not just string)', async () => {
      const engine = new AgentEngine(baseOpts())
      const req: SearchRequest = {
        raw: 'hello',
        pagination: { type: 'offset', page: 0, size: 10 },
      }
      const result = await engine.search(req)
      expect(result.metadata.stream).toBe(3)
    })
  })

  // ───────────────────────────────────────────────────────────
  // Keyword routing
  // ───────────────────────────────────────────────────────────

  describe("intent = 'keyword'", () => {
    it('delegates to keywordEngine', async () => {
      const kwDoc = makeDoc('k1')
      const opts = baseOpts(makeResult([kwDoc]))
      opts.classifier = makeClassifier('keyword') as never
      const engine = new AgentEngine(opts)

      const result = await engine.search('react')
      expect(result.hits[0]?.doc).toEqual(kwDoc)
    })

    it('expands via rewriter and deduplicates hits', async () => {
      const docA = makeDoc('a', 'A')
      const docB = makeDoc('b', 'B')
      const kwEngine = makeEngine(() => makeResult([docA, docB]))
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: kwEngine,
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('keyword') as never,
        rewriter: makeRewriter(['react developer', 'reactjs engineer']) as never,
      }
      const engine = new AgentEngine(opts)

      const result = await engine.search('react dev')

      // Both variants hit same docs — result must deduplicate
      const ids = result.hits.map((h) => h.doc.id)
      const uniqueIds = [...new Set(ids)]
      expect(ids).toEqual(uniqueIds)
    })

    it('rewriter is called with the raw query', async () => {
      const rewriter = makeRewriter(['q1'])
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: makeEngine(() => makeResult([])),
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('keyword') as never,
        rewriter: rewriter as never,
      }
      const engine = new AgentEngine(opts)

      await engine.search('my query')
      expect(rewriter.rewrite).toHaveBeenCalledWith('my query')
    })

    it("keeps highest-score entry when same doc appears across variants", async () => {
      const doc = makeDoc('x', 'X')
      // First variant returns doc with score 0.5, second with score 2.0
      const kwEngine: ISearchEngine<Doc> = {
        index: vi.fn().mockResolvedValue(undefined),
        clear: vi.fn().mockResolvedValue(undefined),
        search: vi.fn()
          .mockResolvedValueOnce({
            hits: [{ doc, score: 0.5 }],
            total: 1,
            pagination: makePagination(),
            metadata: { stream: 1, took: 0 },
          })
          .mockResolvedValueOnce({
            hits: [{ doc, score: 2.0 }],
            total: 1,
            pagination: makePagination(),
            metadata: { stream: 1, took: 0 },
          }),
      }
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: kwEngine,
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        rewriter: makeRewriter(['v1', 'v2']) as never,
      }
      const engine = new AgentEngine(opts)

      const result = await engine.search('x')
      expect(result.hits).toHaveLength(1)
      expect(result.hits[0]?.score).toBe(2.0)
    })
  })

  // ───────────────────────────────────────────────────────────
  // Unclear routing
  // ───────────────────────────────────────────────────────────

  describe("intent = 'unclear'", () => {
    it("routes 'unclear' to keywordEngine (same as keyword)", async () => {
      const kwDoc = makeDoc('k1')
      const opts = baseOpts(makeResult([kwDoc]))
      opts.classifier = makeClassifier('unclear') as never
      const engine = new AgentEngine(opts)

      const result = await engine.search('???')
      expect(result.hits[0]?.doc).toEqual(kwDoc)
    })
  })

  // ───────────────────────────────────────────────────────────
  // Scan routing
  // ───────────────────────────────────────────────────────────

  describe("intents 'scan' | 'filter' | 'temporal'", () => {
    it.each(['scan', 'filter', 'temporal'] as IntentType[])(
      "routes '%s' to scanEngine",
      async (intent) => {
        const scanDoc = makeDoc('s1', 'scan result')
        const opts: AgentEngineOptions<Doc> = {
          keywordEngine: makeEngine(() => makeResult([])),
          scanEngine: makeEngine(() => makeResult([scanDoc])),
          idExtractor,
          classifier: makeClassifier(intent) as never,
        }
        const engine = new AgentEngine(opts)

        const result = await engine.search('legacy query')
        expect(result.hits[0]?.doc).toEqual(scanDoc)
      },
    )
  })

  // ───────────────────────────────────────────────────────────
  // Semantic routing — full vector stack
  // ───────────────────────────────────────────────────────────

  describe("intent = 'semantic' — full vector stack", () => {
    function makeVectorStack(
      vecResults: VectorSearchResult[],
      kwResult: IResult<Doc>,
      mergedResult: IResult<Doc>,
    ) {
      const embeddingGenerator = {
        embed: vi.fn().mockResolvedValue([0.1, 0.2, 0.3]),
      }
      const vectorStore = {
        search: vi.fn().mockReturnValue(vecResults),
        insert: vi.fn(),
        clear: vi.fn(),
      }
      const hybridScorer = {
        mergeAndRank: vi.fn().mockReturnValue(mergedResult),
      }
      const kwEngine = makeEngine(() => kwResult)
      return { embeddingGenerator, vectorStore, hybridScorer, kwEngine }
    }

    it('calls embeddingGenerator.embed with the raw query', async () => {
      const doc1 = makeDoc('v1', 'vector doc')
      const { embeddingGenerator, vectorStore, hybridScorer, kwEngine } =
        makeVectorStack(
          [{ id: 'v1', score: 0.9 }],
          makeResult([doc1]),
          makeResult([doc1], 3),
        )
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: kwEngine,
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('semantic') as never,
        embeddingGenerator: embeddingGenerator as never,
        vectorStore: vectorStore as never,
        hybridScorer: hybridScorer as never,
      }
      const engine = new AgentEngine(opts)
      await engine.index([doc1]) // populate docMap

      await engine.search('semantic query')

      expect(embeddingGenerator.embed).toHaveBeenCalledWith('semantic query')
    })

    it('calls hybridScorer.mergeAndRank with keyword and vector results', async () => {
      const doc1 = makeDoc('v1', 'doc1')
      const mergedDoc = makeDoc('m1', 'merged')
      const { embeddingGenerator, vectorStore, hybridScorer, kwEngine } =
        makeVectorStack(
          [{ id: 'v1', score: 0.9 }],
          makeResult([doc1]),
          makeResult([mergedDoc], 3),
        )
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: kwEngine,
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('semantic') as never,
        embeddingGenerator: embeddingGenerator as never,
        vectorStore: vectorStore as never,
        hybridScorer: hybridScorer as never,
      }
      const engine = new AgentEngine(opts)
      await engine.index([doc1])

      const result = await engine.search('intent search')

      expect(hybridScorer.mergeAndRank).toHaveBeenCalled()
      expect(result.hits[0]?.doc).toEqual(mergedDoc)
    })

    it('falls back to keyword when vector stack is incomplete (no vectorStore)', async () => {
      const kwDoc = makeDoc('k1')
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: makeEngine(() => makeResult([kwDoc])),
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('semantic') as never,
        embeddingGenerator: { embed: vi.fn() } as never,
        // vectorStore intentionally absent
      }
      const engine = new AgentEngine(opts)

      const result = await engine.search('meaning')
      expect(result.hits[0]?.doc).toEqual(kwDoc)
    })
  })

  // ───────────────────────────────────────────────────────────
  // CRITICAL: VectorStore throws → fallback to keyword
  // ───────────────────────────────────────────────────────────

  describe("intent = 'semantic' — VectorStore throws → keyword fallback", () => {
    it('returns keyword result when vectorStore.search throws', async () => {
      const kwDoc = makeDoc('k1', 'keyword fallback doc')
      const embeddingGenerator = {
        embed: vi.fn().mockResolvedValue([0.1, 0.2]),
      }
      const vectorStore = {
        search: vi.fn().mockImplementation(() => {
          throw new Error('CUDA out of memory')
        }),
        insert: vi.fn(),
        clear: vi.fn(),
      }
      const hybridScorer = {
        mergeAndRank: vi.fn(),
      }
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: makeEngine(() => makeResult([kwDoc])),
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('semantic') as never,
        embeddingGenerator: embeddingGenerator as never,
        vectorStore: vectorStore as never,
        hybridScorer: hybridScorer as never,
      }
      const engine = new AgentEngine(opts)

      const result = await engine.search('semantic query')

      expect(result.hits[0]?.doc).toEqual(kwDoc)
      expect(hybridScorer.mergeAndRank).not.toHaveBeenCalled()
    })

    it('returns keyword result when embeddingGenerator.embed throws', async () => {
      const kwDoc = makeDoc('k1', 'fallback')
      const embeddingGenerator = {
        embed: vi.fn().mockRejectedValue(new Error('provider timeout')),
      }
      const vectorStore = {
        search: vi.fn(),
        clear: vi.fn(),
      }
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: makeEngine(() => makeResult([kwDoc])),
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('semantic') as never,
        embeddingGenerator: embeddingGenerator as never,
        vectorStore: vectorStore as never,
        hybridScorer: { mergeAndRank: vi.fn() } as never,
      }
      const engine = new AgentEngine(opts)

      const result = await engine.search('query')

      expect(result.hits[0]?.doc).toEqual(kwDoc)
      expect(vectorStore.search).not.toHaveBeenCalled()
    })

    it('metadata.stream is still 3 after vector fallback', async () => {
      const embeddingGenerator = { embed: vi.fn().mockRejectedValue(new Error('x')) }
      const vectorStore = { search: vi.fn(), clear: vi.fn() }
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: makeEngine(() => makeResult([makeDoc('k')])),
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('semantic') as never,
        embeddingGenerator: embeddingGenerator as never,
        vectorStore: vectorStore as never,
        hybridScorer: { mergeAndRank: vi.fn() } as never,
      }
      const engine = new AgentEngine(opts)
      const result = await engine.search('query')
      expect(result.metadata.stream).toBe(3)
    })
  })

  // ───────────────────────────────────────────────────────────
  // Aggregate routing
  // ───────────────────────────────────────────────────────────

  describe("intent = 'aggregate'", () => {
    it('decomposes and runs keyword search for each sub-task', async () => {
      const subTasks: SubTask[] = [
        { intent: 'semantic', query: 'senior engineers' },
        { intent: 'filter', query: 'location NYC' },
      ]
      const kwEngine: ISearchEngine<Doc> = {
        index: vi.fn().mockResolvedValue(undefined),
        clear: vi.fn().mockResolvedValue(undefined),
        search: vi.fn().mockResolvedValue(makeResult([makeDoc('k1')])),
      }
      const decomposer = makeDecomposer(subTasks)
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: kwEngine,
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('aggregate') as never,
        decomposer: decomposer as never,
      }
      const engine = new AgentEngine(opts)

      await engine.search('senior engineers in NYC')

      expect(decomposer.decompose).toHaveBeenCalledWith('senior engineers in NYC')
      // keywordEngine.search called once per sub-task
      expect(kwEngine.search).toHaveBeenCalledTimes(2)
    })

    it('merges sub-task results via hybridScorer when available', async () => {
      const subTasks: SubTask[] = [
        { intent: 'keyword', query: 'q1' },
        { intent: 'keyword', query: 'q2' },
      ]
      const merged = makeResult([makeDoc('merged')], 3)
      const hybridScorer = {
        mergeAndRank: vi.fn().mockReturnValue(merged),
      }
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: makeEngine(() => makeResult([makeDoc('k1')])),
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('aggregate') as never,
        decomposer: makeDecomposer(subTasks) as never,
        hybridScorer: hybridScorer as never,
      }
      const engine = new AgentEngine(opts)

      const result = await engine.search('complex question')

      expect(hybridScorer.mergeAndRank).toHaveBeenCalled()
      expect(result.hits[0]?.doc.id).toBe('merged')
    })

    it('falls back to keyword when no decomposer is provided', async () => {
      const kwDoc = makeDoc('k1')
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: makeEngine(() => makeResult([kwDoc])),
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('aggregate') as never,
        // decomposer intentionally absent
      }
      const engine = new AgentEngine(opts)

      const result = await engine.search('aggregate without decomposer')
      expect(result.hits[0]?.doc).toEqual(kwDoc)
    })
  })

  // ───────────────────────────────────────────────────────────
  // index() and clear()
  // ───────────────────────────────────────────────────────────

  describe('index() and clear()', () => {
    it('index() forwards docs to both keyword and scan engines', async () => {
      const kwEngine = makeEngine(() => makeResult([]))
      const scEngine = makeEngine(() => makeResult([]))
      const engine = new AgentEngine({
        keywordEngine: kwEngine,
        scanEngine: scEngine,
        idExtractor,
      })

      const docs = [makeDoc('1'), makeDoc('2')]
      await engine.index(docs)

      expect(kwEngine.index).toHaveBeenCalledWith(docs)
      expect(scEngine.index).toHaveBeenCalledWith(docs)
    })

    it('index() populates internal docMap used for vector reconstruction', async () => {
      const doc = makeDoc('v1', 'vector doc')
      const embeddingGenerator = { embed: vi.fn().mockResolvedValue([1, 0, 0]) }
      const vectorStore = {
        search: vi.fn().mockReturnValue([{ id: 'v1', score: 0.99 }] satisfies VectorSearchResult[]),
        clear: vi.fn(),
      }
      const mergedResult = makeResult([doc], 3)
      const hybridScorer = { mergeAndRank: vi.fn().mockReturnValue(mergedResult) }
      const opts: AgentEngineOptions<Doc> = {
        keywordEngine: makeEngine(() => makeResult([])),
        scanEngine: makeEngine(() => makeResult([])),
        idExtractor,
        classifier: makeClassifier('semantic') as never,
        embeddingGenerator: embeddingGenerator as never,
        vectorStore: vectorStore as never,
        hybridScorer: hybridScorer as never,
      }
      const engine = new AgentEngine(opts)

      await engine.index([doc])
      await engine.search('test')

      // hybridScorer received a vectorResult containing the actual doc (not undefined)
      const [kwResults, vecResults] = hybridScorer.mergeAndRank.mock.calls[0] as [IResult<Doc>[], IResult<Doc>[]]
      expect(vecResults[0]?.hits[0]?.doc).toEqual(doc)
    })

    it('clear() clears both engines and vectorStore', async () => {
      const kwEngine = makeEngine(() => makeResult([]))
      const scEngine = makeEngine(() => makeResult([]))
      const vectorStore = { search: vi.fn(), insert: vi.fn(), clear: vi.fn() }
      const engine = new AgentEngine({
        keywordEngine: kwEngine,
        scanEngine: scEngine,
        idExtractor,
        vectorStore: vectorStore as never,
      })

      await engine.clear()

      expect(kwEngine.clear).toHaveBeenCalled()
      expect(scEngine.clear).toHaveBeenCalled()
      expect(vectorStore.clear).toHaveBeenCalled()
    })
  })
})
