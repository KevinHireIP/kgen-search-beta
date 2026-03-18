/**
 * LanguageDetector — unit tests.
 *
 * franc-min is ALWAYS mocked in this test file.
 * Real trigram model is never loaded during CI.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageDetector } from '../LanguageDetector.js'

// ─────────────────────────────────────────────────────────────
// Module mock — intercept the dynamic import('franc-min')
// ─────────────────────────────────────────────────────────────

// We mock the entire module so that LanguageDetector's dynamic import resolves
// to our stub without touching the real trigram data.
vi.mock('franc-min', () => ({
  francAll: vi.fn(),
}))

describe('LanguageDetector', () => {
  let detector: LanguageDetector
  let francAllMock: ReturnType<typeof vi.fn>

  beforeEach(async () => {
    detector = new LanguageDetector()
    const francMin = await import('franc-min')
    francAllMock = francMin.francAll as ReturnType<typeof vi.fn>
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  // ── Fallback: text too short ──────────────────────────────────

  it('returns en/0.2 when text is shorter than 10 chars', async () => {
    const result = await detector.detect('hi')
    expect(result).toEqual({ lang: 'en', confidence: 0.2 })
    // francAll should NOT be called for short text
    expect(francAllMock).not.toHaveBeenCalled()
  })

  it('returns en/0.2 for empty string', async () => {
    const result = await detector.detect('')
    expect(result).toEqual({ lang: 'en', confidence: 0.2 })
  })

  it('returns en/0.2 for whitespace-only string', async () => {
    const result = await detector.detect('   ')
    expect(result).toEqual({ lang: 'en', confidence: 0.2 })
  })

  // ── Fallback: franc returns 'und' ─────────────────────────────

  it('returns en/0.2 when franc returns und', async () => {
    francAllMock.mockReturnValue([['und', 1.0]])
    const result = await detector.detect('some long enough text here')
    expect(result).toEqual({ lang: 'en', confidence: 0.2 })
  })

  // ── Fallback: franc returns empty array ───────────────────────

  it('returns en/0.2 when franc returns empty results', async () => {
    francAllMock.mockReturnValue([])
    const result = await detector.detect('some long enough text here')
    expect(result).toEqual({ lang: 'en', confidence: 0.2 })
  })

  // ── Fallback: franc throws ────────────────────────────────────

  it('returns en/0.2 when franc throws', async () => {
    francAllMock.mockImplementation(() => {
      throw new Error('model load failure')
    })
    const result = await detector.detect('some long enough text here')
    expect(result).toEqual({ lang: 'en', confidence: 0.2 })
  })

  // ── Successful detection: known ISO 639-3 codes ───────────────

  it('maps eng → en with computed confidence', async () => {
    // distance 0.2 → confidence 0.8
    francAllMock.mockReturnValue([['eng', 0.2], ['fra', 0.5]])
    const result = await detector.detect('this is a long enough english sentence')
    expect(result.lang).toBe('en')
    expect(result.confidence).toBeCloseTo(0.8, 5)
  })

  it('maps vie → vi correctly', async () => {
    francAllMock.mockReturnValue([['vie', 0.3]])
    const result = await detector.detect('đây là một câu tiếng việt đủ dài')
    expect(result.lang).toBe('vi')
    expect(result.confidence).toBeCloseTo(0.7, 5)
  })

  it('maps fra → fr correctly', async () => {
    francAllMock.mockReturnValue([['fra', 0.1]])
    const result = await detector.detect('ceci est une phrase en français assez longue')
    expect(result.lang).toBe('fr')
    expect(result.confidence).toBeCloseTo(0.9, 5)
  })

  // ── Unknown ISO 639-3 code → slices first 2 chars ────────────

  it('falls back to first 2 chars of code for unmapped language', async () => {
    francAllMock.mockReturnValue([['xyz', 0.4]])
    const result = await detector.detect('some long enough text that we test')
    expect(result.lang).toBe('xy')
    expect(result.confidence).toBeCloseTo(0.6, 5)
  })

  // ── Confidence clamping ───────────────────────────────────────

  it('clamps confidence to 0 when distance === 1.0', async () => {
    francAllMock.mockReturnValue([['eng', 1.0]])
    const result = await detector.detect('some long enough piece of text here')
    expect(result.confidence).toBe(0)
  })

  it('clamps confidence to 1 when distance === 0', async () => {
    francAllMock.mockReturnValue([['eng', 0]])
    const result = await detector.detect('some long enough piece of text here')
    expect(result.confidence).toBe(1)
  })
})
