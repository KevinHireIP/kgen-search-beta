/**
 * Extracts contextual snippets from a text string and wraps matched terms in
 * `<mark>…</mark>` tags.
 *
 * ### Position contract
 * `matchPositions` are UTF-16 code unit offsets produced by `Intl.Segmenter`
 * (via `Tokenizer`). Because `String.prototype.slice()` operates on UTF-16 code
 * units, slicing at these positions is always safe for the match boundaries
 * themselves.
 *
 * ### Unicode safety at context-window boundaries
 * When the context window is expanded (`pos − contextWindow`), the computed
 * boundary may land inside a UTF-16 surrogate pair (high surrogate U+D800–U+DBFF
 * followed by low surrogate U+DC00–U+DFFF). A lone surrogate is invalid Unicode.
 * `Highlighter` adjusts the boundary:
 * - **Start boundary**: if the code unit at `start` is a low surrogate (second
 *   half of a pair), step back one position to include the high surrogate.
 * - **End boundary**: if the code unit just before `end` is a high surrogate
 *   (first half of a pair), step forward one position to include the low surrogate.
 *
 * ### Merge logic
 * If two keyword windows overlap (i.e. the gap between the end of one keyword
 * and the start of the next is less than `contextWindow`), their expanded
 * context windows will overlap and are merged into a single snippet. This
 * prevents duplicate context text and avoids any risk of nested `<mark>` tags.
 *
 * Nested `<mark>` tags are also prevented at the match level: if two match
 * ranges overlap in the text (e.g. both index at the same position), they
 * are merged before rendering.
 *
 * ### Example
 * ```typescript
 * const h = new Highlighter(20)
 * h.highlight('React is a great library for React developers', [0, 32], [5, 5])
 * // → ['<mark>React</mark> is a great library for <mark>React</mark> developers']
 * // (merged into one snippet because both windows overlap within 20-char context)
 * ```
 *
 * @param contextWindow  Characters of surrounding context to include on each
 *                       side of a match. Default: 20.
 */

/**
 * HTML-escape characters that have special meaning in HTML body context.
 * Applied to all document-sourced text before embedding in `<mark>` output
 * to prevent XSS when the snippet is rendered via `innerHTML`.
 *
 * Escape order: `&` first — prevents double-escaping of `<` and `>`.
 *
 * @internal
 */
function escapeHTML(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export class Highlighter {
  constructor(private readonly contextWindow: number = 20) {}

  /**
   * Produces an array of highlighted snippets for one text field.
   *
   * @param text           Full field text.
   * @param matchPositions UTF-16 start offsets of each matched term (from Tokenizer positions).
   * @param termLengths    Parallel array: UTF-16 length of each matched term.
   * @returns              Array of snippet strings. Empty array when `matchPositions` is empty.
   */
  highlight(text: string, matchPositions: number[], termLengths: number[]): string[] {
    if (matchPositions.length === 0) return []

    // ── 1. Build (start, end, matches[]) windows for each match ──────────────
    interface MatchRange { pos: number; len: number }
    interface Window { start: number; end: number; matches: MatchRange[] }

    const len = Math.min(matchPositions.length, termLengths.length)
    const windows: Window[] = []

    for (let i = 0; i < len; i++) {
      const pos = matchPositions[i]!
      const termLen = termLengths[i]!
      const rawStart = Math.max(0, pos - this.contextWindow)
      const rawEnd = Math.min(text.length, pos + termLen + this.contextWindow)
      windows.push({
        start: this.safeStart(text, rawStart),
        end: this.safeEnd(text, rawEnd),
        matches: [{ pos, len: termLen }],
      })
    }

    // ── 2. Sort windows by start position ─────────────────────────────────────
    windows.sort((a, b) => a.start - b.start)

    // ── 3. Merge overlapping windows ──────────────────────────────────────────
    const merged: Window[] = []
    for (const w of windows) {
      const last = merged[merged.length - 1]
      if (last !== undefined && last.end >= w.start) {
        // Extend window and collect all matches
        last.end = Math.max(last.end, w.end)
        last.matches.push(...w.matches)
      } else {
        merged.push({ start: w.start, end: w.end, matches: [...w.matches] })
      }
    }

    // ── 4. Build each snippet ─────────────────────────────────────────────────
    const snippets: string[] = []
    for (const window of merged) {
      snippets.push(this.buildSnippet(text, window.start, window.end, window.matches))
    }
    return snippets
  }

  // ── private helpers ────────────────────────────────────────────────────────

  /**
   * Renders one merged window as a snippet string with `<mark>` tags.
   * Overlapping matches within the window are merged before rendering
   * to guarantee zero nested `<mark>` tags.
   */
  private buildSnippet(
    text: string,
    winStart: number,
    winEnd: number,
    matches: Array<{ pos: number; len: number }>,
  ): string {
    // Sort matches by position
    const sorted = [...matches].sort((a, b) => a.pos - b.pos)

    // Merge overlapping match ranges (prevents nested <mark>)
    const merged: Array<{ start: number; end: number }> = []
    for (const m of sorted) {
      const mStart = m.pos
      const mEnd = m.pos + m.len
      const last = merged[merged.length - 1]
      if (last !== undefined && mStart < last.end) {
        last.end = Math.max(last.end, mEnd)
      } else {
        merged.push({ start: mStart, end: mEnd })
      }
    }

    // Assemble: prefix + <mark>term</mark> for each match + suffix
    // All document-sourced text is HTML-escaped to prevent XSS (W-01 audit fix).
    let result = ''
    let cursor = winStart
    for (const range of merged) {
      // Text before this match (clamped to window)
      if (range.start > cursor) {
        result += escapeHTML(text.slice(cursor, range.start))
      }
      // Marked term (clamped to window boundaries)
      const markStart = Math.max(range.start, winStart)
      const markEnd = Math.min(range.end, winEnd)
      result += '<mark>' + escapeHTML(text.slice(markStart, markEnd)) + '</mark>'
      cursor = markEnd
    }
    // Remaining text after last match
    if (cursor < winEnd) {
      result += escapeHTML(text.slice(cursor, winEnd))
    }
    return result
  }

  /**
   * Adjusts a start boundary so it does not split a surrogate pair.
   * If `pos` falls on a low surrogate (U+DC00–U+DFFF), step back one
   * code unit to include the preceding high surrogate.
   */
  private safeStart(text: string, pos: number): number {
    if (pos <= 0) return 0
    const code = text.charCodeAt(pos)
    // Low surrogate — step back to include the high surrogate
    if (code >= 0xdc00 && code <= 0xdfff) return pos - 1
    return pos
  }

  /**
   * Adjusts an end boundary so it does not split a surrogate pair.
   * If the code unit just before `pos` is a high surrogate (U+D800–U+DBFF),
   * step forward one code unit to include the following low surrogate.
   */
  private safeEnd(text: string, pos: number): number {
    if (pos >= text.length) return text.length
    const code = text.charCodeAt(pos - 1)
    // High surrogate — step forward to include the low surrogate
    if (code >= 0xd800 && code <= 0xdbff) return pos + 1
    return pos
  }
}
