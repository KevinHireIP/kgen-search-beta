/**
 * LanguageDetector — lightweight language detection via franc-min.
 *
 * Architecture note (Phase 3 Trap #2):
 * `franc-min` MUST be dynamically imported INSIDE the detect() method.
 * A static top-level import would prevent tree-shaking for callers that
 * never use language detection, and would force the WASM/trigram data to
 * load at module evaluation time (cold-start penalty).
 *
 * Fallback policy:
 * - Text shorter than 10 chars → 'en' at confidence 0.2 (too short to detect)
 * - franc returns 'und' (undetermined) → 'en' at confidence 0.2
 * - franc throws / import fails → 'en' at confidence 0.2
 *
 * Return value:
 * - `lang`       — ISO 639-1 two-letter code (e.g. 'en', 'vi', 'fr').
 *                  Mapped from franc's ISO 639-3 three-letter code.
 * - `confidence` — Rough confidence in [0.0, 1.0].
 *                  Derived from the top-1 trigram distance score.
 *
 * @module @kevinsearch/agent
 */

// ─────────────────────────────────────────────────────────────
// ISO 639-3 → ISO 639-1 lookup (most common languages)
// Source: https://iso639-3.sil.org/code_tables/639/data
// ─────────────────────────────────────────────────────────────
const ISO3_TO_ISO1: ReadonlyMap<string, string> = new Map([
  ['eng', 'en'],
  ['vie', 'vi'],
  ['fra', 'fr'],
  ['deu', 'de'],
  ['spa', 'es'],
  ['por', 'pt'],
  ['ita', 'it'],
  ['nld', 'nl'],
  ['rus', 'ru'],
  ['zho', 'zh'],
  ['jpn', 'ja'],
  ['kor', 'ko'],
  ['ara', 'ar'],
  ['hin', 'hi'],
  ['ben', 'bn'],
  ['tur', 'tr'],
  ['pol', 'pl'],
  ['swe', 'sv'],
  ['nor', 'no'],
  ['dan', 'da'],
  ['fin', 'fi'],
  ['ces', 'cs'],
  ['slk', 'sk'],
  ['hun', 'hu'],
  ['ron', 'ro'],
  ['bul', 'bg'],
  ['hrv', 'hr'],
  ['srp', 'sr'],
  ['ukr', 'uk'],
  ['cat', 'ca'],
  ['heb', 'he'],
  ['tha', 'th'],
  ['ind', 'id'],
  ['msa', 'ms'],
  ['lat', 'la'],
])

/** Minimum input length for meaningful detection. Below this → fallback. */
const MIN_DETECTION_LENGTH = 10

/** Result returned by `LanguageDetector.detect()`. */
export interface LanguageDetectionResult {
  /** ISO 639-1 two-letter language code. Falls back to `'en'` when unknown. */
  lang: string
  /** Confidence score in [0.0, 1.0]. Values below 0.5 are low-confidence. */
  confidence: number
}

/** Fallback result used whenever detection is impossible or unreliable. */
const FALLBACK: LanguageDetectionResult = { lang: 'en', confidence: 0.2 }

// ─────────────────────────────────────────────────────────────
// LanguageDetector
// ─────────────────────────────────────────────────────────────

/**
 * Detects the language of a text string using trigram frequency analysis.
 *
 * Depends on `franc-min` via dynamic import — zero parse-time overhead.
 * All callers should treat results with `confidence < 0.5` as unreliable.
 */
export class LanguageDetector {
  /**
   * Detect the most probable language for `text`.
   *
   * Uses `francAll()` to score all candidates and derives a confidence value
   * from the top-ranked result's trigram distance (lower distance = higher confidence).
   * Trigram distances from franc are in [0, 1]; we invert → confidence = 1 - distance.
   *
   * @param text - The text to analyse. Short inputs (<10 chars) always fall back to 'en'/0.2.
   * @returns    A `{ lang, confidence }` object. Never throws.
   */
  async detect(text: string): Promise<LanguageDetectionResult> {
    if (text.trim().length < MIN_DETECTION_LENGTH) {
      return FALLBACK
    }

    try {
      // Dynamic import — REQUIRED for tree-shaking (Phase 3 Trap #2).
      const { francAll } = await import('franc-min')

      // francAll returns Array<[iso639_3_code, distance]> sorted best-first.
      // Distance is in [0, 1]: 0 = perfect match, 1 = no match.
      const results = francAll(text, { minLength: MIN_DETECTION_LENGTH })

      if (results.length === 0) return FALLBACK

      const [topCode, topDistance] = results[0]!

      if (topCode === 'und') return FALLBACK

      // Convert trigram distance → confidence: distance 0 → confidence 1.0
      const confidence = Math.max(0, Math.min(1, 1 - topDistance))
      const lang = ISO3_TO_ISO1.get(topCode) ?? topCode.slice(0, 2)

      return { lang, confidence }
    } catch {
      return FALLBACK
    }
  }
}
