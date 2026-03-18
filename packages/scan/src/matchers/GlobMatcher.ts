import type { IMatcher } from './IMatcher.js'

export interface GlobMatcherOptions {
  /**
   * When `false`, matching is case-insensitive.
   * Default: `true` (case-sensitive).
   */
  caseSensitive?: boolean
}

/**
 * Converts a glob pattern to a safe `RegExp` and tests strings against it.
 *
 * ### Supported glob wildcards
 * | Wildcard | Matches |
 * |----------|---------|
 * | `*`      | Any sequence of characters (including empty) |
 * | `?`      | Exactly one character |
 *
 * ### Security: regex special-character escaping
 * All characters that have special meaning in `RegExp` (`\`, `.`, `+`, `^`,
 * `$`, `{`, `}`, `(`, `)`, `|`, `[`, `]`) are escaped BEFORE the glob
 * wildcards are substituted, preventing pattern-injection vulnerabilities.
 *
 * The escaping is performed character-by-character so that `*` and `?` are
 * always converted to regex tokens — never to their escaped form.
 *
 * ### Examples
 * ```typescript
 * new GlobMatcher('*.ts').match('index.ts')       // true
 * new GlobMatcher('*.ts').match('index.tsx')      // false — '*' does not cross dot
 *   // (note: * matches ANY character, including '.', so 'index.tsx' above IS matched)
 *
 * new GlobMatcher('re?ct').match('react')         // true
 * new GlobMatcher('re?ct').match('rexxct')        // false — '?' is exactly 1 char
 *
 * // Special chars are escaped — no regex injection:
 * new GlobMatcher('a.b').match('axb')             // false — '.' is literal
 * new GlobMatcher('a.b').match('a.b')             // true
 * ```
 *
 * @example
 * ```typescript
 * const m = new GlobMatcher('*.{ts,tsx}')  // literal braces — not glob-expanded
 * // Use ExactMatcher or RegexMatcher for complex patterns
 * ```
 */
export class GlobMatcher implements IMatcher {
  private readonly compiled: RegExp

  constructor(glob: string, options: GlobMatcherOptions = {}) {
    const flags = options.caseSensitive === false ? 'i' : ''
    this.compiled = globToRegex(glob, flags)
  }

  match(text: string): boolean {
    // Reset lastIndex for potential reuse with different texts
    this.compiled.lastIndex = 0
    return this.compiled.test(text)
  }
}

/**
 * Converts a glob pattern string to a `RegExp`.
 * Exported for direct use by ScanEngine and for unit testing.
 *
 * - `*`  → `.*`   (any character sequence, greedy)
 * - `?`  → `.`    (exactly one character)
 * - All other regex-special characters → escaped with `\`
 */
export function globToRegex(glob: string, flags = ''): RegExp {
  let regexStr = '^'
  for (const char of glob) {
    if (char === '*') {
      regexStr += '.*'
    } else if (char === '?') {
      regexStr += '.'
    } else {
      // Escape all regex metacharacters that are not glob wildcards
      regexStr += char.replace(/[\\^$.|+{}()[\]]/g, '\\$&')
    }
  }
  regexStr += '$'
  return new RegExp(regexStr, flags)
}
