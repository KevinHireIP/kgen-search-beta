// @kevinsearch/scan — public API
// Phase 2, Nhịp 1: Matchers + CompositeScanner

// Core matcher interface
export type { IMatcher } from './matchers/IMatcher.js'

// Pattern matchers
export { ExactMatcher } from './matchers/ExactMatcher.js'
export type { ExactMatcherOptions } from './matchers/ExactMatcher.js'

export { GlobMatcher, globToRegex } from './matchers/GlobMatcher.js'
export type { GlobMatcherOptions } from './matchers/GlobMatcher.js'

export { RegexMatcher, assertSafeRegex } from './matchers/RegexMatcher.js'
export type { RegexMatcherOptions } from './matchers/RegexMatcher.js'

// Phonetic matcher
export { PhoneticMatcher, soundex } from './matchers/PhoneticMatcher.js'

// Trigram similarity matcher (pg_trgm compatible)
export { TrigramMatcher, computeTrigrams, jaccardSimilarity } from './matchers/TrigramMatcher.js'

// Composite (AND / OR with short-circuit)
export { CompositeScanner } from './matchers/CompositeScanner.js'
export type { ScanOperator } from './matchers/CompositeScanner.js'

// ─── Phase 2 Nhịp 2 — Scanners ────────────────────────────────────────────────

// Core scanner interface
export type { IScanner } from './scanners/IScanner.js'

// Document-level scanners
export { JSONPathScanner } from './scanners/JSONPathScanner.js'
export { RangeScanner } from './scanners/RangeScanner.js'
export type { RangeScannerOptions } from './scanners/RangeScanner.js'
export { ExistenceScanner } from './scanners/ExistenceScanner.js'

// Internal path utility (exported for adapter authors who need path resolution)
export { resolvePathValue } from './scanners/RangeScanner.js'

// ─── Phase 2 Nhịp 2B — Fuzzy + Phonetic matchers ──────────────────────────────

// Levenshtein (edit distance) matcher — Wagner-Fischer 1974
export { LevenshteinMatcher, levenshtein } from './matchers/LevenshteinMatcher.js'

// Jaro-Winkler (similarity) matcher — Jaro 1989, Winkler 1990
export { JaroWinklerMatcher, jaro, jaroWinkler } from './matchers/JaroWinklerMatcher.js'

// Double Metaphone (phonetic) matcher — Philips 2000
export { DoubleMetaphoneMatcher, doubleMetaphone } from './matchers/DoubleMetaphoneMatcher.js'

// ─── Phase 2 Nhịp 3 — Scan Engine ────────────────────────────────────────────

export { ScanEngine } from './ScanEngine.js'
export type { ScanEngineOptions } from './ScanEngine.js'

