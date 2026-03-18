/**
 * @kevinsearch/types — Zero-runtime TypeScript type definitions.
 *
 * Re-exports all public interface contracts from @kevinsearch/core.
 * Intended for custom adapter authors, mock authors, and consumers that
 * need only type information without importing any runtime code.
 *
 * Install:
 *   npm install --save-dev @kevinsearch/types
 *
 * Usage:
 *   import type { ISearchEngine, IDataSource, IQuery, IResult } from '@kevinsearch/types'
 */

// ── Core contracts (all type-only — zero runtime) ────────────────────────────

export type {
  // Pagination (G3)
  OffsetPagination,
  CursorPagination,
  Pagination,
  // Filter AST (G2)
  FilterOperator,
  FilterLeaf,
  FilterGroup,
  FilterClause,
  // Options escape hatch (G1)
  SearchOptions,
  // Schema (G4)
  FieldType,
  FieldSchema,
  ISchemaMap,
  // Pipeline
  IPipelineStep,
  // Query + Result
  ParsedQuery,
  IQuery,
  Hit,
  FacetBucket,
  FacetMap,
  ResultMetadata,
  IResult,
  // Engine
  ISearchEngine,
  SearchRequest,
  // Adapter / DataSource
  SearchQuery,
  RawResult,
  IDataSource,
  // AI interfaces (Stream 3)
  Tool,
  FunctionCallResult,
  LLMOptions,
  LLMRole,
  LLMMessage,
  ILLMProvider,
  IEmbeddingProvider,
  // Error types
  SearchErrorCode,
  // Note: SearchError is a runtime class. Import it from '@kevinsearch/core' for instanceof checks.
} from '@kevinsearch/core'
