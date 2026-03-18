/**
 * Type-level contract tests for @kevinsearch/core interfaces.
 * These tests verify the TypeScript type system — no runtime assertions.
 * All tests fail at compile time if the interface contracts are violated.
 *
 * @group type-contracts
 */

import { describe, expectTypeOf, it } from 'vitest'
import type {
  CursorPagination,
  FieldSchema,
  FilterClause,
  FilterGroup,
  FilterLeaf,
  FilterOperator,
  Hit,
  IDataSource,
  IEmbeddingProvider,
  ILLMProvider,
  IQuery,
  IResult,
  ISchemaMap,
  ISearchEngine,
  OffsetPagination,
  Pagination,
  ResultMetadata,
  SearchOptions,
  SearchRequest,
} from '../interfaces.js'

// ─────────────────────────────────────────────────────────────
// G3 — Pagination: discriminated union
// ─────────────────────────────────────────────────────────────

describe('Pagination (G3)', () => {
  it('OffsetPagination has correct shape', () => {
    const p: OffsetPagination = { type: 'offset', page: 1, size: 20 }
    expectTypeOf(p.type).toEqualTypeOf<'offset'>()
    expectTypeOf(p.page).toEqualTypeOf<number>()
    expectTypeOf(p.size).toEqualTypeOf<number>()
  })

  it('CursorPagination has correct shape', () => {
    const p: CursorPagination = { type: 'cursor', cursor: 'abc123', size: 20 }
    expectTypeOf(p.type).toEqualTypeOf<'cursor'>()
    expectTypeOf(p.cursor).toEqualTypeOf<string>()
    expectTypeOf(p.size).toEqualTypeOf<number>()
  })

  it('Pagination is a discriminated union of both', () => {
    const offset: Pagination = { type: 'offset', page: 0, size: 10 }
    const cursor: Pagination = { type: 'cursor', cursor: 'tok', size: 10 }
    expectTypeOf(offset).toMatchTypeOf<Pagination>()
    expectTypeOf(cursor).toMatchTypeOf<Pagination>()
  })

  it('narrowing via type discriminant works', () => {
    // Use a function return so TypeScript keeps the full union (not a literal)
    const make = (t: 'offset' | 'cursor'): Pagination =>
      t === 'offset'
        ? { type: 'offset', page: 1, size: 5 }
        : { type: 'cursor', cursor: 'tok', size: 5 }
    const p = make('offset')
    if (p.type === 'offset') {
      expectTypeOf(p).toEqualTypeOf<OffsetPagination>()
    } else {
      expectTypeOf(p).toEqualTypeOf<CursorPagination>()
    }
  })
})

// ─────────────────────────────────────────────────────────────
// G2 — FilterClause: AST
// ─────────────────────────────────────────────────────────────

describe('FilterClause AST (G2)', () => {
  it('FilterLeaf compiles for eq operator with value', () => {
    const leaf: FilterLeaf = { type: 'leaf', field: 'city', operator: 'eq', value: 'HCM' }
    expectTypeOf(leaf.type).toEqualTypeOf<'leaf'>()
    expectTypeOf(leaf.operator).toEqualTypeOf<FilterOperator>()
  })

  it('FilterLeaf compiles for exists operator WITHOUT value', () => {
    const leaf: FilterLeaf = { type: 'leaf', field: 'resume', operator: 'exists' }
    expectTypeOf(leaf.value).toEqualTypeOf<unknown>()
  })

  it('FilterLeaf compiles for range operators', () => {
    const leaf: FilterLeaf = { type: 'leaf', field: 'salary', operator: 'lt', value: 2000 }
    expectTypeOf(leaf.operator).toEqualTypeOf<FilterOperator>()
  })

  it('FilterGroup (AND) compiles with FilterLeaf children', () => {
    const group: FilterGroup = {
      type: 'and',
      children: [
        { type: 'leaf', field: 'salary', operator: 'lt', value: 2000 },
        { type: 'leaf', field: 'resume', operator: 'exists' },
      ],
    }
    expectTypeOf(group.type).toEqualTypeOf<'and' | 'or' | 'not'>()
    expectTypeOf(group.children).toEqualTypeOf<FilterClause[]>()
  })

  it('FilterClause nests 3 levels deep (recursive type)', () => {
    const deep: FilterClause = {
      type: 'and',
      children: [
        {
          type: 'or',
          children: [
            {
              type: 'not',
              children: [
                { type: 'leaf', field: 'status', operator: 'eq', value: 'inactive' },
              ],
            },
          ],
        },
      ],
    }
    expectTypeOf(deep).toMatchTypeOf<FilterClause>()
  })

  it('FilterClause is a discriminated union of FilterLeaf | FilterGroup', () => {
    // Use a function return so TypeScript keeps the full union
    const make = (leaf: boolean): FilterClause =>
      leaf
        ? { type: 'leaf', field: 'x', operator: 'eq', value: 1 }
        : { type: 'and', children: [] }
    const clause = make(true)
    if (clause.type === 'leaf') {
      expectTypeOf(clause).toEqualTypeOf<FilterLeaf>()
    } else {
      expectTypeOf(clause).toEqualTypeOf<FilterGroup>()
    }
  })
})

// ─────────────────────────────────────────────────────────────
// G1 — SearchOptions: escape hatch
// ─────────────────────────────────────────────────────────────

describe('SearchOptions (G1)', () => {
  it('Stream 1 options compile', () => {
    const opts: SearchOptions = { fuzzy: true, stemming: false, highlight: true }
    expectTypeOf(opts.fuzzy).toEqualTypeOf<boolean | undefined>()
  })

  it('Stream 3 llmConfig compiles without modifying the type', () => {
    const opts: SearchOptions = {
      llmConfig: { model: 'claude-opus-4-5', temperature: 0.3, maxTokens: 500 },
      embeddingConfig: { model: 'text-embedding-3-small', dimensions: 1536 },
    }
    expectTypeOf(opts.llmConfig).toMatchTypeOf<SearchOptions['llmConfig']>()
  })

  it('arbitrary extension keys compile (escape hatch)', () => {
    // This must compile — new stream options never break the interface
    const opts: SearchOptions = {
      fuzzy: true,
      customStreamFourOption: 'future-value',
      anotherNewOption: 42,
    }
    expectTypeOf(opts).toMatchTypeOf<SearchOptions>()
  })
})

// ─────────────────────────────────────────────────────────────
// G4 — ISchemaMap: vector field type
// ─────────────────────────────────────────────────────────────

describe('ISchemaMap (G4)', () => {
  it('text field schema compiles', () => {
    const schema: ISchemaMap = {
      title: { type: 'text', searchable: true, filterable: false, boost: 3 },
    }
    expectTypeOf(schema).toMatchTypeOf<ISchemaMap>()
  })

  it("'vector' field type compiles with dimensions", () => {
    const schema: ISchemaMap = {
      embedding: { type: 'vector', dimensions: 1536, similarity: 'cosine' },
    }
    const field = schema['embedding'] as FieldSchema | undefined
    if (field !== undefined) {
      expectTypeOf(field.type).toEqualTypeOf<
        'text' | 'keyword' | 'number' | 'date' | 'boolean' | 'json' | 'vector'
      >()
    }
  })

  it('all field types are valid', () => {
    const types = ['text', 'keyword', 'number', 'date', 'boolean', 'json', 'vector'] as const
    for (const t of types) {
      const schema: ISchemaMap = { field: { type: t } }
      expectTypeOf(schema).toMatchTypeOf<ISchemaMap>()
    }
  })
})

// ─────────────────────────────────────────────────────────────
// IQuery — full stress-test query (Stream 1 + Stream 3)
// ─────────────────────────────────────────────────────────────

describe('IQuery', () => {
  it('Stream 1 minimal query compiles', () => {
    const q: IQuery = {
      raw: 'react developer',
      pagination: { type: 'offset', page: 0, size: 10 },
    }
    expectTypeOf(q.raw).toEqualTypeOf<string>()
  })

  it('Stream 3 max-complexity query compiles without type errors', () => {
    const q: IQuery = {
      raw: 'Find candidates matching this JD, salary < 2000',
      filters: [
        {
          type: 'and',
          children: [
            { type: 'leaf', field: 'salary', operator: 'lt', value: 2000 },
            { type: 'leaf', field: 'resume', operator: 'exists' },
          ],
        },
      ],
      pagination: { type: 'cursor', cursor: 'eyJpZCI6MTAwfQ==', size: 20 },
      schema: {
        title:     { type: 'text',    searchable: true,  filterable: false },
        salary:    { type: 'number',  searchable: false, filterable: true, sortable: true },
        resume:    { type: 'text',    searchable: true,  filterable: false, boost: 2 },
        embedding: { type: 'vector',  dimensions: 1536,  similarity: 'cosine' },
      },
      options: {
        llmConfig:       { model: 'claude-opus-4-5', temperature: 0.3, maxTokens: 500 },
        embeddingConfig: { model: 'text-embedding-3-small', dimensions: 1536 },
        highlight: true,
      },
    }
    expectTypeOf(q).toMatchTypeOf<IQuery>()
  })
})

// ─────────────────────────────────────────────────────────────
// IResult — generic + metadata escape hatch
// ─────────────────────────────────────────────────────────────

describe('IResult<T>', () => {
  it('IResult<unknown> compiles', () => {
    const result: IResult<unknown> = {
      hits: [],
      total: 0,
      pagination: { type: 'offset', page: 0, size: 10 },
      metadata: { stream: 1, took: 5 },
    }
    expectTypeOf(result.total).toEqualTypeOf<number>()
  })

  it("Hit<T>'s score is number", () => {
    const hit: Hit<{ id: string }> = { doc: { id: 'a' }, score: 0.95 }
    expectTypeOf(hit.score).toEqualTypeOf<number>()
  })

  it('ResultMetadata stream 3 fields compile', () => {
    const meta: ResultMetadata = {
      stream: 3,
      took: 120,
      llmExplanation: 'These candidates match because...',
      embeddingModel: 'text-embedding-3-small',
    }
    expectTypeOf(meta.stream).toEqualTypeOf<1 | 2 | 3>()
  })

  it('ResultMetadata accepts arbitrary extension keys', () => {
    const meta: ResultMetadata = {
      stream: 1,
      took: 10,
      customMetricForFutureStream: 99,
    }
    expectTypeOf(meta).toMatchTypeOf<ResultMetadata>()
  })
})

// ─────────────────────────────────────────────────────────────
// ISearchEngine — generic contract
// ─────────────────────────────────────────────────────────────

describe('ISearchEngine<T>', () => {
  it('shape is correct', () => {
    type Engine = ISearchEngine<{ id: string }>
    expectTypeOf<Engine['index']>().toBeFunction()
    expectTypeOf<Engine['search']>().toBeFunction()
    expectTypeOf<Engine['clear']>().toBeFunction()
  })
})

// ─────────────────────────────────────────────────────────────
// SearchRequest — string | partial IQuery (DXA fix #1/#2)
// ─────────────────────────────────────────────────────────────

describe('SearchRequest', () => {
  it('plain string is a valid SearchRequest', () => {
    const req: SearchRequest = 'hello world'
    expectTypeOf(req).toMatchTypeOf<SearchRequest>()
  })

  it('IQuery-like object without pagination is valid', () => {
    const req: SearchRequest = { raw: 'hello', options: { fuzzy: true } }
    expectTypeOf(req).toMatchTypeOf<SearchRequest>()
  })

  it('IQuery-like object with explicit pagination is valid', () => {
    const req: SearchRequest = {
      raw: 'hello',
      pagination: { type: 'offset', page: 0, size: 10 },
    }
    expectTypeOf(req).toMatchTypeOf<SearchRequest>()
  })

  it('full IQuery is assignable to SearchRequest (backward compatible)', () => {
    const q: IQuery = {
      raw: 'test',
      pagination: { type: 'offset', page: 0, size: 20 },
    }
    // IQuery must be assignable to SearchRequest — backward compat guarantee
    expectTypeOf(q).toMatchTypeOf<SearchRequest>()
  })
})

// ─────────────────────────────────────────────────────────────
// IDataSource + LLM/Embedding providers
// ─────────────────────────────────────────────────────────────

describe('IDataSource<T>', () => {
  it('shape is correct', () => {
    type DS = IDataSource<{ id: string }>
    expectTypeOf<DS['insert']>().toBeFunction()
    expectTypeOf<DS['delete']>().toBeFunction()
    expectTypeOf<DS['search']>().toBeFunction()
    expectTypeOf<DS['count']>().toBeFunction()
  })
})

describe('ILLMProvider', () => {
  it('provider literal union is correct', () => {
    expectTypeOf<ILLMProvider['provider']>().toEqualTypeOf<
      'claude' | 'gemini' | 'openai' | 'ollama' | 'custom'
    >()
  })
})

describe('IEmbeddingProvider', () => {
  it('dimensions is number', () => {
    expectTypeOf<IEmbeddingProvider['dimensions']>().toEqualTypeOf<number>()
  })
})
