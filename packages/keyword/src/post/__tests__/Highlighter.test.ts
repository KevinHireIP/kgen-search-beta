import { describe, it, expect } from 'vitest'
import { Highlighter } from '../Highlighter.js'

describe('Highlighter', () => {
  // ── basic single-match behaviour ─────────────────────────────────────────

  describe('single match', () => {
    it('wraps a single match in <mark> tags', () => {
      // contextWindow=30 > text.length-5 so the full text is shown
      const h = new Highlighter(30)
      const result = h.highlight('React is a JavaScript library', [0], [5])
      expect(result).toHaveLength(1)
      expect(result[0]).toBe('<mark>React</mark> is a JavaScript library')
    })

    it('includes contextWindow chars before and after the match', () => {
      const h = new Highlighter(5)
      // "Hello World React Rocks" — match 'React' at index 12, length 5
      const text = 'Hello World React Rocks'
      const result = h.highlight(text, [12], [5])
      expect(result).toHaveLength(1)
      // window start = 12 - 5 = 7 (inclusive), window end = 12 + 5 + 5 = 22 (exclusive)
      // text.slice(7, 22) = 'orld React Rock' — 's' at index 22 is outside the window
      expect(result[0]).toBe('orld <mark>React</mark> Rock')
    })

    it('clamps window start to 0 when match is near beginning', () => {
      const h = new Highlighter(100)
      const text = 'React rocks'
      const result = h.highlight(text, [0], [5])
      // window start = max(0, 0 - 100) = 0
      expect(result[0]).toContain('<mark>React</mark>')
      expect(result[0]!.startsWith('<mark>')).toBe(true)
    })

    it('clamps window end to text.length when match is near end', () => {
      const h = new Highlighter(100)
      const text = 'I love React'
      const result = h.highlight(text, [7], [5])
      // window end = min(text.length, 7 + 5 + 100) = 12
      expect(result[0]).toContain('<mark>React</mark>')
      expect(result[0]!.endsWith('<mark>React</mark>')).toBe(true)
    })

    it('returns empty array when matchPositions is empty', () => {
      const h = new Highlighter(20)
      expect(h.highlight('some text', [], [])).toEqual([])
    })
  })

  // ── merge: two close matches → single snippet ────────────────────────────

  describe('merge overlapping windows', () => {
    it('merges two matches within contextWindow distance', () => {
      const h = new Highlighter(20)
      // "React is powerful and React is fast"
      //  0     6           22    28
      const text = 'React is powerful and React is fast'
      // 'React' at 0 (len 5) and 'React' at 22 (len 5)
      // window A: [0-20, 0+5+20] = [0, 25]
      // window B: [22-20, 22+5+20] = [2, 47 clamped to 35]
      // window A end (25) >= window B start (2) → merge
      const result = h.highlight(text, [0, 22], [5, 5])
      expect(result).toHaveLength(1)
      expect(result[0]).toContain('<mark>React</mark> is powerful and <mark>React</mark>')
    })

    it('keeps two distant matches as separate snippets', () => {
      const h = new Highlighter(3)
      // 'React' at 0 (len 5), 'fast' at 30 (len 4), contextWindow=3
      // window A: [0, 8], window B: [27, 37]
      // gap = 27 - 8 = 19 > 0 → no merge → 2 snippets
      const text = 'React and a lot of other text fast'
      const pos0 = text.indexOf('React')  // 0
      const pos1 = text.indexOf('fast')   // 30
      const result = h.highlight(text, [pos0, pos1], [5, 4])
      expect(result).toHaveLength(2)
    })

    it('merges three adjacent matches into one snippet', () => {
      const h = new Highlighter(5)
      // "a b c" — three 1-char matches at 0, 2, 4
      // windows: [0,6], [0,7 clamped to 5], [-3 clamped to 0, 9 clamped to 5]
      // They all overlap → single snippet
      const text = 'a b c'
      const result = h.highlight(text, [0, 2, 4], [1, 1, 1])
      expect(result).toHaveLength(1)
      expect(result[0]).toContain('<mark>a</mark>')
      expect(result[0]).toContain('<mark>b</mark>')
      expect(result[0]).toContain('<mark>c</mark>')
    })

    it('does NOT produce nested <mark> tags for overlapping match ranges', () => {
      const h = new Highlighter(0)
      // Force two matches at overlapping positions (edge case guard)
      const text = 'abcde'
      // Match at 1 len 3 ("bcd") and match at 2 len 2 ("cd") — overlapping
      const result = h.highlight(text, [1, 2], [3, 2])
      expect(result).toHaveLength(1)
      // Result must NOT contain nested <mark>
      expect(result[0]).not.toMatch(/<mark>[^<]*<mark>/)
    })
  })

  // ── Unicode boundary safety ───────────────────────────────────────────────

  describe('Unicode surrogate boundary safety', () => {
    // '🎉' (U+1F389, PARTY POPPER) is encoded as a surrogate pair:
    //   high surrogate: U+D83C (charCode 55356) at UTF-16 index 2
    //   low  surrogate: U+DF89 (charCode 57225) at UTF-16 index 3
    // Text: 'ab🎉cd'
    //   index: a=0, b=1, [high=2, low=3], c=4, d=5

    it('safeStart: does not split a surrogate pair at window start', () => {
      // Match 'cd' at position 4, length 2, contextWindow = 1
      // raw start = 4 - 1 = 3 → low surrogate → must step back to 2
      const h = new Highlighter(1)
      const text = 'ab\uD83C\uDF89cd'  // 'ab🎉cd'
      const result = h.highlight(text, [4], [2])
      // Window must start at index 2 (high surrogate) not 3 (low surrogate)
      // So '🎉' is included intact
      expect(result[0]).toContain('🎉')
      expect(result[0]).toBe('🎉<mark>cd</mark>')
    })

    it('safeEnd: does not split a surrogate pair at window end', () => {
      // Match 'b' at position 1, length 1, contextWindow = 1
      // raw end = 1 + 1 + 1 = 3 → code before end (index 2) is high surrogate → must step to 4
      const h = new Highlighter(1)
      const text = 'ab\uD83C\uDF89cd'  // 'ab🎉cd'
      // pos=1 (b), len=1, contextWindow=1
      // rawStart = max(0, 1 - 1) = 0
      // rawEnd = min(6, 1 + 1 + 1) = 3 → charCodeAt(2) = 0xD83C (high surrogate) → safeEnd → 4
      const result = h.highlight(text, [1], [1])
      // Snippet: text.slice(0, 4) = 'ab🎉' with mark on 'b'
      expect(result[0]).toBe('a<mark>b</mark>🎉')
    })

    it('handles CJK characters without splitting (single code unit per char)', () => {
      // CJK characters are in the BMP, so no surrogate issues — but verify they work
      // '你好React世界' — each CJK char is 1 UTF-16 code unit
      const text = '你好React世界'
      // R=2, e=3, a=4, c=5, t=6 → 'React' at index 2, length 5
      const h = new Highlighter(2)
      const result = h.highlight(text, [2], [5])
      // start = max(0, 2-2) = 0 → 2 CJK chars before = '你好'; end = min(9, 2+5+2) = 9 → 2 CJK chars after = '世界'
      expect(result[0]).toBe('你好<mark>React</mark>世界')
    })

    it('handles emoji in the middle of text without corruption', () => {
      // Text: 'Hello 🌍 World' — '🌍' at UTF-16 index 6-7
      // 'World' starts at index 9
      const text = 'Hello \uD83C\uDF0D World'
      // 'World' at index 9, length 5, contextWindow = 2
      const h = new Highlighter(2)
      const result = h.highlight(text, [9], [5])
      // raw start = 9 - 2 = 7 → charCode at 7 = 0xDF0D (low surrogate) → step to 6
      expect(result[0]).toContain('🌍')
      expect(result[0]).toBe('🌍 <mark>World</mark>')
    })

    it('handles emoji in matched term itself', () => {
      // Emoji as part of the matched text — must not corrupt the <mark> content
      const text = '🚀 launch'
      // If '🚀' is at 0-1 and 'launch' starts at 3
      const h = new Highlighter(0)
      const result = h.highlight(text, [3], [6])
      expect(result[0]).toBe('<mark>launch</mark>')
    })
  })

  // ── edge cases ────────────────────────────────────────────────────────────

  describe('edge cases', () => {
    it('handles match at position 0 (beginning of text)', () => {
      const h = new Highlighter(10)
      const result = h.highlight('hello world', [0], [5])
      expect(result[0]).toContain('<mark>hello</mark>')
    })

    it('handles match at end of text', () => {
      const h = new Highlighter(10)
      const text = 'goodbye world'
      const result = h.highlight(text, [8], [5])
      expect(result[0]).toContain('<mark>world</mark>')
    })

    it('handles contextWindow = 0 (only the matched term)', () => {
      const h = new Highlighter(0)
      const result = h.highlight('hello world', [6], [5])
      expect(result[0]).toBe('<mark>world</mark>')
    })

    it('handles single character match', () => {
      const h = new Highlighter(1)
      const result = h.highlight('abc', [1], [1])
      expect(result[0]).toBe('a<mark>b</mark>c')
    })

    it('extra term lengths are ignored if shorter than matchPositions', () => {
      // Safety: take min(matchPositions.length, termLengths.length)
      const h = new Highlighter(0)
      const result = h.highlight('hello world', [0, 6], [5]) // only 1 length for 2 positions
      expect(result).toHaveLength(1) // only 1 match processed
      expect(result[0]).toBe('<mark>hello</mark>')
    })
  })
})
