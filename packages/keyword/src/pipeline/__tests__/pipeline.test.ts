import { describe, it, expect } from 'vitest'
import { Tokenizer } from '../Tokenizer.js'
import { Normalizer } from '../Normalizer.js'
import { StopWordFilter } from '../StopWordFilter.js'
import { Stemmer } from '../Stemmer.js'
import type { KeywordContext, TokenResult } from '../types.js'

// ─── helpers ────────────────────────────────────────────────────────────────

/** Build a minimal KeywordContext with just raw + optional pre-existing tokens. */
const ctx = (raw: string, tokens: TokenResult[] = []): KeywordContext => ({ raw, tokens })

// ════════════════════════════════════════════════════════════════════════════
// TOKENIZER
// ════════════════════════════════════════════════════════════════════════════

describe('Tokenizer', () => {
  const tokenizer = new Tokenizer()

  it('name is "Tokenizer"', () => {
    expect(tokenizer.name).toBe('Tokenizer')
  })

  it('splits simple space-separated words', async () => {
    const result = await tokenizer.execute(ctx('hello world'))
    expect(result.tokens).toEqual([
      { term: 'hello', position: 0 },
      { term: 'world', position: 6 },
    ])
  })

  it('records exact start offset (position) for each token', async () => {
    const result = await tokenizer.execute(ctx('foo,bar baz'))
    expect(result.tokens[0]).toEqual({ term: 'foo', position: 0 })
    expect(result.tokens[1]).toEqual({ term: 'bar', position: 4 })
    expect(result.tokens[2]).toEqual({ term: 'baz', position: 8 })
  })

  it('strips all punctuation — punctuation-only input yields no tokens', async () => {
    const result = await tokenizer.execute(ctx('...!!! ???'))
    expect(result.tokens).toEqual([])
  })

  it('handles empty string', async () => {
    const result = await tokenizer.execute(ctx(''))
    expect(result.tokens).toEqual([])
  })

  it('handles multiple spaces between words', async () => {
    const result = await tokenizer.execute(ctx('a   b'))
    expect(result.tokens[0]).toEqual({ term: 'a', position: 0 })
    expect(result.tokens[1]).toEqual({ term: 'b', position: 4 })
  })

  it('strips punctuation attached to words (comma, period, hyphen)', async () => {
    const result = await tokenizer.execute(ctx('react-developer, foo.'))
    const terms = result.tokens.map((t) => t.term)
    expect(terms).toEqual(['react', 'developer', 'foo'])
  })

  it('tokenizes Vietnamese text, preserving correct positions', async () => {
    // 'Đà' = 2 chars (positions 0–1), space at 2, 'Nẵng' = 4 chars (positions 3–6)
    const result = await tokenizer.execute(ctx('Đà Nẵng'))
    expect(result.tokens).toEqual([
      { term: 'Đà', position: 0 },
      { term: 'Nẵng', position: 3 },
    ])
  })

  it('tokenizes mixed ASCII + Vietnamese', async () => {
    // Note: Intl.Segmenter keeps 'Node.js' as ONE token (U+002E is MidNumLet per
    // UAX #29 rule WB6 — no break between letters across a period). This is
    // linguistically correct: Node.js is a product name, not two words.
    const result = await tokenizer.execute(ctx('Node.js và TypeScript'))
    const terms = result.tokens.map((t) => t.term)
    expect(terms).toContain('Node.js')
    expect(terms).toContain('và')
    expect(terms).toContain('TypeScript')
  })

  it('replaces (not appends) any pre-existing tokens', async () => {
    const pre: TokenResult[] = [{ term: 'old', position: 99 }]
    const result = await tokenizer.execute(ctx('hello', pre))
    expect(result.tokens).toHaveLength(1)
    expect(result.tokens[0]).toEqual({ term: 'hello', position: 0 })
  })

  it('preserves raw and locale on the context', async () => {
    const result = await tokenizer.execute({ raw: 'test', tokens: [], locale: 'vi' })
    expect(result.raw).toBe('test')
    expect(result.locale).toBe('vi')
  })

  it('handles single-character tokens', async () => {
    const result = await tokenizer.execute(ctx('a b c'))
    expect(result.tokens).toHaveLength(3)
    expect(result.tokens[0]).toEqual({ term: 'a', position: 0 })
  })

  it('tokenizes numbers', async () => {
    const result = await tokenizer.execute(ctx('version 3 2'))
    const terms = result.tokens.map((t) => t.term)
    expect(terms).toContain('version')
    expect(terms).toContain('3')
    expect(terms).toContain('2')
  })
})

// ════════════════════════════════════════════════════════════════════════════
// NORMALIZER
// ════════════════════════════════════════════════════════════════════════════

describe('Normalizer', () => {
  // helper: build context with pre-set tokens
  const withTokens = (terms: string[]): KeywordContext => ({
    raw: '',
    tokens: terms.map((term, i) => ({ term, position: i * 10 })),
  })

  it('name is "Normalizer"', () => {
    expect(new Normalizer().name).toBe('Normalizer')
  })

  it('lowercases ASCII terms', async () => {
    const n = new Normalizer()
    const result = await n.execute(withTokens(['Hello', 'WORLD', 'TypeScript']))
    expect(result.tokens.map((t) => t.term)).toEqual(['hello', 'world', 'typescript'])
  })

  it('strips diacritics by default (removeDiacritics: true)', async () => {
    const n = new Normalizer()
    const result = await n.execute(withTokens(['café', 'naïve', 'résumé']))
    expect(result.tokens.map((t) => t.term)).toEqual(['cafe', 'naive', 'resume'])
  })

  it('Vietnamese: Đà → da (đ→d then NFD strip)', async () => {
    const n = new Normalizer()
    const result = await n.execute(withTokens(['Đà']))
    expect(result.tokens[0]?.term).toBe('da')
  })

  it('Vietnamese: Nẵng → nang', async () => {
    const n = new Normalizer()
    const result = await n.execute(withTokens(['Nẵng']))
    expect(result.tokens[0]?.term).toBe('nang')
  })

  it('Vietnamese full phrase: Đà Nẵng → [da, nang]', async () => {
    // Simulates the Tokenizer → Normalizer pipeline for 'Đà Nẵng'
    const tokenizer = new Tokenizer()
    const n = new Normalizer()
    const tokenized = await tokenizer.execute(ctx('Đà Nẵng'))
    const normalized = await n.execute(tokenized)
    expect(normalized.tokens.map((t) => t.term)).toEqual(['da', 'nang'])
  })

  it('Vietnamese: lowercase đường → duong', async () => {
    const n = new Normalizer()
    const result = await n.execute(withTokens(['đường']))
    expect(result.tokens[0]?.term).toBe('duong')
  })

  it('preserves diacritics when removeDiacritics: false', async () => {
    const n = new Normalizer({ removeDiacritics: false })
    const result = await n.execute(withTokens(['café', 'Nẵng']))
    expect(result.tokens[0]?.term).toBe('café')   // lowercase only
    expect(result.tokens[1]?.term).toBe('nẵng')   // lowercase only
  })

  it('preserves position values — normalization never changes offsets', async () => {
    const n = new Normalizer()
    const result = await n.execute({
      raw: 'Đà Nẵng',
      tokens: [
        { term: 'Đà', position: 0 },
        { term: 'Nẵng', position: 3 },
      ],
    })
    expect(result.tokens[0]?.position).toBe(0)
    expect(result.tokens[1]?.position).toBe(3)
  })

  it('handles empty token list', async () => {
    const n = new Normalizer()
    const result = await n.execute(ctx(''))
    expect(result.tokens).toEqual([])
  })

  it('handles already-lowercase ASCII — no mutation needed', async () => {
    const n = new Normalizer()
    const result = await n.execute(withTokens(['hello', 'world']))
    expect(result.tokens.map((t) => t.term)).toEqual(['hello', 'world'])
  })

  it('preserves raw and locale on output context', async () => {
    const n = new Normalizer()
    const result = await n.execute({ raw: 'test', tokens: [], locale: 'vi' })
    expect(result.raw).toBe('test')
    expect(result.locale).toBe('vi')
  })
})

// ════════════════════════════════════════════════════════════════════════════
// STOP WORD FILTER
// ════════════════════════════════════════════════════════════════════════════

describe('StopWordFilter', () => {
  const stopWords = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'be'])
  const filter = new StopWordFilter(stopWords)

  it('name is "StopWordFilter"', () => {
    expect(filter.name).toBe('StopWordFilter')
  })

  it('removes tokens matching the stop word Set', async () => {
    const result = await filter.execute({
      raw: '',
      tokens: [
        { term: 'the', position: 0 },
        { term: 'cat', position: 4 },
        { term: 'is', position: 8 },
        { term: 'a', position: 11 },
        { term: 'animal', position: 13 },
      ],
    })
    expect(result.tokens).toEqual([
      { term: 'cat', position: 4 },
      { term: 'animal', position: 13 },
    ])
  })

  it('keeps all tokens when stop word Set is empty', async () => {
    const f = new StopWordFilter(new Set())
    const tokens: TokenResult[] = [
      { term: 'hello', position: 0 },
      { term: 'world', position: 6 },
    ]
    const result = await f.execute({ raw: 'hello world', tokens })
    expect(result.tokens).toEqual(tokens)
  })

  it('is case-sensitive — caller must normalize before filtering', async () => {
    // 'The' is NOT in the set (only 'the' is)
    const result = await filter.execute({
      raw: '',
      tokens: [{ term: 'The', position: 0 }],
    })
    expect(result.tokens).toHaveLength(1)
  })

  it('returns empty token list when all terms are stop words', async () => {
    const result = await filter.execute({
      raw: '',
      tokens: [
        { term: 'the', position: 0 },
        { term: 'a', position: 4 },
        { term: 'is', position: 6 },
      ],
    })
    expect(result.tokens).toEqual([])
  })

  it('handles empty token list', async () => {
    const result = await filter.execute(ctx(''))
    expect(result.tokens).toEqual([])
  })

  it('preserves positions of remaining tokens', async () => {
    const result = await filter.execute({
      raw: '',
      tokens: [
        { term: 'the', position: 0 },
        { term: 'quick', position: 4 },
        { term: 'fox', position: 10 },
      ],
    })
    expect(result.tokens[0]?.position).toBe(4)
    expect(result.tokens[1]?.position).toBe(10)
  })

  it('preserves raw and locale on output context', async () => {
    const result = await filter.execute({ raw: 'original', tokens: [], locale: 'en' })
    expect(result.raw).toBe('original')
    expect(result.locale).toBe('en')
  })

  it('works with Vietnamese stop words injected by caller', async () => {
    const viStop = new Set(['và', 'của', 'là', 'có'])
    const f = new StopWordFilter(viStop)
    const result = await f.execute({
      raw: '',
      tokens: [
        { term: 'ha', position: 0 },
        { term: 'noi', position: 3 },
        { term: 'là', position: 7 },
        { term: 'thu', position: 10 },
        { term: 'do', position: 14 },
      ],
    })
    expect(result.tokens.map((t) => t.term)).toEqual(['ha', 'noi', 'thu', 'do'])
  })
})

// ════════════════════════════════════════════════════════════════════════════
// STEMMER
// ════════════════════════════════════════════════════════════════════════════

describe('Stemmer', () => {
  const stemmer = new Stemmer()

  it('name is "Stemmer"', () => {
    expect(stemmer.name).toBe('Stemmer')
  })

  it('passthrough — returns tokens unchanged', async () => {
    const tokens = [
      { term: 'running', position: 0 },
      { term: 'quickly', position: 8 },
    ]
    const input: KeywordContext = { raw: 'running quickly', tokens }
    const result = await stemmer.execute(input)
    expect(result.tokens).toEqual(tokens)
  })

  it('passthrough — returns the same context reference when tokens are empty', async () => {
    const input: KeywordContext = { raw: '', tokens: [] }
    const result = await stemmer.execute(input)
    expect(result).toBe(input)
  })

  it('passthrough — preserves raw and locale', async () => {
    const input: KeywordContext = { raw: 'test', tokens: [], locale: 'en' }
    const result = await stemmer.execute(input)
    expect(result.raw).toBe('test')
    expect(result.locale).toBe('en')
  })

  it('is extensible — subclass can override execute', async () => {
    class UpperStemmer extends Stemmer {
      override execute(ctx: KeywordContext): Promise<KeywordContext> {
        const tokens = ctx.tokens.map((t) => ({ ...t, term: t.term.toUpperCase() }))
        return Promise.resolve({ ...ctx, tokens })
      }
    }
    const s = new UpperStemmer()
    const result = await s.execute({
      raw: 'hello',
      tokens: [{ term: 'hello', position: 0 }],
    })
    expect(result.tokens[0]?.term).toBe('HELLO')
  })
})

// ════════════════════════════════════════════════════════════════════════════
// FULL PIPELINE INTEGRATION (Tokenizer → Normalizer → StopWordFilter)
// ════════════════════════════════════════════════════════════════════════════

describe('Full pipeline: Tokenizer → Normalizer → StopWordFilter', () => {
  const tokenizer = new Tokenizer()
  const normalizer = new Normalizer()
  const stopFilter = new StopWordFilter(new Set(['the', 'a', 'an', 'is', 'are']))

  it('processes English text end-to-end', async () => {
    let c = await tokenizer.execute(ctx('The quick brown fox is a animal'))
    c = await normalizer.execute(c)
    c = await stopFilter.execute(c)
    expect(c.tokens.map((t) => t.term)).toEqual(['quick', 'brown', 'fox', 'animal'])
  })

  it('processes Vietnamese text end-to-end: Đà Nẵng', async () => {
    const viStop = new Set<string>() // no stop words for this test
    const f = new StopWordFilter(viStop)
    let c = await tokenizer.execute(ctx('Đà Nẵng'))
    c = await normalizer.execute(c)
    c = await f.execute(c)
    expect(c.tokens.map((t) => t.term)).toEqual(['da', 'nang'])
  })

  it('positions survive the full pipeline unchanged', async () => {
    let c = await tokenizer.execute(ctx('react developer'))
    c = await normalizer.execute(c)
    c = await stopFilter.execute(c)
    expect(c.tokens[0]?.position).toBe(0)
    expect(c.tokens[1]?.position).toBe(6)
  })
})
