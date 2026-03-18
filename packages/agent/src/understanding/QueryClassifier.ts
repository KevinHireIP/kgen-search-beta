/**
 * QueryClassifier — orchestrates language detection, intent detection, and entity extraction
 * to produce a `RouteDecision` that `AgentRouter` uses to dispatch a search query.
 *
 * This is the primary entry point for Subsystem A (Query Understanding).
 * No LLM calls are made here (P1 — zero cost for Stream 1/2 paths).
 *
 * Routing logic:
 * ┌──────────────┬────────────────┬───────────────┬──────────────────┬───────────────┐
 * │ IntentType   │ primaryRoute   │ estimatedCost  │ shouldUseEmbed.  │ shouldUseLLM  │
 * ├──────────────┼────────────────┼───────────────┼──────────────────┼───────────────┤
 * │ keyword      │ keyword        │ free           │ false            │ false         │
 * │ scan         │ scan           │ free           │ false            │ false         │
 * │ filter       │ scan           │ free           │ false            │ false         │
 * │ temporal     │ scan           │ free           │ false            │ false         │
 * │ semantic     │ vector         │ free           │ true             │ false         │
 * │ aggregate    │ agent          │ cheap          │ false            │ true          │
 * │ unclear      │ keyword        │ cheap          │ false            │ true          │
 * └──────────────┴────────────────┴───────────────┴──────────────────┴───────────────┘
 *
 * @module @kevinsearch/agent
 */

import type { RouteDecision } from '../interfaces/types.js'
import { EntityExtractor } from './EntityExtractor.js'
import { IntentDetector } from './IntentDetector.js'
import { LanguageDetector } from './LanguageDetector.js'

// ─────────────────────────────────────────────────────────────
// Routing Table
// ─────────────────────────────────────────────────────────────

type RouteConfig = Pick<
  RouteDecision,
  'primaryRoute' | 'estimatedCost' | 'shouldUseEmbedding' | 'shouldUseLLM'
>

const ROUTE_TABLE: Record<string, RouteConfig> = {
  keyword:   { primaryRoute: 'keyword', estimatedCost: 'free',  shouldUseEmbedding: false, shouldUseLLM: false },
  scan:      { primaryRoute: 'scan',    estimatedCost: 'free',  shouldUseEmbedding: false, shouldUseLLM: false },
  filter:    { primaryRoute: 'scan',    estimatedCost: 'free',  shouldUseEmbedding: false, shouldUseLLM: false },
  temporal:  { primaryRoute: 'scan',    estimatedCost: 'free',  shouldUseEmbedding: false, shouldUseLLM: false },
  semantic:  { primaryRoute: 'vector',  estimatedCost: 'free',  shouldUseEmbedding: true,  shouldUseLLM: false },
  aggregate: { primaryRoute: 'agent',   estimatedCost: 'cheap', shouldUseEmbedding: false, shouldUseLLM: true  },
  unclear:   { primaryRoute: 'keyword', estimatedCost: 'cheap', shouldUseEmbedding: false, shouldUseLLM: true  },
}

// ─────────────────────────────────────────────────────────────
// QueryClassifier
// ─────────────────────────────────────────────────────────────

/**
 * Classifies a raw query string into a fully-formed `RouteDecision`.
 *
 * Composes `LanguageDetector`, `IntentDetector`, and `EntityExtractor`
 * to produce a single decision object consumed by `AgentRouter`.
 *
 * The `confidence` field in `RouteDecision` reflects language detection
 * confidence only when intent is `'unclear'`; for all other intents it is
 * set to `1.0` since the regex rules are deterministic.
 */
export class QueryClassifier {
  private readonly langDetector: LanguageDetector
  private readonly intentDetector: IntentDetector
  private readonly entityExtractor: EntityExtractor

  /**
   * Construct a `QueryClassifier`.
   *
   * All three sub-detectors are constructed internally by default.
   * Inject alternatives via the options parameter for testing.
   *
   * @param options - Optional overrides for the three sub-detectors.
   */
  constructor(options?: {
    langDetector?: LanguageDetector
    intentDetector?: IntentDetector
    entityExtractor?: EntityExtractor
  }) {
    this.langDetector = options?.langDetector ?? new LanguageDetector()
    this.intentDetector = options?.intentDetector ?? new IntentDetector()
    this.entityExtractor = options?.entityExtractor ?? new EntityExtractor()
  }

  /**
   * Classify a raw query string and produce a routing decision.
   *
   * This method is the ONLY async operation in Subsystem A — async is required
   * solely because `LanguageDetector.detect()` uses a dynamic import.
   *
   * @param query - The raw query as typed by the user. Must be a non-empty string.
   * @returns     A fully-formed `RouteDecision`. Never throws.
   */
  async classify(query: string): Promise<RouteDecision> {
    const text = query.trim()

    // Detect language (async — dynamic import inside).
    const { lang, confidence: langConfidence } = await this.langDetector.detect(text)

    // Detect intent (sync — pure regex).
    const intent = this.intentDetector.detect(text)

    // Extract entities (sync — pure regex).
    const entities = this.entityExtractor.extract(text)

    // Look up routing config from the static table.
    const route = ROUTE_TABLE[intent] ?? ROUTE_TABLE['unclear']!

    // Confidence: for deterministic intents use 1.0; for 'unclear' proxy lang confidence.
    const confidence = intent === 'unclear' ? langConfidence : 1.0

    return {
      intent,
      language: lang,
      entities,
      confidence,
      ...route,
    }
  }
}
