/**
 * keyword-demo.ts — CLI Integration Gate (Stream 1)
 *
 * Demonstrates @kevinsearch/keyword + @kevinsearch/adapter-memory:
 * - Indexes 50 mock CVs through the BM25 inverted-index pipeline
 * - Runs 3 sample queries and prints structured results
 *
 * Run: pnpm start  (or: npx tsx src/keyword-demo.ts)
 */

import { KeywordEngine } from '@kevinsearch/keyword'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'
import type { MockCV } from './data/mockCVs.js'
import { CV_SCHEMA, indexedCVs } from './data/schema.js'
import type { IndexedCV } from './data/schema.js'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function hr(label: string) {
  console.log(`\n${'─'.repeat(55)}`)
  console.log(` ${label}`)
  console.log('─'.repeat(55))
}

function printHit(hit: { doc: MockCV; score: number }, rank: number) {
  const h = hit.doc
  console.log(
    `  ${rank}. [${h.location.padEnd(7)}] ${h.name.padEnd(22)} | ${h.title}`,
  )
  console.log(
    `     Skills: ${h.skills.slice(0, 4).join(', ')}  · ${h.experience}yr · $${h.salary.toLocaleString()}/mo  · score: ${hit.score.toFixed(3)}`,
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function run() {
  console.log('\n╔══════════════════════════════════════════════════════╗')
  console.log('║     @kevinsearch — Keyword Demo (Stream 1 · BM25)    ║')
  console.log('╚══════════════════════════════════════════════════════╝')

  const adapter = new InMemoryAdapter<IndexedCV>('id')
  const engine = new KeywordEngine<IndexedCV>(CV_SCHEMA, adapter, {
    idField: 'id',
    facetFields: ['location'],
    contextWindow: 60,
  })

  // ── 1. Index ────────────────────────────────────────────────
  const t0 = Date.now()
  await engine.index(indexedCVs)
  console.log(`\n✅ Indexed ${indexedCVs.length} CVs in ${Date.now() - t0}ms`)
  console.log(`   Facet fields: location`)

  // ── 2. Query: "React developer" ─────────────────────────────
  hr('Query 1: "React developer"')
  const r1 = await engine.search({
    raw: 'React developer',
    pagination: { type: 'offset', page: 0, size: 5 },
  })
  console.log(`\n  Hits: ${r1.hits.length} / ${r1.total} total · took ${r1.metadata.took}ms`)
  r1.hits.forEach((h, i) => printHit(h, i + 1))

  // ── 3. Query: "Python Django" ───────────────────────────────
  hr('Query 2: "Python Django"')
  const r2 = await engine.search({
    raw: 'Python Django',
    pagination: { type: 'offset', page: 0, size: 5 },
  })
  console.log(`\n  Hits: ${r2.hits.length} / ${r2.total} total · took ${r2.metadata.took}ms`)
  r2.hits.forEach((h, i) => printHit(h, i + 1))

  // ── 4. Query: "DevOps Kubernetes AWS" ───────────────────────
  hr('Query 3: "DevOps Kubernetes AWS"')
  const r3 = await engine.search({
    raw: 'DevOps Kubernetes AWS',
    pagination: { type: 'offset', page: 0, size: 5 },
  })
  console.log(`\n  Hits: ${r3.hits.length} / ${r3.total} total · took ${r3.metadata.took}ms`)
  r3.hits.forEach((h, i) => printHit(h, i + 1))

  // ── 5. Location facets ──────────────────────────────────────
  hr('Facets: distribution by location')
  const facets = r1.facets?.['location']
  if (facets) {
    facets.forEach((b) => console.log(`  ${String(b.value).padEnd(12)} : ${b.count} CVs`))
  } else {
    console.log('  (facets not returned for this query)')
  }

  // ── 6. Gate check ───────────────────────────────────────────
  const gate = r1.total > 0 && r2.total > 0 && r3.total > 0
  console.log(`\n${gate ? '✅' : '❌'} Integration gate: keyword-demo ${gate ? 'PASS' : 'FAIL'}`)
  if (!gate) process.exit(1)
}

run().catch((err: unknown) => {
  console.error('\n❌ keyword-demo error:', err)
  process.exit(1)
})
