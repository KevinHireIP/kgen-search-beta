import type { IPipelineStep } from '../interfaces.js'
import { SearchError } from '../errors.js'

/**
 * Sequential middleware pipeline runner.
 * `Query → [step1] → [step2] → … → [stepN] → Result`
 *
 * Each step receives the context from the previous step and returns a (possibly modified) context.
 * If any step throws, it is wrapped in a SearchError with code 'PIPELINE_STEP_FAILED'.
 */
export class PipelineRunner<Ctx> {
  private readonly steps: IPipelineStep<Ctx>[] = []

  /** Register a pipeline step. Steps run in registration order. */
  use(step: IPipelineStep<Ctx>): this {
    this.steps.push(step)
    return this
  }

  /** Execute all registered steps sequentially. */
  async run(ctx: Ctx): Promise<Ctx> {
    let current = ctx
    for (const step of this.steps) {
      try {
        current = await step.execute(current)
      } catch (error) {
        if (error instanceof SearchError) {
          throw error
        }
        const message =
          error instanceof Error
            ? error.message
            : `Unknown pipeline error: ${String(error)}`
        throw new SearchError(message, 'PIPELINE_STEP_FAILED', {
          step: step.name,
          originalError:
            error instanceof Error
              ? { name: error.name, message: error.message, stack: error.stack }
              : error,
        })
      }
    }
    return current
  }

  /** Number of registered steps. */
  get size(): number {
    return this.steps.length
  }
}
