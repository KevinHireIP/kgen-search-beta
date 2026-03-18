import type { IPipelineStep } from '@kevinsearch/core'
import type { KeywordContext } from './types.js'

export interface NormalizerOptions {
  /**
   * Strip diacritics (accent marks) from all terms.
   * Uses Unicode NFD decomposition + combining-mark removal (U+0300–U+036F).
   *
   * Vietnamese edge case: đ (U+0111) / Đ (U+0110) are NOT decomposed by NFD —
   * they are replaced manually (đ → d) before NFD normalization.
   *
   * Default: true.
   */
  removeDiacritics?: boolean
}

/**
 * Normalizes token terms: lowercases, and optionally strips diacritics.
 *
 * This class is language-agnostic. It handles the Vietnamese đ/Đ edge case
 * transparently, but it does NOT hardcode stop-word rules or locale logic
 * (those belong to StopWordFilter and the caller via KeywordContext.locale).
 *
 * Pipeline position: runs AFTER Tokenizer, BEFORE StopWordFilter.
 * Must use the SAME instance at index time and query time (pipeline symmetry).
 *
 * NFD strip citation: Unicode Standard §3.7 — Decomposition
 * Vietnamese đ edge case: U+0110 LATIN CAPITAL LETTER D WITH STROKE is not
 * a base letter + combining mark — NFD cannot remove the stroke, manual replace required.
 *
 * @example
 * ```typescript
 * const n = new Normalizer({ removeDiacritics: true }) // default
 * // 'Đà'   → 'da'     (đ→d then NFD strip)
 * // 'Nẵng' → 'nang'   (NFD strip)
 * // 'café' → 'cafe'   (NFD strip)
 * ```
 */
export class Normalizer implements IPipelineStep<KeywordContext> {
  readonly name = 'Normalizer'

  constructor(
    private readonly options: NormalizerOptions = { removeDiacritics: true },
  ) {}

  execute(ctx: KeywordContext): Promise<KeywordContext> {
    const tokens = ctx.tokens.map((token) => ({
      ...token,
      term: this.normalize(token.term),
    }))
    return Promise.resolve({ ...ctx, tokens })
  }

  private normalize(term: string): string {
    // Step 1: lowercase (Đ → đ, all other uppercase → lowercase)
    let t = term.toLowerCase()

    if (this.options.removeDiacritics !== false) {
      // Step 2a: Vietnamese đ (U+0111) — not decomposed by NFD, replace manually.
      // After toLowerCase() in step 1, any Đ is already đ here.
      t = t.replace(/đ/g, 'd')

      // Step 2b: NFD decompose, then strip all combining diacritical marks (U+0300–U+036F).
      // Handles: à→a, é→e, ẵ→a, ü→u, ñ→n, etc.
      t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    }

    return t
  }
}
