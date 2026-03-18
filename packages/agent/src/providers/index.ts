/**
 * @kevinsearch/agent — providers barrel.
 *
 * Re-exports all concrete providers and safeguard utilities.
 * Import from this barrel rather than deep paths:
 *
 * ```typescript
 * import { OllamaProvider, RateLimiter, FallbackChain } from '@kevinsearch/agent/providers'
 * ```
 */

// ── Providers ──────────────────────────────────────────────

export { OllamaProvider } from './OllamaProvider.js'
export type { OllamaProviderOptions } from './OllamaProvider.js'

export { TransformersJSProvider } from './TransformersJSProvider.js'
export type { TransformersJSProviderOptions } from './TransformersJSProvider.js'

// ── Safeguards ─────────────────────────────────────────────

export { RateLimiter } from './safeguards/RateLimiter.js'
export type { RateLimiterOptions } from './safeguards/RateLimiter.js'

export { ResponseCache } from './safeguards/ResponseCache.js'
export type { ResponseCacheOptions } from './safeguards/ResponseCache.js'

export { FallbackChain } from './safeguards/FallbackChain.js'
