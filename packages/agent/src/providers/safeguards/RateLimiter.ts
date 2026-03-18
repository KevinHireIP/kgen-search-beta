/**
 * RateLimiter — Token Bucket algorithm.
 *
 * Tokens refill continuously at a rate of `capacity` tokens per `windowMs`.
 * Each call to `consume()` deducts tokens; if the bucket is empty, a
 * `SearchError('RATE_LIMIT_EXCEEDED')` is thrown.
 *
 * Default: 100 requests / 60 000 ms (100 req/min).
 *
 * Thread-safety: single-process, synchronous — safe for Node.js single-threaded use.
 *
 * @module @kevinsearch/agent
 */

import { SearchError } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────

export interface RateLimiterOptions {
  /** Maximum number of tokens (= max burst size). Default: 100. */
  capacity?: number
  /** Time window in ms over which the bucket fully refills. Default: 60 000. */
  windowMs?: number
}

// ─────────────────────────────────────────────────────────────
// RateLimiter
// ─────────────────────────────────────────────────────────────

export class RateLimiter {
  readonly capacity: number
  readonly windowMs: number

  /** Current token count (float). */
  private tokens: number
  /** Timestamp of last refill calculation (ms). */
  private lastRefill: number

  constructor(options?: RateLimiterOptions) {
    this.capacity = options?.capacity ?? 100
    this.windowMs = options?.windowMs ?? 60_000
    this.tokens = this.capacity
    this.lastRefill = Date.now()
  }

  // ─────────────────────────────────────────────────────────
  // Private
  // ─────────────────────────────────────────────────────────

  /**
   * Adds tokens proportional to elapsed time since the last refill.
   * Caps at `capacity` (bucket cannot overflow).
   */
  private refill(): void {
    const now = Date.now()
    const elapsed = now - this.lastRefill
    const tokensToAdd = (elapsed / this.windowMs) * this.capacity
    this.tokens = Math.min(this.capacity, this.tokens + tokensToAdd)
    this.lastRefill = now
  }

  // ─────────────────────────────────────────────────────────
  // Public
  // ─────────────────────────────────────────────────────────

  /**
   * Deduct `tokens` from the bucket.
   *
   * @param tokens - Number of tokens to consume (default 1).
   * @throws `SearchError` with code `'RATE_LIMIT_EXCEEDED'` when the bucket is empty.
   */
  consume(tokens = 1): void {
    this.refill()
    if (this.tokens < tokens) {
      throw new SearchError(
        `Rate limit exceeded. Available: ${Math.floor(this.tokens)}, requested: ${tokens}`,
        'RATE_LIMIT_EXCEEDED',
        { available: Math.floor(this.tokens), requested: tokens },
      )
    }
    this.tokens -= tokens
  }

  /** Remaining token count (floored to integer for readability). */
  get available(): number {
    return Math.floor(this.tokens)
  }
}
