// @kevinsearch/agent — Phase 3 public API surface

// ── Providers ──────────────────────────────────────────────
export { OllamaProvider } from './providers/OllamaProvider.js'
export type { OllamaProviderOptions } from './providers/OllamaProvider.js'

export { TransformersJSProvider } from './providers/TransformersJSProvider.js'
export type { TransformersJSProviderOptions } from './providers/TransformersJSProvider.js'

// ── Safeguards ─────────────────────────────────────────────
export { RateLimiter } from './providers/safeguards/RateLimiter.js'
export type { RateLimiterOptions } from './providers/safeguards/RateLimiter.js'

export { ResponseCache } from './providers/safeguards/ResponseCache.js'
export type { ResponseCacheOptions } from './providers/safeguards/ResponseCache.js'

export { FallbackChain } from './providers/safeguards/FallbackChain.js'

// ── Vector ─────────────────────────────────────────────────
export { EmbeddingGenerator } from './vector/EmbeddingGenerator.js'
export type { EmbeddingGeneratorOptions } from './vector/EmbeddingGenerator.js'

export { VectorStore } from './vector/VectorStore.js'
export type { VectorSearchResult } from './vector/VectorStore.js'

export { HybridScorer } from './vector/HybridScorer.js'
export type { HybridScorerOptions } from './vector/HybridScorer.js'

// ── Engine ─────────────────────────────────────────────────
export { AgentEngine } from './engine/AgentEngine.js'
export type { AgentEngineOptions } from './engine/AgentEngine.js'
export { QueryClassifier } from './understanding/QueryClassifier.js'
export { IntentDetector } from './understanding/IntentDetector.js'
export { EntityExtractor } from './understanding/EntityExtractor.js'
export { LanguageDetector } from './understanding/LanguageDetector.js'
export { LLMRewriter } from './understanding/LLMRewriter.js'
export { TaskDecomposer } from './understanding/TaskDecomposer.js'
export type { SubTask } from './understanding/TaskDecomposer.js'
