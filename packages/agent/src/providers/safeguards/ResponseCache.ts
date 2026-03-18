/**
 * ResponseCache — In-memory prompt-response cache.
 *
 * Cache key = SHA-256( model + ":" + prompt ).
 * Each entry has a TTL (default 5 minutes). Expired entries are evicted on read.
 *
 * Design: pure in-memory Map — no external dependencies, zero cost (P1).
 *
 * @module @kevinsearch/agent
 */

// ─────────────────────────────────────────────────────────────
// Config + internal types
// ─────────────────────────────────────────────────────────────

export interface ResponseCacheOptions {
  /** Time-to-live in ms. Default: 300 000 (5 minutes). */
  ttlMs?: number
  /** Maximum number of entries before the cache is cleared. Default: 1000. */
  maxEntries?: number
}

interface CacheEntry {
  value: string
  expiresAt: number
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

/**
 * Produces a deterministic hash for a (model, prompt) pair.
 *
 * Uses FNV-1a 32-bit — zero external dependencies, runs in both browser and Node.js.
 * Collision resistance is sufficient for an ephemeral in-memory cache key.
 * Source: Fowler-Noll-Vo hash function (public domain) — http://www.isthe.com/chongo/tech/comp/fnv/
 */
function hashKey(model: string, prompt: string): string {
  const s = `${model}:${prompt}`
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

// ─────────────────────────────────────────────────────────────
// ResponseCache
// ─────────────────────────────────────────────────────────────

export class ResponseCache {
  readonly ttlMs: number
  readonly maxEntries: number
  private readonly store = new Map<string, CacheEntry>()

  constructor(options?: ResponseCacheOptions) {
    this.ttlMs = options?.ttlMs ?? 5 * 60_000
    this.maxEntries = options?.maxEntries ?? 1_000
  }

  // ─────────────────────────────────────────────────────────
  // Public
  // ─────────────────────────────────────────────────────────

  /**
   * Retrieve a cached response.
   *
   * @returns The cached string, or `undefined` on miss or expiry.
   */
  get(prompt: string, model: string): string | undefined {
    const key = hashKey(model, prompt)
    const entry = this.store.get(key)
    if (entry === undefined) return undefined
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key)
      return undefined
    }
    return entry.value
  }

  /**
   * Store a response in the cache.
   * Overwrites any existing entry for the same (prompt, model) pair.
   */
  set(prompt: string, model: string, value: string): void {
    if (this.store.size >= this.maxEntries) {
      this.store.clear()
    }
    const key = hashKey(model, prompt)
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs })
  }

  /** Remove all entries from the cache. */
  clear(): void {
    this.store.clear()
  }

  /** Number of entries currently in the cache (including potentially expired ones). */
  get size(): number {
    return this.store.size
  }
}
