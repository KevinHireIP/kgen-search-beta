/**
 * Smoke test — validates that the contract harness itself works.
 *
 * Runs the full 10-contract suite against a minimal StubEngine whose
 * only job is to be spec-compliant. If these 10 tests pass, the harness
 * is wired correctly and ready for Phase 1 engines to consume.
 */
import type { ISearchEngine, IResult, SearchRequest, Pagination } from '../interfaces.js'
import { runEngineContractTests } from './contractTests.js'

// ── Stub doc type ─────────────────────────────────────────────

interface SmokeDoc {
  id: string
  title: string
}

// ── Minimal spec-compliant engine stub ────────────────────────
//
// NOT a production engine. Purpose: satisfy all ISearchEngine contracts
// so the harness can be validated in core's own test suite.

class StubEngine implements ISearchEngine<SmokeDoc> {
  private docs = new Map<string, SmokeDoc>()

  async index(docs: SmokeDoc[]): Promise<void> {
    // Idempotent: overwrite by id — satisfies C-10
    for (const doc of docs) {
      this.docs.set(doc.id, doc)
    }
  }

  async search(_req: SearchRequest): Promise<IResult<SmokeDoc>> {
    const pagination: Pagination = { type: 'offset', page: 0, size: 20 }
    const hits = Array.from(this.docs.values()).map((doc) => ({
      doc,
      score: 1, // >= 0 — satisfies C-04
    }))
    return {
      hits,
      total: hits.length,    // total === hits.length — satisfies C-06
      pagination,             // valid discriminant — satisfies C-08
      metadata: {
        stream: 1,            // ∈ {1,2,3} — satisfies C-07
        took: 0,              // >= 0 — satisfies C-05
      },
    }
  }

  async clear(): Promise<void> {
    this.docs.clear()
  }
}

// ── Run the harness ───────────────────────────────────────────

runEngineContractTests<SmokeDoc>(
  'StubEngine (contract harness smoke test)',
  () => new StubEngine(),
  {
    docs: [
      { id: '1', title: 'Hello World' },
      { id: '2', title: 'TypeScript Search' },
      { id: '3', title: 'Engineering Blog' },
    ],
    // StubEngine returns ALL docs regardless of query — C-02 is satisfied
    matchingQuery: 'hello',
  },
)
