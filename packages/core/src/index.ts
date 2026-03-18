/**
 * @kevinsearch/core — public surface.
 * ZERO runtime dependencies. Pure TypeScript contracts only.
 */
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
  // Adapter
  SearchQuery,
  RawResult,
  IDataSource,
  // LLM / Embedding
  Tool,
  FunctionCallResult,
  LLMOptions,
  LLMRole,
  LLMMessage,
  ILLMProvider,
  IEmbeddingProvider,
} from './interfaces.js'

export { SearchError } from './errors.js'
export type { SearchErrorCode } from './errors.js'
export { PipelineRunner } from './pipeline/PipelineRunner.js'
export { EventBus } from './events/EventBus.js'
export { SchemaMapper } from './schema/SchemaMapper.js'

