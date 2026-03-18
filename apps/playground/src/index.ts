/**
 * @kevinsearch playground — developer sandbox, NOT published
 *
 * Runs all three integration demo scripts sequentially:
 *   1. keyword-demo  (Stream 1 — BM25 inverted index)
 *   2. scan-demo     (Stream 2 — live structural filter)
 *   3. agent-demo    (Stream 3 — AI intent + classifier)
 *
 * Usage:  pnpm start
 */

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))

const demos = [
  { name: 'keyword-demo.ts', file: 'keyword-demo.ts' },
  { name: 'scan-demo.ts', file: 'scan-demo.ts' },
  { name: 'agent-demo.ts', file: 'agent-demo.ts' },
] as const

type DemoFile = typeof demos[number]['file']

function runDemo(script: DemoFile): boolean {
  console.log(`\n${'═'.repeat(57)}`)
  console.log(` Running: ${script}`)
  console.log('═'.repeat(57))

  const result = spawnSync(
    'npx',
    ['tsx', join(__dirname, script)],
    { stdio: 'inherit', encoding: 'utf8' },
  )

  const ok = result.status === 0
  if (!ok) {
    console.error(`\n❌ ${script} exited with code ${result.status}`)
  }
  return ok
}

console.log('\n╔═══════════════════════════════════════════════════════╗')
console.log('║      @kevinsearch — Playground CLI Runner             ║')
console.log('╚═══════════════════════════════════════════════════════╝')

const demoResults = demos.map((d) => ({ name: d.name, ok: runDemo(d.file) }))

console.log(`\n${'═'.repeat(57)}`)
console.log(' Playground summary:')
demoResults.forEach(({ name, ok }) => console.log(`  ${ok ? '✅' : '❌'}  ${name}`))
const passed = demoResults.filter((r) => r.ok).length
console.log(`\n  ${passed}/${demos.length} demos passed`)
console.log('═'.repeat(57))

if (passed < demos.length) process.exit(1)
