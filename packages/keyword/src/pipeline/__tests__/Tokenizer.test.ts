/**
 * Tokenizer — dedicated unit tests covering:
 * 1. Core behaviour (name, locale fallback, position tracking, etc.)
 * 2. 6-language coverage mandated by PO (EN / ES / VI / KO / JA / ZH)
 */
import { describe, it, expect } from 'vitest'
import { Tokenizer } from '../Tokenizer.js'

const tokenizer = new Tokenizer()

// ════════════════════════════════════════════════════════════════════════════
// CORE BEHAVIOUR
// ════════════════════════════════════════════════════════════════════════════

describe('Tokenizer — core behaviour', () => {
  it('name is "Tokenizer"', () => {
    expect(tokenizer.name).toBe('Tokenizer')
  })

  it('falls back to "en" locale when ctx.locale is undefined', async () => {
    const result = await tokenizer.execute({ raw: 'test input', tokens: [] })
    expect(result.tokens).toHaveLength(2)
    expect(result.tokens[0]?.term).toBe('test')
    expect(result.tokens[1]?.term).toBe('input')
  })

  it('strips all punctuation — returns no tokens for punctuation-only input', async () => {
    const result = await tokenizer.execute({ raw: '...!!! ???', tokens: [], locale: 'en' })
    expect(result.tokens).toEqual([])
  })

  it('handles empty string', async () => {
    const result = await tokenizer.execute({ raw: '', tokens: [], locale: 'en' })
    expect(result.tokens).toEqual([])
  })

  it('position is the start character offset (UTF-16) in ctx.raw', async () => {
    //  'foo,bar baz'
    //   0123456789A
    const result = await tokenizer.execute({ raw: 'foo,bar baz', tokens: [], locale: 'en' })
    expect(result.tokens[0]).toEqual({ term: 'foo', position: 0 })
    expect(result.tokens[1]).toEqual({ term: 'bar', position: 4 })
    expect(result.tokens[2]).toEqual({ term: 'baz', position: 8 })
  })

  it('replaces all pre-existing tokens with fresh segmentation', async () => {
    const result = await tokenizer.execute({
      raw: 'hello',
      tokens: [{ term: 'old', position: 99 }],
      locale: 'en',
    })
    expect(result.tokens).toHaveLength(1)
    expect(result.tokens[0]?.term).toBe('hello')
    expect(result.tokens[0]?.position).toBe(0)
  })

  it('preserves raw and locale on the output context', async () => {
    const result = await tokenizer.execute({ raw: 'hello', tokens: [], locale: 'vi' })
    expect(result.raw).toBe('hello')
    expect(result.locale).toBe('vi')
  })

  it('hyphen between letters is a word boundary (U+002D is MidNum per UAX #29)', async () => {
    // MidNum rules WB11/WB12 only fire for Numeric×Numeric, not letter×letter.
    // 'react-developer' → break before and after '-' → two word-like tokens.
    const result = await tokenizer.execute({ raw: 'react-developer', tokens: [], locale: 'en' })
    const terms = result.tokens.map((t) => t.term)
    expect(terms).toEqual(['react', 'developer'])
  })
})

// ════════════════════════════════════════════════════════════════════════════
// 6-LANGUAGE COVERAGE
// ════════════════════════════════════════════════════════════════════════════

describe('Tokenizer — 6-language coverage', () => {
  /**
   * [en] English
   * Standard space-separated text + trailing punctuation stripped.
   */
  it('[en] splits English words and records correct positions', async () => {
    // 'Hello, world!'
    //  0     7
    const result = await tokenizer.execute({ raw: 'Hello, world!', tokens: [], locale: 'en' })
    const terms = result.tokens.map((t) => t.term)
    expect(terms).toEqual(['Hello', 'world'])
    expect(result.tokens[0]?.position).toBe(0)
    // ',' at 5, ' ' at 6 → 'world' starts at 7
    expect(result.tokens[1]?.position).toBe(7)
  })

  /**
   * [es] Spanish
   * Inverted-punctuation characters ¡ (U+00A1) and ¿ (U+00BF) must not appear in tokens.
   */
  it('[es] strips Spanish inverted punctuation ¡ and ¿', async () => {
    const result = await tokenizer.execute({
      raw: '¡Hola mundo! ¿Cómo estás?',
      tokens: [],
      locale: 'es',
    })
    const terms = result.tokens.map((t) => t.term)
    expect(terms).toContain('Hola')
    expect(terms).toContain('mundo')
    expect(terms).toContain('Cómo')
    expect(terms).toContain('estás')
    // Inverted punctuation must not appear in any token term
    expect(terms.every((t) => !t.includes('¡') && !t.includes('¿'))).toBe(true)
  })

  /**
   * [vi] Vietnamese
   * Multi-byte accented chars (Đ, ẵ, etc.) are preserved verbatim by the Tokenizer —
   * normalization (đ→d, diacritic strip) is the Normalizer's responsibility.
   * Positions must reflect the original char offsets in ctx.raw.
   */
  it('[vi] preserves Vietnamese accented chars and records correct positions', async () => {
    // 'Đà Nẵng'
    // 'Đ'=0, 'à'=1, ' '=2, 'N'=3, 'ẵ'=4, 'n'=5, 'g'=6
    const result = await tokenizer.execute({ raw: 'Đà Nẵng', tokens: [], locale: 'vi' })
    expect(result.tokens).toEqual([
      { term: 'Đà', position: 0 },
      { term: 'Nẵng', position: 3 },
    ])
  })

  /**
   * [ko] Korean
   * Korean Eojeol (어절) = content word + particles, delimited by spaces.
   * Intl.Segmenter segments at Eojeol boundaries. Sub-Eojeol decomposition → NGramIndex.
   */
  it('[ko] tokenizes Korean Eojeol at space boundaries with correct positions', async () => {
    // '안녕 세계' = 'hello world'
    // '안'=0,'녕'=1,' '=2,'세'=3,'계'=4
    const result = await tokenizer.execute({ raw: '안녕 세계', tokens: [], locale: 'ko' })
    const terms = result.tokens.map((t) => t.term)
    expect(terms).toContain('안녕')
    expect(terms).toContain('세계')
    expect(result.tokens.find((t) => t.term === '안녕')?.position).toBe(0)
    expect(result.tokens.find((t) => t.term === '세계')?.position).toBe(3)
  })

  /**
   * [ja] Japanese
   * Intl.Segmenter handles mixed Hiragana / Kanji / Latin scripts.
   * Space-delimited Kanji segments produce deterministic, testable results.
   * Deeper morpheme-level analysis (e.g. splitting verb conjugations) → NGramIndex.
   */
  it('[ja] tokenizes Japanese Kanji segments separated by a space', async () => {
    // '東京 大阪' = 'Tokyo Osaka'
    // '東'=0,'京'=1,' '=2,'大'=3,'阪'=4
    const result = await tokenizer.execute({ raw: '東京 大阪', tokens: [], locale: 'ja' })
    const terms = result.tokens.map((t) => t.term)
    expect(terms).toContain('東京')
    expect(terms).toContain('大阪')
    expect(result.tokens.find((t) => t.term === '東京')?.position).toBe(0)
    expect(result.tokens.find((t) => t.term === '大阪')?.position).toBe(3)
  })

  /**
   * [zh] Chinese (Simplified)
   * Intl.Segmenter handles CJK ideographic text.
   * Space-delimited Han character runs produce deterministic word-like tokens.
   * Morpheme analysis for compound words without spaces → NGramIndex (Task 3C).
   */
  it('[zh] tokenizes Chinese Han segments separated by a space', async () => {
    // '北京 上海' = 'Beijing Shanghai'
    // '北'=0,'京'=1,' '=2,'上'=3,'海'=4
    const result = await tokenizer.execute({ raw: '北京 上海', tokens: [], locale: 'zh' })
    const terms = result.tokens.map((t) => t.term)
    expect(terms).toContain('北京')
    expect(terms).toContain('上海')
    expect(result.tokens.find((t) => t.term === '北京')?.position).toBe(0)
    expect(result.tokens.find((t) => t.term === '上海')?.position).toBe(3)
  })
})
