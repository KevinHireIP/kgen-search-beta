import type { IMatcher } from './IMatcher.js'

/** Logical operator used to combine matchers in a `CompositeScanner`. */
export type ScanOperator = 'and' | 'or'

/**
 * Combines multiple `IMatcher` instances into a single composite matcher
 * using short-circuit (lazy) evaluation.
 *
 * ### Short-circuit semantics (P5 — Algorithm Correctness)
 *
 * | Operator | JS method | Short-circuits when |
 * |----------|-----------|---------------------|
 * | `'and'`  | `Array.every()` | First matcher returns `false` — stops immediately, skips remaining |
 * | `'or'`   | `Array.some()`  | First matcher returns `true` — stops immediately, skips remaining |
 *
 * This is important for performance: place the **cheapest / most-selective**
 * matchers first in the array. For example, put `ExactMatcher` before
 * `TrigramMatcher` in an AND chain — if the exact check fails immediately,
 * the expensive trigram computation is never reached.
 *
 * ### Empty array behaviour (vacuous logic)
 * - `[]` with `'and'` → `true`  (`Array.every()` on empty = vacuously true)
 * - `[]` with `'or'`  → `false` (`Array.some()` on empty = vacuously false)
 *
 * ### Example
 * ```typescript
 * // Must match both: starts with 'react' AND sounds like 'react'
 * const m = new CompositeScanner([
 *   new GlobMatcher('react*'),
 *   new PhoneticMatcher('react'),
 * ], 'and')
 * m.match('reactivity') // true
 * m.match('angular')    // false (GlobMatcher short-circuits immediately)
 *
 * // Must match either: exact 'ts' OR glob '*.ts'
 * const ext = new CompositeScanner([
 *   new ExactMatcher('.ts'),
 *   new GlobMatcher('*.ts'),
 * ], 'or')
 * ext.match('index.ts') // true (GlobMatcher matched)
 * ext.match('index.js') // false
 * ```
 */
export class CompositeScanner implements IMatcher {
  constructor(
    private readonly matchers: readonly IMatcher[],
    private readonly operator: ScanOperator = 'and',
  ) {}

  match(text: string): boolean {
    if (this.operator === 'or') {
      // Short-circuits on first true — Array.some() stops at the first truthy return
      return this.matchers.some((m) => m.match(text))
    }
    // Short-circuits on first false — Array.every() stops at the first falsy return
    return this.matchers.every((m) => m.match(text))
  }
}
