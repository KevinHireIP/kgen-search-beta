/**
 * agent-demo.ts — CLI Integration Gate (Stream 3)
 *
 * Demonstrates @kevinsearch/agent:
 * - QueryClassifier (always free — P1 compliant, no LLM needed)
 * - AgentEngine with keyword + scan sub-engines as backing stores
 * - OPTIONAL: LLMRewriter via Ollama if server is running at localhost:11434
 *
 * Run: npx tsx src/agent-demo.ts
 *
 * Prerequisites for full AI demo:
 *   ollama serve            # start local LLM server
 *   ollama pull llama3      # pull default model
 */

import { AgentEngine, QueryClassifier, OllamaProvider, LLMRewriter } from '@kevinsearch/agent'
import { KeywordEngine } from '@kevinsearch/keyword'
import { ScanEngine } from '@kevinsearch/scan'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'
import type { Hit } from '@kevinsearch/core'
import { CV_SCHEMA, indexedCVs } from './data/schema.js'
import type { IndexedCV } from './data/schema.js'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function hr(label: string) {
  console.log(`\n${'─'.repeat(55)}`)
  console.log(` ${label}`)
  console.log('─'.repeat(55))
}

function printHit(doc: IndexedCV, score: number, rank: number) {
  console.log(
    `  ${String(rank).padStart(2)}. [${doc.location.padEnd(7)}] ${doc.name.padEnd(22)} | ${doc.title}`,
  )
  console.log(
    `      score: ${score.toFixed(3)} · ${doc.experience}yr · $${doc.salary.toLocaleString()}/mo`,
  )
}

/** Returns true if Ollama is reachable at localhost:11434. Never throws. */
async function ollamaAvailable(): Promise<boolean> {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 2000)
    const res = await fetch('http://localhost:11434', { signal: controller.signal })
    clearTimeout(timeout)
    return res.ok || res.status < 500
  } catch {
    return false
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function run() {
  console.log('\n╔══════════════════════════════════════════════════════╗')
  console.log('║   @kevinsearch — Agent Demo (Stream 3 · AI intent)   ║')
  console.log('╚══════════════════════════════════════════════════════╝')

  // ── Build backing engines ──────────────────────────────────
  const kwAdapter = new InMemoryAdapter<IndexedCV>('id')
  const kwEngine = new KeywordEngine<IndexedCV>(CV_SCHEMA, kwAdapter, { idField: 'id' })
  await kwEngine.index(indexedCVs)

  const scAdapter = new InMemoryAdapter<IndexedCV>('id')
  const scEngine = new ScanEngine<IndexedCV>(scAdapter)
  await scEngine.index(indexedCVs)

  // ── Part 1: QueryClassifier (always free — no LLM) ─────────
  hr('Part 1: QueryClassifier (P1 — zero cost, no LLM)')
  const classifier = new QueryClassifier()

  const testQueries = [
    'React developer',
    'salary > 3000',
    'find senior engineers in Hà Nội with 5+ years',
    'tìm lập trình viên Python ở Hà Nội',
    'compare all fullstack vs backend candidates',
  ]

  for (const q of testQueries) {
    const decision = await classifier.classify(q)
    console.log(
      `  "${q}"\n    → intent: ${decision.intent} | route: ${decision.primaryRoute} | cost: ${decision.estimatedCost} | LLM: ${decision.shouldUseLLM}\n`,
    )
  }

  // ── Part 2: AgentEngine — minimal (no AI components) ──────
  hr('Part 2: AgentEngine — minimal (classifier only, P1 free)')

  const agentEngine = new AgentEngine<IndexedCV>({
    keywordEngine: kwEngine,
    scanEngine: scEngine,
    idExtractor: (doc: IndexedCV) => doc.id,
    classifier,
  })

  const r1 = await agentEngine.search({
    raw: 'React developer',
    pagination: { type: 'offset', page: 0, size: 5 },
  })
  console.log(`\n  Query: "React developer" (routed to: ${r1.metadata.stream ?? 3})`)
  console.log(`  Hits: ${r1.hits.length} / ${r1.total} total · took ${r1.metadata.took}ms`)
  r1.hits.forEach((h: Hit<IndexedCV>, i: number) => printHit(h.doc, h.score, i + 1))

  // ── Part 3: AgentEngine — with Ollama (opt-in) ────────────
  hr('Part 3: AgentEngine + LLMRewriter (Ollama — opt-in)')

  const hasOllama = await ollamaAvailable()
  if (!hasOllama) {
    console.log('\n  ℹ️  Ollama not running at localhost:11434 — skipping AI rewriter demo.')
    console.log('  To enable: `ollama serve` + `ollama pull llama3`')
    console.log('\n  ✅ P2 (Gradual Upgrade): AgentEngine works without Ollama — zero cost ✓')
  } else {
    console.log('\n  ✅ Ollama detected at localhost:11434')

    const llm = new OllamaProvider({ modelName: 'llama3' })
    const rewriter = new LLMRewriter(llm)

    const agentWithAI = new AgentEngine<IndexedCV>({
      keywordEngine: kwEngine,
      scanEngine: scEngine,
      idExtractor: (doc: IndexedCV) => doc.id,
      classifier,
      rewriter,
    })

    const queries = ['experienced TypeScript architect', 'lập trình viên backend giỏi']
    for (const q of queries) {
      const r = await agentWithAI.search({
        raw: q,
        pagination: { type: 'offset', page: 0, size: 3 },
      })
      console.log(`\n  Query: "${q}"`)
      console.log(`  Hits: ${r.hits.length} · took ${r.metadata.took}ms`)
      r.hits.forEach((h: Hit<IndexedCV>, i: number) => printHit(h.doc, h.score, i + 1))
    }
  }

  // ── Gate check ─────────────────────────────────────────────
  const gate = r1.total > 0
  console.log(`\n${gate ? '✅' : '❌'} Integration gate: agent-demo ${gate ? 'PASS' : 'FAIL'}`)
  if (!gate) process.exit(1)
}

run().catch((err: unknown) => {
  console.error('\n❌ agent-demo error:', err)
  process.exit(1)
})
