/**
 * scan-demo.ts — CLI Integration Gate (Stream 2)
 *
 * Demonstrates @kevinsearch/scan + @kevinsearch/adapter-memory:
 * - Pattern/structural scanning of live data (no pre-indexing required)
 * - Shows FilterLeaf and FilterGroup (AND/OR) over 50 mock CVs
 *
 * Run: npx tsx src/scan-demo.ts
 */

import { ScanEngine } from '@kevinsearch/scan'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'
import { indexedCVs } from './data/schema.js'
import type { IndexedCV } from './data/schema.js'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function hr(label: string) {
  console.log(`\n${'─'.repeat(55)}`)
  console.log(` ${label}`)
  console.log('─'.repeat(55))
}

function printHit(doc: IndexedCV, rank: number) {
  console.log(
    `  ${String(rank).padStart(2)}. [${doc.location.padEnd(7)}] ${doc.name.padEnd(22)} | ${doc.title}`,
  )
  console.log(
    `      ${doc.experience}yr exp · $${doc.salary.toLocaleString()}/mo · ${doc.skills.slice(0, 3).join(', ')}`,
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function run() {
  console.log('\n╔══════════════════════════════════════════════════════╗')
  console.log('║   @kevinsearch — Scan Demo (Stream 2 · live filter)  ║')
  console.log('╚══════════════════════════════════════════════════════╝')

  const adapter = new InMemoryAdapter<IndexedCV>('id')
  // ScanEngine requires NO schema — it scans documents structurally at query time
  const engine = new ScanEngine<IndexedCV>(adapter)

  const t0 = Date.now()
  await engine.index(indexedCVs)
  console.log(`\n✅ Loaded ${indexedCVs.length} CVs in ${Date.now() - t0}ms  (no pre-indexing — Stream 2)`)

  // ── Demo 1: salary > 2000 ─────────────────────────────────
  hr('Demo 1: salary > 2000 USD/mo')
  const r1 = await engine.search({
    raw: '',
    filters: [{ type: 'leaf', field: 'salary', operator: 'gt', value: 2000 }],
    pagination: { type: 'offset', page: 0, size: 100 },
  })
  console.log(`\n  Matched: ${r1.hits.length} / ${r1.total} CVs  (took ${r1.metadata.took}ms)`)
  r1.hits.slice(0, 5).forEach((h, i) => printHit(h.doc, i + 1))
  if (r1.hits.length > 5) console.log(`  ... and ${r1.hits.length - 5} more`)

  // ── Demo 2: location eq 'Hà Nội' ─────────────────────────
  hr("Demo 2: location = 'Hà Nội'")
  const r2 = await engine.search({
    raw: '',
    filters: [{ type: 'leaf', field: 'location', operator: 'eq', value: 'Hà Nội' }],
    pagination: { type: 'offset', page: 0, size: 100 },
  })
  console.log(`\n  Matched: ${r2.hits.length} / ${r2.total} CVs  (took ${r2.metadata.took}ms)`)
  r2.hits.slice(0, 5).forEach((h, i) => printHit(h.doc, i + 1))
  if (r2.hits.length > 5) console.log(`  ... and ${r2.hits.length - 5} more`)

  // ── Demo 3: AND — salary > 2000 AND location = 'Hà Nội' ──
  hr("Demo 3: AND (salary > 2000 AND location = 'Hà Nội')")
  const r3 = await engine.search({
    raw: '',
    filters: [
      {
        type: 'and',
        children: [
          { type: 'leaf', field: 'salary', operator: 'gt', value: 2000 },
          { type: 'leaf', field: 'location', operator: 'eq', value: 'Hà Nội' },
        ],
      },
    ],
    pagination: { type: 'offset', page: 0, size: 100 },
  })
  console.log(`\n  Matched: ${r3.hits.length} / ${r3.total} CVs  (took ${r3.metadata.took}ms)`)
  r3.hits.forEach((h, i) => printHit(h.doc, i + 1))

  // ── Demo 4: OR — location eq 'Đà Nẵng' OR location eq 'Remote' ───
  hr("Demo 4: OR (location = 'Đà Nẵng' OR 'Remote')")
  const r4 = await engine.search({
    raw: '',
    filters: [
      {
        type: 'or',
        children: [
          { type: 'leaf', field: 'location', operator: 'eq', value: 'Đà Nẵng' },
          { type: 'leaf', field: 'location', operator: 'eq', value: 'Remote' },
        ],
      },
    ],
    pagination: { type: 'offset', page: 0, size: 100 },
  })
  console.log(`\n  Matched: ${r4.hits.length} / ${r4.total} CVs  (took ${r4.metadata.took}ms)`)
  r4.hits.forEach((h, i) => printHit(h.doc, i + 1))

  // ── Demo 5: range — experience 5–10 ──────────────────
  hr('Demo 5: experience >= 5 AND <= 10 (range)')
  const r5 = await engine.search({
    raw: '',
    filters: [
      {
        type: 'and',
        children: [
          { type: 'leaf', field: 'experience', operator: 'gte', value: 5 },
          { type: 'leaf', field: 'experience', operator: 'lte', value: 10 },
        ],
      },
    ],
    pagination: { type: 'offset', page: 0, size: 100 },
  })
  console.log(`\n  Matched: ${r5.hits.length} / ${r5.total} CVs  (took ${r5.metadata.took}ms)`)
  r5.hits.slice(0, 5).forEach((h, i) => printHit(h.doc, i + 1))
  if (r5.hits.length > 5) console.log(`  ... and ${r5.hits.length - 5} more`)

  // ── Gate check ─────────────────────────────────────────────
  const gate = r1.total > 0 && r2.total > 0 && r3.total > 0
  console.log(`\n${gate ? '✅' : '❌'} Integration gate: scan-demo ${gate ? 'PASS' : 'FAIL'}`)
  if (!gate) process.exit(1)
}

run().catch((err: unknown) => {
  console.error('\n❌ scan-demo error:', err)
  process.exit(1)
})
