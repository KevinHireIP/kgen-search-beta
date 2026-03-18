// @kevinsearch/keyword — public API
// Phase 1, Task 7: KeywordEngine (primary entry point)
export { KeywordEngine } from './KeywordEngine.js'
export type { KeywordEngineOptions } from './KeywordEngine.js'

// Phase 1, Task 2: text processing pipeline
export type { TokenResult, KeywordContext } from './pipeline/types.js'
export type { NormalizerOptions } from './pipeline/Normalizer.js'
export { Tokenizer } from './pipeline/Tokenizer.js'
export { Normalizer } from './pipeline/Normalizer.js'
export { StopWordFilter } from './pipeline/StopWordFilter.js'
export { Stemmer } from './pipeline/Stemmer.js'

// Phase 1, Task 3: index engine
export { InvertedIndex } from './index/InvertedIndex.js'
export { BM25Scorer } from './index/BM25Scorer.js'
export { NGramIndex } from './index/NGramIndex.js'

// Phase 1, Task 4: query parser
export { QueryParser } from './query/QueryParser.js'
export type { QueryASTNode, QueryMode, QueryNodeType, TermNode, PhraseNode, WildcardNode, AndNode, OrNode, NotNode } from './query/QueryParser.js'

// Phase 1, Task 5: ranking
export { FieldBooster } from './ranking/FieldBooster.js'
export { RecencyBooster } from './ranking/RecencyBooster.js'
export { Ranker, FieldBoosterAdapter, RecencyBoosterAdapter } from './ranking/Ranker.js'
export type { IBooster } from './ranking/Ranker.js'

// Phase 1, Task 6: post-processing
export { Highlighter } from './post/Highlighter.js'
export { FacetAggregator } from './post/FacetAggregator.js'
export { Paginator } from './post/Paginator.js'

