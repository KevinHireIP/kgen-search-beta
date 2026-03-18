/**
 * @kevinsearch Playground — HTTP Server (Consumer App Layer)
 *
 * Demonstrates Phase 2 wiring of @kevinsearch library packages
 * into a real Express server with:
 *   - SQLiteAdapter for persistent raw CV storage (Phase 2: P2.2)
 *   - Snapshot-based cold-start optimisation (Phase 2: P2.1)
 *   - /api/health endpoint (Phase 2: P2.3)
 *   - In-memory rate limiting on /api/search (Phase 2: P2.5)
 *
 * ⚠️  This file is CONSUMER wiring ONLY.
 *     No library logic lives here — all core algorithms are in packages/*.
 *
 * Start:  pnpm start:server
 * Port:   3001 (Vite dev UI stays on 5173)
 */

import express from 'express'
import { existsSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { KeywordEngine } from '@kevinsearch/keyword'
import { ScanEngine } from '@kevinsearch/scan'
import { SQLiteAdapter } from '@kevinsearch/adapter-sqlite'
import { CV_SCHEMA, indexedCVs } from './data/schema.js'
import type { IndexedCV } from './data/schema.js'
import type { FilterClause } from '@kevinsearch/core'

const __dirname = dirname(fileURLToPath(import.meta.url))

// ─── Paths ────────────────────────────────────────────────────────────────────

const DATA_DIR    = join(__dirname, '..', 'data')
const DB_PATH     = join(DATA_DIR, 'playground-cvs.db')
const SNAP_PATH   = join(DATA_DIR, 'keyword-snapshot.ndjson')

// Ensure data/ dir exists
mkdirSync(DATA_DIR, { recursive: true })

// ─── Engine state ─────────────────────────────────────────────────────────────

type EngineStatus = 'warming_up' | 'ready' | 'error'

let engineStatus: EngineStatus = 'warming_up'
let warmingError: string | null = null

// SQLiteAdapter backs both KeywordEngine (raw doc cache) and ScanEngine (cursor streaming)
const adapter = new SQLiteAdapter<IndexedCV>(DB_PATH)

// ─── HR Recency Decay Preset (FIX C4) ────────────────────────────────────────
//
// Formula:  boostedScore = baseScore × e^(−λ × daysOld)
// Target:   CV 6 months (180 days) retains ≥ 80% of its BM25 score.
// Solve:    0.80 = e^(−λ × 180)  →  λ = ln(1/0.80) / 180 = ln(1.25) / 180
// λ ≈ 0.001240   (default λ=0.05 drops a 30-day CV to 22% — far too harsh for HR)
//
// Multiplier table:
//   0 days → 100%   30 days →  96%   90 days  →  89%
//   180 days → 80%  365 days →  64%  730 days  →  40%
const HR_DECAY_LAMBDA = Math.log(1.25) / 180  // ≈ 0.001240

const keyword = new KeywordEngine<IndexedCV>(CV_SCHEMA, adapter, {
  facetFields: ['industry', 'status'],
  recencyField:  'joinedDate',      // IndexedCV uses 'joinedDate', not default 'createdAt'
  recencyLambda: HR_DECAY_LAMBDA,
})
const scan = new ScanEngine<IndexedCV>(adapter)

// ─── Boot sequence ────────────────────────────────────────────────────────────

async function boot(): Promise<void> {
  try {
    if (existsSync(SNAP_PATH)) {
      console.log('[boot] Snapshot found — loading index…')
      // TODO (Phase 4): When Stemmer is enabled, bump SNAPSHOT_VERSION to 2.
      // If loadSnapshot() throws a version mismatch, auto-delete old snapshot
      // and fall through to the index+save path below.
      try {
        await keyword.loadSnapshot(SNAP_PATH)
        console.log(`[boot] ✅ Snapshot loaded (${indexedCVs.length} docs indexed from snapshot)`)
        engineStatus = 'ready'
        return
      } catch (snapErr) {
        // Version mismatch or corruption → fall through to full re-index
        console.warn('[boot] ⚠️  Snapshot load failed, rebuilding from SQLite:', (snapErr as Error).message)
      }
    }

    // First boot OR snapshot invalid: seed SQLite then build index
    console.log('[boot] No valid snapshot — seeding SQLite and building index…')
    await adapter.insert(indexedCVs)
    await keyword.index(indexedCVs)
    await keyword.saveSnapshot(SNAP_PATH)
    console.log(`[boot] ✅ Index built and snapshot saved (${indexedCVs.length} docs)`)
    engineStatus = 'ready'
  } catch (err) {
    engineStatus = 'error'
    warmingError = (err as Error).message
    console.error('[boot] ❌ Fatal boot error:', warmingError)
  }
}

// ─── Rate limiter (in-memory, per-IP) ─────────────────────────────────────────
// NOTE: This is a simple dev-only rate limiter. For production, use a Redis-backed
// sliding window (e.g. rate-limiter-flexible) to survive server restarts.

const RATE_WINDOW_MS   = 60_000    //  1 minute window
const RATE_MAX_CALLS   = 30        //  max 30 requests per IP per minute

const ipHits = new Map<string, { count: number; windowStart: number }>()

function isRateLimited(ip: string): boolean {
  const now = Date.now()
  const rec = ipHits.get(ip)
  if (!rec || now - rec.windowStart > RATE_WINDOW_MS) {
    ipHits.set(ip, { count: 1, windowStart: now })
    return false
  }
  rec.count++
  return rec.count > RATE_MAX_CALLS
}

// Simple cleanup every 5 minutes to prevent ipHits growing unbounded
setInterval(() => {
  const cutoff = Date.now() - RATE_WINDOW_MS
  for (const [ip, rec] of ipHits) {
    if (rec.windowStart < cutoff) ipHits.delete(ip)
  }
}, 5 * 60_000)

// ─── Express app ──────────────────────────────────────────────────────────────

const app = express()
app.use(express.json())

// CORS for Vite dev UI (port 5173)
app.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', 'http://localhost:5173')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  next()
})

// ── GET /api/health ───────────────────────────────────────────────────────────

app.get('/api/health', (_req, res) => {
  res.json({
    status: engineStatus,
    indexedDocs: indexedCVs.length,
    memUsageMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
    ...(warmingError ? { error: warmingError } : {}),
  })
})

// ── POST /api/search (keyword) ────────────────────────────────────────────────

app.post('/api/search', async (req, res) => {
  const ip = req.ip ?? 'unknown'

  if (isRateLimited(ip)) {
    res.status(429).json({ error: 'Rate limit exceeded. Max 30 requests/min.' })
    return
  }

  if (engineStatus !== 'ready') {
    res.status(503).json({ error: 'Engine is warming up. Retry in a moment.', status: engineStatus })
    return
  }

  const { q, page, size, filters } = req.body as { q?: unknown; page?: unknown; size?: unknown; filters?: unknown }

  if (typeof q !== 'string' || q.trim() === '') {
    res.status(400).json({ error: 'Query param "q" (string) is required.' })
    return
  }

  const pageNum = typeof page === 'number' ? page : 0
  const sizeNum = typeof size === 'number' ? Math.min(size, 100) : 20
  const filtersArr = Array.isArray(filters) && filters.length > 0 ? (filters as FilterClause[]) : undefined

  try {
    const result = await keyword.search({
      raw: q,
      ...(filtersArr ? { filters: filtersArr } : {}),
      pagination: { type: 'offset', page: pageNum, size: sizeNum },
      options: { highlight: true },
    })
    res.json(result)
  } catch (err) {
    res.status(500).json({ error: (err as Error).message })
  }
})

// ── POST /api/scan (filter/structural) ───────────────────────────────────────

app.post('/api/scan', async (req, res) => {
  const ip = req.ip ?? 'unknown'

  if (isRateLimited(ip)) {
    res.status(429).json({ error: 'Rate limit exceeded. Max 30 requests/min.' })
    return
  }

  if (engineStatus !== 'ready') {
    res.status(503).json({ error: 'Engine is warming up.', status: engineStatus })
    return
  }

  const body = req.body as Record<string, unknown>

  try {
    const result = await scan.search({
      raw: typeof body['q'] === 'string' ? body['q'] : '',
      filters: Array.isArray(body['filters']) ? body['filters'] : [],
      pagination: {
        type: 'offset',
        page: typeof body['page'] === 'number' ? body['page'] : 0,
        size: typeof body['size'] === 'number' ? Math.min(body['size'] as number, 100) : 50,
      },
    })
    res.json(result)
  } catch (err) {
    res.status(500).json({ error: (err as Error).message })
  }
})

// ─── Start ────────────────────────────────────────────────────────────────────

const PORT = 3001
const server = app.listen(PORT, () => {
  console.log(`\n╔══════════════════════════════════════════════════════╗`)
  console.log(`║  @kevinsearch Playground Server — http://localhost:${PORT}  ║`)
  console.log(`╚══════════════════════════════════════════════════════╝`)
  console.log(`  Health:  GET  http://localhost:${PORT}/api/health`)
  console.log(`  Search:  POST http://localhost:${PORT}/api/search  { "q": "react" }`)
  console.log(`  Scan:    POST http://localhost:${PORT}/api/scan    { "filters": [...] }`)
  console.log(`  UI:      http://localhost:5173  (run: pnpm dev:ui)\n`)
})

// ─── Graceful shutdown ────────────────────────────────────────────────────────
//
// Docker / K8s risk: SIGTERM may arrive mid-request or during snapshot save.
//   Mitigation 1 — server.close() stops accepting NEW connections instantly.
//   Mitigation 2 — MAX_SHUTDOWN_MS hard-exit prevents zombie processes.
//   Mitigation 3 — snapshot-save failure is non-fatal: next boot re-indexes.
//
// K8s: set  terminationGracePeriodSeconds  ≥  MAX_SHUTDOWN_MS / 1000  +  2
//   e.g.  spec.template.spec.terminationGracePeriodSeconds: 15
//
// concurrently: SIGINT from `pnpm dev` propagates to both child processes;
//   this handler fires, saves snapshot, then exits cleanly.
const MAX_SHUTDOWN_MS = 10_000  // 10 s — hard-exit budget

async function shutdown(signal: string): Promise<void> {
  console.log(`\n[shutdown] ${signal} received — stopping server…`)

  // Step 1: stop accepting new HTTP requests
  server.close(() => { console.log('[shutdown] HTTP server drained.') })

  // Step 2: arm hard-exit timer (non-blocking — won't hold the event loop open)
  const forceExit = setTimeout(() => {
    console.warn('[shutdown] ⚠️  Timeout — forcing exit without snapshot save')
    process.exit(1)
  }, MAX_SHUTDOWN_MS)
  forceExit.unref()

  // Step 3: persist index so next cold-start skips full re-indexing
  try {
    if (engineStatus === 'ready') {
      console.log('[shutdown] Saving snapshot…')
      await keyword.saveSnapshot(SNAP_PATH)
      console.log('[shutdown] ✅ Snapshot saved.')
    }
  } catch (err) {
    console.error('[shutdown] ⚠️  Snapshot save failed (next boot will re-index):', (err as Error).message)
  }

  clearTimeout(forceExit)
  console.log('[shutdown] Server closed.')
  process.exit(0)
}

process.on('SIGTERM', () => { void shutdown('SIGTERM') })
process.on('SIGINT',  () => { void shutdown('SIGINT') })

// Run boot sequence after server is listening
boot()
