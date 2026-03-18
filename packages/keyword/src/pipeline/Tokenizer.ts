import type { IPipelineStep } from '@kevinsearch/core'
import type { KeywordContext, TokenResult } from './types.js'

/**
 * Splits `ctx.raw` into word-like tokens using the native `Intl.Segmenter` API.
 *
 * ### Zero-dependency
 * `Intl.Segmenter` is a built-in V8 API available in Node ≥ 16 (guaranteed by this
 * project's `engines.node: ">=20"` constraint). No external tokenization library is used.
 *
 * ### Supported languages (Phase 1 — 6 locales)
 * | Locale | Language    | Notes |
 * |--------|-------------|-------|
 * | `en`   | English     | Default fallback |
 * | `es`   | Spanish     | Strips ¡ ¿ punctuation |
 * | `vi`   | Vietnamese  | Handles multi-byte accented chars correctly |
 * | `ko`   | Korean      | Segments at Eojeol (어절) boundaries |
 * | `ja`   | Japanese    | Handles Hiragana / Katakana / Kanji / Latin mix |
 * | `zh`   | Chinese     | Handles Simplified and Traditional CJK |
 *
 * Locale is read from `ctx.locale`. Falls back to `'en'` when absent.
 *
 * ### Why Intl.Segmenter replaces the regex approach
 * A Unicode regex `/[\p{L}\p{N}]+/gu` treats a run of CJK ideographs with no whitespace
 * as a single token because there are no space boundaries. `Intl.Segmenter` applies
 * UAX #29 Unicode word-break rules per locale, correctly identifying word-like boundaries
 * in Japanese mixed-script text and Chinese character sequences.
 *
 * ### Korean Eojeol note
 * Korean Eojeol (어절) bundles a content word with postpositional particles (조사).
 * `Intl.Segmenter` segments at the space-delimited Eojeol level. Sub-Eojeol decomposition
 * (splitting the particle from the stem) and fuzzy matching are delegated to `NGramIndex`
 * (Task 3C) — intentionally outside this class to maintain Zero-dependency.
 *
 * ### CJK without whitespace
 * For Chinese and Japanese text without explicit word boundaries, UAX #29 produces
 * character-or-cluster-run segments. Deeper morpheme-level analysis for fuzzy matching
 * is delegated to `NGramIndex` (Task 3C).
 *
 * ### `position` field
 * `position` is the start character index (UTF-16 code unit offset) in `ctx.raw`.
 * It is immutable throughout the pipeline and required by:
 * - Phrase Search (Task 4) — checks token adjacency
 * - Highlighter (Task 6A) — extracts surrounding context windows
 *
 * IMPORTANT: Use the SAME Tokenizer instance at both index time and query time
 * to guarantee pipeline symmetry (identical segmentation for stored and incoming text).
 *
 * @example
 * ```typescript
 * // English (default)
 * await new Tokenizer().execute({ raw: 'Hello, world!', tokens: [] })
 * // → [{ term: 'Hello', position: 0 }, { term: 'world', position: 7 }]
 *
 * // Vietnamese — pass locale for locale-aware segmentation
 * await new Tokenizer().execute({ raw: 'Đà Nẵng', tokens: [], locale: 'vi' })
 * // → [{ term: 'Đà', position: 0 }, { term: 'Nẵng', position: 3 }]
 *
 * // Chinese — spaces produce deterministic word-segment boundaries
 * await new Tokenizer().execute({ raw: '北京 上海', tokens: [], locale: 'zh' })
 * // → [{ term: '北京', position: 0 }, { term: '上海', position: 3 }]
 * ```
 */
// Intl.Segmenter instances are stateless after construction — safe to share across
// all Tokenizer instances and calls. Caching avoids repeated allocation overhead
// (~9 s saved at 30 K documents × 3 fields).
const segmenterCache = new Map<string, Intl.Segmenter>()

export class Tokenizer implements IPipelineStep<KeywordContext> {
  readonly name = 'Tokenizer'

  execute(ctx: KeywordContext): Promise<KeywordContext> {
    const locale = ctx.locale ?? 'en'
    let segmenter = segmenterCache.get(locale)
    if (segmenter === undefined) {
      segmenter = new Intl.Segmenter(locale, { granularity: 'word' })
      segmenterCache.set(locale, segmenter)
    }
    const tokens: TokenResult[] = []

    for (const segment of segmenter.segment(ctx.raw)) {
      // isWordLike: true → letters and digits. false → whitespace, punctuation, symbols.
      if (segment.isWordLike) {
        tokens.push({
          term: segment.segment,
          // segment.index is the start UTF-16 code unit offset in ctx.raw.
          position: segment.index,
        })
      }
    }

    return Promise.resolve({ ...ctx, tokens })
  }
}
