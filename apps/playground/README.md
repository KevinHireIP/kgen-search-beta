# @kevinsearch Playground

> Interactive developer sandbox — runs all three search streams with a real Express API and SQLite database. Not published to npm.

---

## Start in One Command

```bash
# From the repo root:
pnpm dev
```

This runs `concurrently` with two processes:

| Process | Command | URL |
|---------|---------|-----|
| Express API server | `tsx src/server.ts` | `http://localhost:3001` |
| Vite SPA (React UI) | `vite` | `http://localhost:5173` |

The Vite dev server proxies all `/api/*` requests to `http://localhost:3001` — no CORS config needed in the browser.

---

## Data Flow

```
Browser (http://localhost:5173)
        │
        │  GET/POST /api/search
        │  GET      /api/health
        ▼
┌──────────────────────────────────────────────┐
│  Vite dev server  (port 5173)                │
│  proxy: /api → http://localhost:3001         │
└──────────────────────────────────────────────┘
        │  proxied request
        ▼
┌──────────────────────────────────────────────┐
│  Express API server  (port 3001)             │
│  src/server.ts                               │
│                                              │
│  POST /api/search ──► KeywordEngine          │
│  POST /api/scan   ──► ScanEngine             │
│  GET  /api/health ──► { status, indexSize }  │
└──────────────────────────────────────────────┘
        │
        ▼
┌────────────────────────────────┐  ┌────────────────────────────────┐
│  KeywordEngine (BM25)          │  │  ScanEngine (FilterClause)     │
│  In-memory inverted index      │  │  Cursor streaming, maxMatches  │
│  + NDJSON snapshot on disk     │  │  cap = 10,000                  │
└──────────────┬─────────────────┘  └──────────────┬─────────────────┘
               │                                   │
               └──────────────┬────────────────────┘
                              ▼
               ┌──────────────────────────┐
               │  SQLiteAdapter           │
               │  ./data/kgen.db          │
               │  (persistent raw store)  │
               └──────────────────────────┘
```

---

## Cold-Start Behaviour

On first run, the server:
1. Creates `./data/kgen.db` (SQLite)
2. Indexes 200 mock CVs into `KeywordEngine`
3. Saves an NDJSON snapshot (`./data/kgen.snap`) — warm restarts load from this file instead of re-indexing

The `/api/health` endpoint reports `status: 'warming_up'` during indexing, `status: 'ready'` after. The UI disables the search input until `ready`.

---

## Mock Data

The dataset lives in [src/data/mockCVs.ts](src/data/mockCVs.ts) — a TypeScript array of **200 CV records** across 10 industries.

```typescript
interface MockCV {
  id: string
  name: string          // Vietnamese names — good for phonetic matcher testing
  title: string         // e.g. 'React Developer', 'Data Engineer'
  industry: string      // IT | Marketing | Finance | Healthcare | ...
  salary: number        // 500–10,000 USD/month
  experience: number    // 0–25 years
  location: string      // Hanoi | HCMC | Da Nang | Remote | ...
  remote: boolean
  status: 'active' | 'pending' | 'hired'
  rating: number        // 1–5
  joinedDate: string    // ISO 8601 date string — used by RecencyBooster
  skills: string[]      // 5–8 technology keywords
  summary: string       // bilingual (EN + VI) for AI/keyword testing
}
```

To test with custom data: edit `mockCVs.ts` directly, then restart `pnpm dev`. The snapshot will be rebuilt automatically.

---

## API Endpoints

### `POST /api/search` — Keyword Search

```bash
curl -X POST http://localhost:3001/api/search \
  -H 'Content-Type: application/json' \
  -d '{ "query": "react developer", "page": 0, "size": 10 }'
```

### `POST /api/scan` — Structural Scan

```bash
curl -X POST http://localhost:3001/api/scan \
  -H 'Content-Type: application/json' \
  -d '{
    "filters": [
      { "type": "leaf", "field": "salary", "operator": "gte", "value": 2000 },
      { "type": "leaf", "field": "status", "operator": "eq",  "value": "active" }
    ],
    "page": 0,
    "size": 20
  }'
```

### `GET /api/health`

```bash
curl http://localhost:3001/api/health
# { "status": "ready", "indexSize": 200, "uptime": 42.3 }
```

---

## Rate Limiting

The server has a simple in-memory rate limiter: **30 requests/minute per IP**. It resets every minute. For production use, replace with a Redis-backed sliding window.

---

## Graceful Shutdown

`Ctrl+C` (SIGINT) or `SIGTERM` triggers:
1. `engine.saveSnapshot()` — persists current index to disk
2. 10-second budget, then hard exit

This means hot-reloads from `pnpm dev` are safe — the snapshot survives process restarts.

---

## Scripts

| Script | What it does |
|--------|--------------|
| `pnpm dev` | Run API + UI concurrently (recommended) |
| `pnpm dev:ui` | Vite only (port 5173), requires API already running |
| `pnpm start:server` | API only (port 3001) |
| `pnpm typecheck` | TypeScript check only |
