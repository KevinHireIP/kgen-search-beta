import { describe, expect, it } from 'vitest'
import type { IPipelineStep } from '../../interfaces.js'
import { SearchError } from '../../errors.js'
import { PipelineRunner } from '../PipelineRunner.js'

interface TestCtx {
  value: number
  log: string[]
}

const makeStep = (
  name: string,
  fn: (ctx: TestCtx) => TestCtx,
): IPipelineStep<TestCtx> => ({
  name,
  execute: async (ctx) => fn(ctx),
})

describe('PipelineRunner', () => {
  it('runs steps sequentially in registration order', async () => {
    const runner = new PipelineRunner<TestCtx>()
      .use(makeStep('double', (ctx) => ({ ...ctx, value: ctx.value * 2, log: [...ctx.log, 'double'] })))
      .use(makeStep('add10', (ctx) => ({ ...ctx, value: ctx.value + 10, log: [...ctx.log, 'add10'] })))

    const result = await runner.run({ value: 5, log: [] })
    // (5 * 2) + 10 = 20 — order matters
    expect(result.value).toBe(20)
    expect(result.log).toEqual(['double', 'add10'])
  })

  it('returns the original context when no steps are registered', async () => {
    const runner = new PipelineRunner<TestCtx>()
    const ctx = { value: 42, log: [] }
    const result = await runner.run(ctx)
    expect(result).toEqual(ctx)
  })

  it('re-throws SearchError as-is (no wrapping)', async () => {
    const original = new SearchError('custom', 'CUSTOM_CODE')
    const runner = new PipelineRunner<TestCtx>().use({
      name: 'fail',
      execute: async () => { throw original },
    })

    await expect(runner.run({ value: 0, log: [] })).rejects.toBe(original)
  })

  it('wraps non-SearchError in SearchError with PIPELINE_STEP_FAILED', async () => {
    const runner = new PipelineRunner<TestCtx>().use({
      name: 'boom',
      execute: async () => { throw new TypeError('oops') },
    })

    try {
      await runner.run({ value: 0, log: [] })
      expect.fail('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(SearchError)
      const se = err as SearchError
      expect(se.code).toBe('PIPELINE_STEP_FAILED')
      expect(se.context?.['step']).toBe('boom')
      expect(se.message).toBe('oops')
    }
  })

  it('wraps non-Error thrown values', async () => {
    const runner = new PipelineRunner<TestCtx>().use({
      name: 'weird',
      execute: async () => { throw 'string-error' },
    })

    try {
      await runner.run({ value: 0, log: [] })
      expect.fail('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(SearchError)
      const se = err as SearchError
      expect(se.code).toBe('PIPELINE_STEP_FAILED')
      expect(se.message).toBe('Unknown pipeline error: string-error')
    }
  })

  it('size reflects registered steps', () => {
    const runner = new PipelineRunner<TestCtx>()
    expect(runner.size).toBe(0)
    runner.use(makeStep('a', (ctx) => ctx))
    expect(runner.size).toBe(1)
    runner.use(makeStep('b', (ctx) => ctx))
    expect(runner.size).toBe(2)
  })

  it('use() supports chaining', () => {
    const runner = new PipelineRunner<TestCtx>()
      .use(makeStep('a', (ctx) => ctx))
      .use(makeStep('b', (ctx) => ctx))
    expect(runner.size).toBe(2)
  })
})
