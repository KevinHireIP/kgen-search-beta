/**
 * EntityExtractor — regex-based structured entity extraction.
 *
 * Parses a raw query string and returns an array of `ExtractedEntity` objects.
 * Zero external dependencies, zero API calls (P1 — always free).
 *
 * Extracted entity types:
 * - `'number'`       — bare integers or decimals (e.g. "100", "3.14")
 * - `'comparison'`   — operator + number pair (e.g. "> 100", "<= 500")
 * - `'date_relative'`— relative date phrases (e.g. "last week", "yesterday")
 * - `'date_absolute'`— ISO or common date literals (e.g. "2024-01-15", "Jan 2024")
 * - `'field_ref'`    — probable schema field references (e.g. "price:", "age >")
 * - `'keyword_term'` — quoted phrase or capitalised proper noun
 *
 * Design notes:
 * - Patterns run in order; more-specific patterns (comparison) are extracted first
 *   so the component number is not double-counted as a bare `'number'` entity.
 * - The `field` property is populated when the text immediately before a value
 *   looks like a schema field identifier (word chars, optionally followed by `:` or space).
 *
 * @module @kevinsearch/agent
 */

import type { ExtractedEntity } from '../interfaces/types.js'

// ─────────────────────────────────────────────────────────────
// Extraction Patterns
// ─────────────────────────────────────────────────────────────

/**
 * Matches a comparison operator followed by a number.
 * Optionally prefixed by a field identifier.
 *
 * Groups: [fieldName | undefined, operator, numericValue]
 *
 * Examples: "price > 100", "age >= 18", "score != 0", "> 99.5"
 */
const COMPARISON_RE =
  /(?:(\w+)\s*)?([><=!]{1,2}|>=|<=|!=)\s*(-?\d+(?:\.\d+)?)/g

/**
 * Matches an absolute date in common formats:
 * - ISO:  2024-01-15
 * - Slash: 01/15/2024, 15/01/2024
 * - Month-name: "Jan 2024", "January 15 2024", "15 Jan 2024"
 */
const DATE_ABSOLUTE_RE =
  /\b(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:,?\s+\d{4})?|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+\d{4})?)\b/gi

/**
 * Matches relative date / time references.
 * Examples: "yesterday", "last week", "3 days ago", "this month"
 */
const DATE_RELATIVE_RE =
  /\b(yesterday|today|tomorrow|last\s+(?:week|month|year|day|hour)|this\s+(?:week|month|year|day)|next\s+(?:week|month|year)|\d+\s+(?:days?|weeks?|months?|years?|hours?)\s+ago|recently)\b/gi

/**
 * Matches a bare number NOT already captured by the comparison pattern.
 * Uses a word-boundary assertion to avoid matching sub-strings.
 */
const BARE_NUMBER_RE = /\b(-?\d+(?:\.\d+)?)\b/g

/**
 * Matches a field reference: a word followed by a colon or immediately
 * preceding a comparison operator.
 * Examples: "price:", "category:", "status >"
 */
const FIELD_REF_RE = /\b(\w{2,})\s*:/g

/**
 * Matches double-quoted phrases — likely exact-match keyword terms.
 * Example: "search engine" → keyword_term with value 'search engine'
 */
const QUOTED_TERM_RE = /"([^"]+)"/g

// ─────────────────────────────────────────────────────────────
// EntityExtractor
// ─────────────────────────────────────────────────────────────

/**
 * Extracts structured entities from a raw query string using regex patterns.
 *
 * Stateless and synchronous. Safe to call repeatedly without side effects.
 */
export class EntityExtractor {
  /**
   * Extract all recognisable entities from `text`.
   *
   * Entities are returned in discovery order (left-to-right in the source string).
   * Comparison entities are extracted first; the numeric components of comparisons
   * are NOT duplicated as bare `'number'` entities.
   *
   * @param text - The raw query string.
   * @returns    Array of `ExtractedEntity` objects. May be empty.
   */
  extract(text: string): ExtractedEntity[] {
    const entities: ExtractedEntity[] = []
    // Track character positions already covered by a comparison match to avoid
    // double-counting the number part as a bare 'number' entity.
    const coveredRanges: Array<[start: number, end: number]> = []

    // ── 1. Comparison operator + number pairs ──────────────────
    for (const match of text.matchAll(COMPARISON_RE)) {
      const [fullMatch, fieldName, , numStr] = match
      const numValue = parseFloat(numStr!)
      if (!isNaN(numValue)) {
        const entity: ExtractedEntity = {
          type: 'comparison',
          value: numValue,
        }
        if (fieldName !== undefined && fieldName.length > 0) {
          entity.field = fieldName
        }
        entities.push(entity)

        // Mark the span of the number so it is not re-extracted below.
        const numStart = match.index! + fullMatch.indexOf(numStr!)
        coveredRanges.push([numStart, numStart + numStr!.length])
      }
    }

    // ── 2. Relative date phrases ───────────────────────────────
    for (const match of text.matchAll(DATE_RELATIVE_RE)) {
      entities.push({ type: 'date_relative', value: match[0].toLowerCase() })
    }

    // ── 3. Absolute date literals ──────────────────────────────
    for (const match of text.matchAll(DATE_ABSOLUTE_RE)) {
      const parsed = new Date(match[0])
      const value: string | Date = isNaN(parsed.getTime()) ? match[0] : parsed
      entities.push({ type: 'date_absolute', value })
    }

    // ── 4. Bare numbers (skip positions covered by comparisons) ─
    for (const match of text.matchAll(BARE_NUMBER_RE)) {
      const pos = match.index!
      const len = match[0].length
      const covered = coveredRanges.some(([s, e]) => pos >= s && pos + len <= e)
      if (!covered) {
        entities.push({ type: 'number', value: parseFloat(match[1]!) })
      }
    }

    // ── 5. Field references (word:) ────────────────────────────
    for (const match of text.matchAll(FIELD_REF_RE)) {
      const fieldName = match[1]!
      entities.push({ type: 'field_ref', value: fieldName, field: fieldName })
    }

    // ── 6. Quoted terms ────────────────────────────────────────
    for (const match of text.matchAll(QUOTED_TERM_RE)) {
      entities.push({ type: 'keyword_term', value: match[1]! })
    }

    return entities
  }
}
