/**
 * Known error codes across all @kevinsearch packages.
 * Extensible by each stream — add new codes as string literals.
 */
export type SearchErrorCode =
  | 'PIPELINE_STEP_FAILED'
  | 'INVALID_QUERY'
  | 'INVALID_FILTER'
  | 'PROVIDER_NOT_CONFIGURED'
  | 'PROVIDER_CALL_FAILED'
  | 'RATE_LIMIT_EXCEEDED'
  | 'ADAPTER_ERROR'
  | 'INDEX_ERROR'
  | 'SCHEMA_MISMATCH'
  | (string & {})  // allow custom codes while keeping IntelliSense for known ones

/**
 * Base error class for ALL @kevinsearch errors.
 * ALL thrown errors in every package MUST use or extend this class.
 *
 * @example
 * ```typescript
 * import { SearchError } from '@kevinsearch/core';
 *
 * try {
 *   await engine.search('hello');
 * } catch (err) {
 *   if (err instanceof SearchError) {
 *     console.error(err.code);    // e.g. 'INVALID_QUERY'
 *     console.error(err.context); // structured debug info
 *   }
 * }
 * ```
 */
export class SearchError extends Error {
  constructor(
    message: string,
    public readonly code: SearchErrorCode,
    public readonly context?: Record<string, unknown>,
  ) {
    super(message)
    this.name = 'SearchError'
    // Required for correct `instanceof` checks when consumers use older bundlers
    // or transpilers (Babel, webpack 4) that downlevel ES class extends Error.
    // new.target.prototype ensures subclasses of SearchError also work correctly.
    Object.setPrototypeOf(this, new.target.prototype)
  }
}
