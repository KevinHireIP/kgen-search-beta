/**
 * IntentDetector — heuristic-based query intent classification.
 *
 * Uses regex patterns and keyword lists to classify a search query into an
 * `IntentType` WITHOUT calling any LLM or external API (P1 — zero cost).
 *
 * Classification priority (first match wins, highest specificity first):
 *   1. aggregate  — "how many", "count", "total", "sum", "average", "group by"
 *   2. temporal   — time keywords: "yesterday", "last week", "today", "this month", etc.
 *   3. filter     — comparison operators: >, <, >=, <=, =, !=, "between", "not in", "in ("
 *   4. scan       — structural/glob patterns: "*.ts", "regex:/", "starts with", "contains"
 *   5. semantic   — meaning-based markers: "about", "similar to", "like", "related to", "meaning"
 *   6. keyword    — all other queries with ≥1 "real" word (high confidence)
 *   7. unclear    — very short (< 3 chars trimmed) or only stop-words / punctuation
 *
 * @module @kevinsearch/agent
 */

import type { IntentType } from '../interfaces/types.js'

// ─────────────────────────────────────────────────────────────
// Pattern Definitions
// ─────────────────────────────────────────────────────────────

/** Matches aggregate / counting intent. */
const AGGREGATE_RE =
  /\b(how\s+many|count|total|sum|average|avg|group\s+by|tally|number\s+of)\b/i

/**
 * Matches temporal intent.
 * Covers relative expressions and date-related keywords.
 */
const TEMPORAL_RE =
  /\b(yesterday|last\s+(week|month|year|day|hour)|this\s+(week|month|year|day)|today|tomorrow|next\s+(week|month|year)|since|before|after|between\s+\d|ago|recently|latest|newest|oldest|created\s+(at|on|before|after)|updated\s+(at|on|before|after))\b/i

/**
 * Matches filter / field-constraint intent.
 * Covers numeric comparisons and set membership operators.
 */
const FILTER_RE =
  /([><=!]{1,2}|>=|<=|!=|\bnot\s+in\b|\bin\s*\(|\bbetween\b|\bis\s+(null|not\s+null|true|false)\b)/i

/**
 * Matches scan / structural / pattern-based intent.
 * Covers glob patterns, regex markers, and structural keywords.
 */
const SCAN_RE =
  /(\*\.\w+|regex:|\/.*\/[gimsuy]*|\bstarts?\s+with\b|\bendings?\s+with\b|\bends?\s+with\b|\bcontains?\b|\bmatches?\b|\bglob\b|\bpattern\b|\blike\b(?!\s+\w+\s+about))/i

/**
 * Matches semantic / meaning-based intent.
 * "like" alone could be SQL-filter; we only trigger here when used as "similar/meaning" context.
 */
const SEMANTIC_RE =
  /\b(about|similar\s+to|related\s+to|meaning\s+of|concept\s+of|understanding|explain|describe|definition\s+of|what\s+is)\b/i

/** A query must have at least one "real" word (≥2 alpha chars) to be 'keyword'. */
const HAS_REAL_WORD_RE = /[a-zA-Z]{2,}/

// ─────────────────────────────────────────────────────────────
// IntentDetector
// ─────────────────────────────────────────────────────────────

/**
 * Classifies the intent of a search query using regex heuristics.
 *
 * This class is synchronous and stateless — safe to call from any context.
 * No LLM, no external I/O, no side effects.
 */
export class IntentDetector {
  /**
   * Detect the most likely intent of a search query.
   *
   * Returns `'unclear'` only when the query is too short or contains
   * no recognisable token patterns.
   *
   * @param text - The raw query string as typed by the user.
   * @returns    An `IntentType` describing the detected intent.
   */
  detect(text: string): IntentType {
    const trimmed = text.trim()

    if (trimmed.length < 3) return 'unclear'

    // Priority order: most-specific first.
    if (AGGREGATE_RE.test(trimmed)) return 'aggregate'
    if (TEMPORAL_RE.test(trimmed)) return 'temporal'
    if (FILTER_RE.test(trimmed)) return 'filter'
    if (SCAN_RE.test(trimmed)) return 'scan'
    if (SEMANTIC_RE.test(trimmed)) return 'semantic'

    if (HAS_REAL_WORD_RE.test(trimmed)) return 'keyword'

    return 'unclear'
  }
}
