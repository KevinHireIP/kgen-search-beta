# @kevinsearch/scan

> Stream 2: Pattern + structural search — scans live data with no pre-indexing. Constant input-RAM. All operators free.

[![npm](https://img.shields.io/npm/v/@kevinsearch/scan)](https://www.npmjs.com/package/@kevinsearch/scan)
[![License: BUSL-1.1](https://img.shields.io/badge/license-BUSL--1.1-blue.svg)](../../LICENSE)

---

## When to Use Scan vs Keyword

| Scenario | Use | Why |
|----------|-----|-----|
| Full-text search ("senior developer with React") | `@kevinsearch/keyword` | BM25 relevance, stemming, fuzzy |
| Filter by field value (`salary >= 2000`) | `@kevinsearch/scan` | Exact condition, no index needed |
| Pattern matching (`email LIKE '%@gmail.com'`) | `@kevinsearch/scan` | Regex/Glob matcher |
| Structural check (`cv.skills` array contains "React") | `@kevinsearch/scan` | JSONPath + array fan-out |
| Temporal range ("joined in last 90 days") | `@kevinsearch/scan` | RangeScanner on date field |
| Data you cannot pre-index (live config, real-time feeds) | `@kevinsearch/scan` | No `index()` call required |
| 100M+ records with precise filters | `@kevinsearch/scan` + Postgres cursor | O(1) RAM per batch |

**Rule of thumb:** If the user is searching by meaning → Keyword. If the user is filtering by condition → Scan. Combine both via `@kevinsearch/agent` for hybrid routing.

---

## Install

```bash
npm install @kevinsearch/core @kevinsearch/scan @kevinsearch/adapter-memory
```

---

## Quickstart

```typescript
import { ScanEngine } from '@kevinsearch/scan'
import { InMemoryAdapter } from '@kevinsearch/adapter-memory'

const adapter = new InMemoryAdapter()
const engine = new ScanEngine(adapter)

await engine.index([
  { id: '1', name: 'Alice', salary: 3000, skills: ['React', 'TypeScript'], location: 'Hanoi' },
  { id: '2', name: 'Bob',   salary: 1500, skills: ['Vue'],                location: 'Remote' },
  { id: '3', name: 'Carol', salary: 2500, skills: ['React', 'Node.js'],   location: 'Remote' },
])

// Filter: salary >= 2000 AND (skills includes 'React' OR location is 'Remote')
const result = await engine.search({
  raw: '',
  filters: [
    {
      type: 'and',
      children: [
        { type: 'leaf', field: 'salary',   operator: 'gte', value: 2000 },
        {
          type: 'or',
          children: [
            { type: 'leaf', field: 'skills',   operator: 'in',  value: ['React'] },
            { type: 'leaf', field: 'location', operator: 'eq',  value: 'Remote' },
          ],
        },
      ],
    },
  ],
  pagination: { type: 'offset', page: 0, size: 20 },
})

console.log(result.hits.map(h => h.doc.name))  // → ['Alice', 'Carol']
console.log(result.total)                       // → 2
```

---

## Cursor Streaming — How It Works

### Theory: Lazy Evaluation & Batch Processing

Scan never builds an inverted index. Instead, it reads documents **on demand** from the adapter, evaluating each one through the filter pipeline before moving to the next.

### Flow (500-record conveyor belt)

```
Adapter (disk / DB)
        │  cursor(batchSize = 500)
        ▼
┌───────────────────────┐
│  Batch #1  [500 docs] │  ← loaded into RAM
└───────────┬───────────┘
            │  rootScanner.scan(doc)  — per-doc filter evaluation
            ▼
┌───────────────────────────────────────────┐
│  match?  YES → push to matches[]          │
│          NO  → discard (GC eligible)      │
└───────────────────────────────────────────┘
            │
            ▼ (batch released, next batch loaded)
┌───────────────────────┐
│  Batch #2  [500 docs] │
└──────── ... ──────────┘
            │
            ▼
    paginate(matches[])  →  IResult<T>
```

**Plain English:** *"Instead of loading 100 GB of CV data into RAM and filtering it all, the system rolls batches through like a conveyor belt — 500 docs at a time. Input RAM stays flat (O(1) per batch) no matter how large the dataset."*

### Honest Limitation + Safety Cap

Input RAM is constant. **Output RAM is proportional to the number of matches.** Without a guard, 50% of 1M CVs matching `salary > 2000` would push 500K documents into `matches[]` — enough to OOM-kill a server.

**`ScanEngine` has a built-in safety cap: `maxMatches = 10_000` (default).** When the cap is reached, the scan loop stops immediately — like tripping a circuit breaker — and `metadata.matchesCapped: true` signals to the caller that results were truncated.

```typescript
// Default behaviour — cap at 10,000 matches (safe for most deployments)
const engine = new ScanEngine(adapter)

// High-RAM server (e.g. 32GB) — raise the cap
const engine = new ScanEngine(adapter, { maxMatches: 100_000 })

// Disable cap (⚠️ only when total corpus is known and bounded)
const engine = new ScanEngine(adapter, { maxMatches: Infinity })
```

**Always check `matchesCapped` in production:**

```typescript
const result = await engine.search({ raw: '', filters: [...], pagination: ... })

if (result.metadata.matchesCapped) {
  // result.total = 10_000 (the cap), NOT the true number of matching docs
  // Add tighter filters or raise maxMatches on a beefier server
  console.warn('Result set was capped — refine your filters for full accuracy')
}
```

### Example: Finding Candidates with Salary > $2K (1 Million CVs)

```typescript
import { ScanEngine } from '@kevinsearch/scan'
import { SQLiteAdapter } from '@kevinsearch/adapter-sqlite'

const adapter = new SQLiteAdapter('./cvs.db')  // SQLiteAdapter has built-in cursor()
const engine = new ScanEngine(adapter)

// Scan 1M CVs — input RAM stays at ~500 × sizeof(CV doc), never all 1M
const result = await engine.search({
  raw: '',
  filters: [
    {
      type: 'and',
      children: [
        { type: 'leaf', field: 'salary',   operator: 'gte', value: 2000 },
        { type: 'leaf', field: 'status',   operator: 'eq',  value: 'active' },
        { type: 'leaf', field: 'location', operator: 'in',  value: ['Hanoi', 'HCMC', 'Remote'] },
      ],
    },
  ],
  pagination: { type: 'offset', page: 0, size: 50 },
})

console.log(`Found ${result.total} candidates in ${result.metadata.took}ms`)
```

---

## FilterClause AST — Full Reference

All filters are a tree of `FilterClause` nodes from `@kevinsearch/core`:

```typescript
type FilterClause = FilterLeaf | FilterGroup

interface FilterLeaf {
  type: 'leaf'
  field: string         // dot-notation path: 'address.city', 'skills[0]', etc.
  operator: FilterOperator
  value?: unknown       // omit for 'exists' / 'notExists'
}

interface FilterGroup {
  type: 'and' | 'or' | 'not'
  children: FilterClause[]
}
```

### Complex AST example: `(salary >= 2000 AND (skills IN ['React'] OR location == 'Remote'))`

```typescript
const filters: FilterClause[] = [
  {
    type: 'and',
    children: [
      {
        type: 'leaf',
        field: 'salary',
        operator: 'gte',
        value: 2000,
      },
      {
        type: 'or',
        children: [
          {
            type: 'leaf',
            field: 'skills',    // array field — 'in' has fan-out: matches if ANY element is in value[]
            operator: 'in',
            value: ['React'],
          },
          {
            type: 'leaf',
            field: 'location',
            operator: 'eq',
            value: 'Remote',
          },
        ],
      },
    ],
  },
]
```

### All Operators

| Operator | Type | Example |
|----------|------|---------|
| `eq` | Equality | `{ field: 'status', operator: 'eq', value: 'active' }` |
| `neq` | Inequality | `{ field: 'status', operator: 'neq', value: 'banned' }` |
| `gt` | Greater than | `{ field: 'salary', operator: 'gt', value: 1999 }` |
| `gte` | Greater than or equal | `{ field: 'salary', operator: 'gte', value: 2000 }` |
| `lt` | Less than | `{ field: 'age', operator: 'lt', value: 30 }` |
| `lte` | Less than or equal | `{ field: 'age', operator: 'lte', value: 35 }` |
| `in` | Value in array | `{ field: 'skills', operator: 'in', value: ['React', 'Vue'] }` |
| `nin` | Value not in array | `{ field: 'location', operator: 'nin', value: ['Banned City'] }` |
| `exists` | Field is present and non-null | `{ field: 'linkedIn', operator: 'exists' }` |
| `notExists` | Field is absent or null | `{ field: 'blacklistedAt', operator: 'notExists' }` |
| `contains` | String contains substring | `{ field: 'email', operator: 'contains', value: '@gmail.com' }` |
| `startsWith` | String starts with prefix | `{ field: 'name', operator: 'startsWith', value: 'Ng' }` |
| `endsWith` | String ends with suffix | `{ field: 'email', operator: 'endsWith', value: '.vn' }` |
| `regex` | Regex match (⚠️ see warning below) | `{ field: 'phone', operator: 'regex', value: '^\\+84' }` |
| `jsonpath` | Custom `IMatcher` via JSONPath | Advanced — pass an `IMatcher` instance as `value` |

---

## ⚠️ ReDoS Warning — Never Trust End-User Regex Input

```
🔴 CRITICAL SECURITY RISK
```

If your application lets end-users type a regex string directly into the `regex` operator value, you are exposed to **Regular Expression Denial of Service (ReDoS)**.

A malicious pattern like `(a+)+$` causes catastrophic backtracking — a single request can peg the CPU for seconds or minutes, taking down your server.

**Built-in guard:** `assertSafeRegex()` from `@kevinsearch/scan` validates a regex before constructing `RegexMatcher`. Always call it on any untrusted input:

```typescript
import { assertSafeRegex, RegexMatcher, ScanEngine } from '@kevinsearch/scan'

// ✅ SAFE — validate before use
function buildRegexFilter(userInput: string): FilterClause {
  assertSafeRegex(userInput)  // throws SearchError('UNSAFE_REGEX') if dangerous
  return {
    type: 'leaf',
    field: 'email',
    operator: 'regex',
    value: userInput,
  }
}

// ❌ DANGEROUS — never do this
const filter: FilterClause = {
  type: 'leaf',
  field: 'email',
  operator: 'regex',
  value: req.body.pattern,  // raw user input — will be exploited
}
```

**Rule:** If the regex comes from user input → always call `assertSafeRegex()` first.

---

## Matchers (Composable Pattern Library)

Use matchers directly for custom scanners, or let `FilterClause.operator: 'regex'` / `'jsonpath'` use them internally.

| Matcher | Use | Example |
|---------|-----|---------|
| `ExactMatcher` | Case-sensitive full string equality | `{ match: (s) => s === 'React' }` |
| `GlobMatcher` | Wildcard patterns (`*`, `?`) | `new GlobMatcher('*.ts')` |
| `RegexMatcher` | Regex — always pair with `assertSafeRegex` | `new RegexMatcher('^\\+84')` |
| `PhoneticMatcher` | Soundex phonetic similarity | `new PhoneticMatcher('Smith')` |
| `TrigramMatcher` | pg_trgm-compatible similarity score | `new TrigramMatcher('reakt', 0.3)` |
| `LevenshteinMatcher` | Edit distance (typo tolerance) | `new LevenshteinMatcher('React', 1)` |
| `JaroWinklerMatcher` | Name similarity (HR use case) | `new JaroWinklerMatcher('Nguyen', 0.9)` |
| `DoubleMetaphoneMatcher` | Phonetic name matching (multilingual) | `new DoubleMetaphoneMatcher('Nguyen')` |
| `CompositeScanner` | Compose matchers with AND/OR | `new CompositeScanner([m1, m2], 'or')` |

---

## Named Exports

```typescript
// Engine
export { ScanEngine }

// Matchers
export { ExactMatcher, GlobMatcher, RegexMatcher, assertSafeRegex }
export { PhoneticMatcher, soundex }
export { TrigramMatcher, computeTrigrams, jaccardSimilarity }
export { LevenshteinMatcher, levenshtein }
export { JaroWinklerMatcher, jaro, jaroWinkler }
export { DoubleMetaphoneMatcher, doubleMetaphone }
export { CompositeScanner }
export type { IMatcher, ScanOperator }

// Scanners (advanced)
export { JSONPathScanner, RangeScanner, ExistenceScanner, resolvePathValue }
export type { IScanner, RangeScannerOptions }
```

---

## License

[Business Source License 1.1 (BUSL-1.1)](../../LICENSE)
