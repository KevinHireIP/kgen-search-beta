/**
 * QueryClassifier — unit tests.
 *
 * Verifies end-to-end routing decisions and the mandatory CTX-11 test case.
 *
 * Strategy:
 * - LanguageDetector is replaced with a spy that returns { lang: 'en', confidence: 0.9 }
 *   by default, so tests are deterministic and don't depend on franc-min.
 * - IntentDetector and EntityExtractor are used with real instances
 *   (they are pure-sync regex, no I/O).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RouteDecision } from '../../interfaces/types.js'
import { EntityExtractor } from '../EntityExtractor.js'
import { IntentDetector } from '../IntentDetector.js'
import { LanguageDetector } from '../LanguageDetector.js'
import { QueryClassifier } from '../QueryClassifier.js'

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

function makeClassifier(overrides?: {
  langResult?: Awaited<ReturnType<LanguageDetector['detect']>>
}): QueryClassifier {
  const langDetector = new LanguageDetector()
  vi.spyOn(langDetector, 'detect').mockResolvedValue(
    overrides?.langResult ?? { lang: 'en', confidence: 0.9 },
  )
  return new QueryClassifier({
    langDetector,
    intentDetector: new IntentDetector(),
    entityExtractor: new EntityExtractor(),
  })
}

// ─────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────

describe('QueryClassifier', () => {
  let classifier: QueryClassifier

  beforeEach(() => {
    classifier = makeClassifier()
  })

  // ── keyword intent ────────────────────────────────────────────

  it('routes "typescript generics" as keyword/free/no-LLM', async () => {
    const d = await classifier.classify('typescript generics')
    expect(d.intent).toBe('keyword')
    expect(d.primaryRoute).toBe('keyword')
    expect(d.estimatedCost).toBe('free')
    expect(d.shouldUseLLM).toBe(false)
    expect(d.shouldUseEmbedding).toBe(false)
    expect(d.confidence).toBe(1.0)
  })

  // ── filter intent ─────────────────────────────────────────────

  it('routes "price > 100" as scan/free/no-LLM', async () => {
    const d = await classifier.classify('price > 100')
    expect(d.intent).toBe('filter')
    expect(d.primaryRoute).toBe('scan')
    expect(d.estimatedCost).toBe('free')
    expect(d.shouldUseLLM).toBe(false)
  })

  // ── temporal intent ───────────────────────────────────────────

  it('routes "files updated last week" as scan/free/no-LLM', async () => {
    const d = await classifier.classify('files updated last week')
    expect(d.intent).toBe('temporal')
    expect(d.primaryRoute).toBe('scan')
    expect(d.estimatedCost).toBe('free')
    expect(d.shouldUseLLM).toBe(false)
  })

  // ── scan intent ───────────────────────────────────────────────

  it('routes "files matching *.ts" as scan/free/no-LLM', async () => {
    const d = await classifier.classify('files matching *.ts')
    expect(d.intent).toBe('scan')
    expect(d.primaryRoute).toBe('scan')
    expect(d.estimatedCost).toBe('free')
  })

  // ── semantic intent ───────────────────────────────────────────

  it('routes "documents about machine learning" as vector/free/no-LLM with embedding', async () => {
    const d = await classifier.classify('documents about machine learning')
    expect(d.intent).toBe('semantic')
    expect(d.primaryRoute).toBe('vector')
    expect(d.estimatedCost).toBe('free')
    expect(d.shouldUseEmbedding).toBe(true)
    expect(d.shouldUseLLM).toBe(false)
  })

  // ── aggregate intent ──────────────────────────────────────────

  it('routes "how many users are active" as agent/cheap/with-LLM', async () => {
    const d = await classifier.classify('how many users are active')
    expect(d.intent).toBe('aggregate')
    expect(d.primaryRoute).toBe('agent')
    expect(d.estimatedCost).toBe('cheap')
    expect(d.shouldUseLLM).toBe(true)
    expect(d.confidence).toBe(1.0)
  })

  // ── unclear intent ────────────────────────────────────────────

  it('routes very short query as unclear/keyword/cheap/with-LLM', async () => {
    const d = await classifier.classify('ab')
    expect(d.intent).toBe('unclear')
    expect(d.primaryRoute).toBe('keyword')
    expect(d.estimatedCost).toBe('cheap')
    expect(d.shouldUseLLM).toBe(true)
    // confidence reflects lang detection confidence for unclear intents
    expect(d.confidence).toBe(0.9)
  })

  // ── language detection ────────────────────────────────────────

  it('includes detected language in decision', async () => {
    const viClassifier = makeClassifier({ langResult: { lang: 'vi', confidence: 0.85 } })
    const d = await viClassifier.classify('xin chào thế giới tìm kiếm')
    expect(d.language).toBe('vi')
  })

  it('includes entities in decision', async () => {
    const d = await classifier.classify('price > 200 and rating >= 4')
    const comps = d.entities.filter(e => e.type === 'comparison')
    expect(comps.length).toBeGreaterThanOrEqual(2)
  })

  // ── CTX-11 MANDATORY TEST CASE ────────────────────────────────

  describe('CTX-11 mandatory test case', () => {
    it('"count all users where age > 18" → aggregate intent + entity value 18', async () => {
      const d: RouteDecision = await classifier.classify('count all users where age > 18')

      // Intent must be aggregate
      expect(d.intent).toBe('aggregate')

      // Entities must contain the number 18
      const has18 = d.entities.some(e => e.value === 18)
      expect(has18).toBe(true)
    })
  })

  // ── Dependency injection ──────────────────────────────────────

  describe('dependency injection', () => {
    it('uses injected langDetector', async () => {
      const langDetector = new LanguageDetector()
      const spy = vi.spyOn(langDetector, 'detect').mockResolvedValue({ lang: 'de', confidence: 0.95 })
      const clf = new QueryClassifier({ langDetector })
      const d = await clf.classify('typescript search engine library')
      expect(spy).toHaveBeenCalledOnce()
      expect(d.language).toBe('de')
    })

    it('uses injected intentDetector', async () => {
      const intentDetector = new IntentDetector()
      const spy = vi.spyOn(intentDetector, 'detect').mockReturnValue('semantic')
      const clf = makeClassifier()
      // Rebuild with spy
      const langDetector = new LanguageDetector()
      vi.spyOn(langDetector, 'detect').mockResolvedValue({ lang: 'en', confidence: 0.9 })
      const clf2 = new QueryClassifier({ langDetector, intentDetector })
      const d = await clf2.classify('anything')
      expect(spy).toHaveBeenCalled()
      expect(d.intent).toBe('semantic')
      expect(d.primaryRoute).toBe('vector')
    })
  })
})
