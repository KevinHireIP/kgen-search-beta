/**
 * TransformersJSProvider — IEmbeddingProvider backed by @xenova/transformers.
 *
 * Runs a feature-extraction model ENTIRELY IN-PROCESS using WebAssembly.
 * Zero API keys, zero network traffic, zero cost (P1 compliant).
 *
 * ⚠️  ARCHITECTURAL TRAP #2 GUARD: `localModelPath` is REQUIRED in constructor.
 *     CDN / HuggingFace auto-download is explicitly disabled via `local_files_only: true`.
 *     Rationale: CDN loading is non-deterministic, slow (~seconds), and violates P1 (Zero Cost
 *     by Default). Models must be pre-downloaded and baked into the deployment image.
 *
 * Usage:
 * ```typescript
 * const provider = new TransformersJSProvider({
 *   localModelPath: '/app/models/all-MiniLM-L6-v2',
 *   dimensions: 384,
 * })
 * const vector = await provider.embed('search query')
 * ```
 *
 * @module @kevinsearch/agent
 */

import { SearchError } from '@kevinsearch/core'
import type { IEmbeddingProvider } from '@kevinsearch/core'

// ─────────────────────────────────────────────────────────────
// Internal types
// ─────────────────────────────────────────────────────────────

/** Minimal Tensor shape returned by @xenova/transformers feature-extraction pipelines. */
interface TransformersTensor {
  data: Float32Array
}

/**
 * Callable returned by `pipeline('feature-extraction', ...)`.
 * Accepts single text or batch; returns a flattened Tensor.
 */
type EmbedFn = (
  text: string | string[],
  opts: { pooling: string; normalize: boolean },
) => Promise<TransformersTensor>

// ─────────────────────────────────────────────────────────────
// Public config
// ─────────────────────────────────────────────────────────────

export interface TransformersJSProviderOptions {
  /**
   * Absolute local path to the model directory (e.g. `/app/models/all-MiniLM-L6-v2`).
   * REQUIRED — empty or missing path will throw `SearchError('PROVIDER_NOT_CONFIGURED')`.
   * CDN loading is disabled via `local_files_only: true`.
   */
  localModelPath: string

  /**
   * Output vector dimensionality.
   * Must match the model's actual embedding size (e.g. 384 for MiniLM-L6).
   * Default: 384 (the standard size for `all-MiniLM-L6-v2`).
   */
  dimensions?: number
}

// ─────────────────────────────────────────────────────────────
// TransformersJSProvider
// ─────────────────────────────────────────────────────────────

export class TransformersJSProvider implements IEmbeddingProvider {
  private readonly _localModelPath: string
  private readonly _dimensions: number
  private _pipeline: EmbedFn | null = null
  /** Deduplicates concurrent init calls from embedBatch / Promise.all. */
  private _initPromise: Promise<EmbedFn> | null = null

  constructor(options: TransformersJSProviderOptions) {
    // Guard: empty localModelPath is equivalent to "not provided"
    if (!options.localModelPath) {
      throw new SearchError(
        'TransformersJSProvider: localModelPath is required. ' +
          'CDN model loading is disabled (P1 — Zero Cost). ' +
          'Pre-download the model and provide its absolute local path.',
        'PROVIDER_NOT_CONFIGURED',
        { localModelPath: options.localModelPath },
      )
    }
    this._localModelPath = options.localModelPath
    this._dimensions = options.dimensions ?? 384
  }

  // ─────────────────────────────────────────────────────────
  // IEmbeddingProvider — Identity
  // ─────────────────────────────────────────────────────────

  /** Output vector size. Declared at construction time. */
  get dimensions(): number {
    return this._dimensions
  }

  /** Model path used as the provider identifier. */
  get provider(): string {
    return this._localModelPath
  }

  // ─────────────────────────────────────────────────────────
  // Private
  // ─────────────────────────────────────────────────────────

  /**
   * Lazy-initialise the pipeline on first use (constructor cannot be async).
   * Uses dynamic import so tests can mock @xenova/transformers via vi.mock().
   * Deduplicates concurrent calls so `pipeline()` is invoked only once per instance.
   */
  private getPipeline(): Promise<EmbedFn> {
    if (this._pipeline !== null) return Promise.resolve(this._pipeline)
    if (this._initPromise !== null) return this._initPromise

    this._initPromise = (async () => {
      const { pipeline } = await import('@xenova/transformers')
      const pipe = await pipeline('feature-extraction', this._localModelPath, {
        local_files_only: true,
      })
      this._pipeline = pipe as unknown as EmbedFn
      return this._pipeline
    })()

    return this._initPromise
  }

  // ─────────────────────────────────────────────────────────
  // IEmbeddingProvider — Core methods
  // ─────────────────────────────────────────────────────────

  /**
   * Embed a single text string.
   *
   * @returns Dense float vector of length `dimensions`.
   * @throws `SearchError('PROVIDER_CALL_FAILED')` on model errors.
   */
  async embed(text: string): Promise<number[]> {
    const pipe = await this.getPipeline()
    let tensor: TransformersTensor
    try {
      tensor = await pipe(text, { pooling: 'mean', normalize: true })
    } catch (err) {
      throw new SearchError(
        `TransformersJS embed failed: ${String(err)}`,
        'PROVIDER_CALL_FAILED',
        { model: this._localModelPath },
      )
    }
    return Array.from(tensor.data)
  }

  /**
   * Embed a batch of text strings in parallel.
   *
   * @returns Array of dense float vectors, one per input text.
   * @throws `SearchError('PROVIDER_CALL_FAILED')` on model errors.
   */
  async embedBatch(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map((t) => this.embed(t)))
  }
}
