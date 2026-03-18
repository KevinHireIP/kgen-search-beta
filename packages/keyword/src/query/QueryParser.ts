import type { ParsedQuery } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// AST node types for the keyword query language
// ─────────────────────────────────────────────────────────────

/** Discriminated union tag for all AST nodes. */
export type QueryNodeType = 'term' | 'phrase' | 'wildcard' | 'and' | 'or' | 'not'

/** A single search term (simple mode). */
export interface TermNode {
  type: 'term'
  value: string
}

/** Exact phrase wrapped in double quotes — e.g. `"hello world"`. */
export interface PhraseNode {
  type: 'phrase'
  value: string
}

/** Prefix wildcard — e.g. `react*`. The `*` is stripped; `prefix` holds the stem. */
export interface WildcardNode {
  type: 'wildcard'
  prefix: string
}

/** Boolean AND — both children must match. */
export interface AndNode {
  type: 'and'
  left: QueryASTNode
  right: QueryASTNode
}

/** Boolean OR — at least one child must match. */
export interface OrNode {
  type: 'or'
  left: QueryASTNode
  right: QueryASTNode
}

/** Boolean NOT — matches left but excludes right. */
export interface NotNode {
  type: 'not'
  include: QueryASTNode
  exclude: QueryASTNode
}

/** Union of all possible AST node types. */
export type QueryASTNode =
  | TermNode
  | PhraseNode
  | WildcardNode
  | AndNode
  | OrNode
  | NotNode

// ─────────────────────────────────────────────────────────────
// Query modes
// ─────────────────────────────────────────────────────────────

export type QueryMode = 'simple' | 'boolean' | 'phrase' | 'wildcard'

/**
 * Translates a raw search string into a `ParsedQuery` (from `@kevinsearch/core`).
 *
 * ### Four modes
 *
 * | Mode | Detection rule | Example |
 * |------|---------------|---------|
 * | `phrase` | Entire input wrapped in `"..."` | `"hello world"` |
 * | `wildcard` | Any token ends with `*` | `react*` |
 * | `boolean` | Contains uppercase `AND`, `OR`, or `NOT` operator | `react AND node NOT angular` |
 * | `simple` | Default fallback — plain text | `react developer` |
 *
 * ### Simple mode semantics
 * Simple mode treats all terms as **implicit AND** — every term must match.
 * This matches user expectation: typing more words narrows results (intersection).
 * The returned AST is a left-folded `AndNode` chain.
 *
 * ### Mode detection priority
 * 1. Phrase (entire string is quoted)
 * 2. Boolean (contains AND/OR/NOT as standalone uppercase words)
 * 3. Wildcard (any token ends with `*`)
 * 4. Simple (fallback)
 *
 * ### ParsedQuery contract
 * - `terms`: flat list of all non-operator terms (for BM25 lookup in InvertedIndex)
 * - `ast`: the full AST tree (for boolean/phrase/wildcard evaluation)
 *
 * @example
 * ```typescript
 * const parser = new QueryParser()
 *
 * // Simple mode — implicit AND
 * parser.parse('react developer')
 * // → { terms: ['react', 'developer'], ast: { type: 'and', left: {type:'term', value:'react'}, right: {type:'term', value:'developer'} } }
 *
 * // Phrase mode
 * parser.parse('"hello world"')
 * // → { terms: ['hello world'], ast: { type: 'phrase', value: 'hello world' } }
 *
 * // Boolean mode
 * parser.parse('react AND node NOT angular')
 * // → { terms: ['react', 'node', 'angular'], ast: { type: 'not', include: { type: 'and', ... }, exclude: { type: 'term', value: 'angular' } } }
 *
 * // Wildcard mode
 * parser.parse('react*')
 * // → { terms: ['react'], ast: { type: 'wildcard', prefix: 'react' } }
 * ```
 */
export class QueryParser {
  /**
   * Parses a raw query string into a `ParsedQuery`.
   * Returns `{ terms: [], ast: undefined }` for empty/whitespace-only input.
   */
  parse(raw: string): ParsedQuery {
    const trimmed = raw.trim()
    if (trimmed.length === 0) {
      return { terms: [] }
    }

    const mode = this.detectMode(trimmed)

    switch (mode) {
      case 'phrase':
        return this.parsePhrase(trimmed)
      case 'boolean':
        return this.parseBoolean(trimmed)
      case 'wildcard':
        return this.parseWildcard(trimmed)
      default:
        return this.parseSimple(trimmed)
    }
  }

  /**
   * Returns the detected query mode for the given trimmed input.
   * Exposed for testing and for callers that need to know the mode before parsing.
   */
  detectMode(input: string): QueryMode {
    // 1. Phrase: entire input wrapped in quotes
    if (input.startsWith('"') && input.endsWith('"') && input.length >= 2) {
      return 'phrase'
    }

    // 2. Boolean: contains standalone AND, OR, or NOT (uppercase, word boundaries)
    // Uses word boundary to avoid matching "android" or "sandstorm"
    if (/\b(AND|OR|NOT)\b/.test(input)) {
      return 'boolean'
    }

    // 3. Wildcard: any whitespace-delimited token ends with *
    const tokens = input.split(/\s+/)
    if (tokens.some((t) => t.endsWith('*') && t.length > 1)) {
      return 'wildcard'
    }

    // 4. Simple (default)
    return 'simple'
  }

  // ── mode parsers ──────────────────────────────────────────────────────────

  private parsePhrase(input: string): ParsedQuery {
    // Strip surrounding quotes
    const value = input.slice(1, -1)
    const ast: PhraseNode = { type: 'phrase', value }
    return {
      terms: value.length > 0 ? [value] : [],
      ast: ast as unknown as Record<string, unknown>,
    }
  }

  private parseSimple(input: string): ParsedQuery {
    const tokens = input.split(/\s+/).filter((t) => t.length > 0)
    if (tokens.length === 0) return { terms: [] }

    const termNodes: TermNode[] = tokens.map((t) => ({ type: 'term' as const, value: t }))

    // Left-fold into AND chain: a AND b AND c
    let ast: QueryASTNode = termNodes[0]!
    for (let i = 1; i < termNodes.length; i++) {
      ast = { type: 'and', left: ast, right: termNodes[i]! }
    }

    return {
      terms: tokens,
      ast: ast as unknown as Record<string, unknown>,
    }
  }

  private parseWildcard(input: string): ParsedQuery {
    const tokens = input.split(/\s+/).filter((t) => t.length > 0)
    const terms: string[] = []

    const nodes: QueryASTNode[] = tokens.map((t) => {
      if (t.endsWith('*') && t.length > 1) {
        const prefix = t.slice(0, -1)
        terms.push(prefix)
        return { type: 'wildcard', prefix } as WildcardNode
      }
      terms.push(t)
      return { type: 'term', value: t } as TermNode
    })

    // Left-fold into AND chain (same as simple for multi-token wildcard queries)
    let ast: QueryASTNode = nodes[0]!
    for (let i = 1; i < nodes.length; i++) {
      ast = { type: 'and', left: ast, right: nodes[i]! }
    }

    return {
      terms,
      ast: ast as unknown as Record<string, unknown>,
    }
  }

  /**
   * Recursive-descent boolean parser.
   *
   * Grammar (precedence low → high):
   * ```
   * expr     → orExpr
   * orExpr   → notExpr ( 'OR' notExpr )*
   * notExpr  → andExpr ( 'NOT' andExpr )*
   * andExpr  → primary ( 'AND' primary )*
   * primary  → TERM | PHRASE | WILDCARD
   * ```
   *
   * NOT is modeled as `{ type: 'not', include, exclude }` where `include` is
   * the left operand. This avoids standalone NOT without context.
   *
   * Precedence: AND > NOT > OR (standard boolean search convention).
   */
  private parseBoolean(input: string): ParsedQuery {
    const rawTokens = this.tokenizeBooleanInput(input)
    const terms: string[] = []
    let pos = 0

    const peek = (): string | undefined => rawTokens[pos]
    const advance = (): string => rawTokens[pos++]!

    const parsePrimary = (): QueryASTNode => {
      const token = advance()
      if (token === undefined) {
        // Graceful fallback for trailing operator
        return { type: 'term', value: '' }
      }
      if (token.startsWith('"') && token.endsWith('"') && token.length >= 2) {
        const value = token.slice(1, -1)
        if (value.length > 0) terms.push(value)
        return { type: 'phrase', value }
      }
      if (token.endsWith('*') && token.length > 1) {
        const prefix = token.slice(0, -1)
        terms.push(prefix)
        return { type: 'wildcard', prefix }
      }
      terms.push(token)
      return { type: 'term', value: token }
    }

    const parseAnd = (): QueryASTNode => {
      let left = parsePrimary()
      while (peek() === 'AND') {
        advance() // consume AND
        const right = parsePrimary()
        left = { type: 'and', left, right }
      }
      return left
    }

    const parseNot = (): QueryASTNode => {
      let left = parseAnd()
      while (peek() === 'NOT') {
        advance() // consume NOT
        const right = parseAnd()
        left = { type: 'not', include: left, exclude: right }
      }
      return left
    }

    const parseOr = (): QueryASTNode => {
      let left = parseNot()
      while (peek() === 'OR') {
        advance() // consume OR
        const right = parseNot()
        left = { type: 'or', left, right }
      }
      return left
    }

    if (rawTokens.length === 0) return { terms }

    const ast = parseOr()
    return {
      terms,
      ast: ast as unknown as Record<string, unknown>,
    }
  }

  /**
   * Splits boolean input into tokens, preserving quoted phrases as single tokens.
   * E.g. `react AND "hello world" NOT angular` → `['react', 'AND', '"hello world"', 'NOT', 'angular']`
   */
  private tokenizeBooleanInput(input: string): string[] {
    const tokens: string[] = []
    let i = 0
    while (i < input.length) {
      // Skip whitespace
      if (input[i] === ' ') { i++; continue }

      // Quoted phrase
      if (input[i] === '"') {
        const end = input.indexOf('"', i + 1)
        if (end !== -1) {
          tokens.push(input.slice(i, end + 1))
          i = end + 1
        } else {
          // Unterminated quote — take rest as plain text
          tokens.push(input.slice(i + 1))
          break
        }
        continue
      }

      // Word token (delimited by whitespace)
      let j = i
      while (j < input.length && input[j] !== ' ' && input[j] !== '"') j++
      tokens.push(input.slice(i, j))
      i = j
    }
    return tokens
  }
}
