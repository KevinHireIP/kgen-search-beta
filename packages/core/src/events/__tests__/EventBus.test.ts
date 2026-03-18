import { describe, expect, it, vi } from 'vitest'
import { EventBus } from '../EventBus.js'

type TestEvents = Record<'search_complete', { total: number }>
  & Record<'index_update', { count: number }>
  & Record<'error', Error>

describe('EventBus', () => {
  it('emits event to registered listener', () => {
    const bus = new EventBus<TestEvents>()
    const fn = vi.fn()
    bus.on('search_complete', fn)
    bus.emit('search_complete', { total: 42 })
    expect(fn).toHaveBeenCalledWith({ total: 42 })
  })

  it('supports multiple listeners for the same event', () => {
    const bus = new EventBus<TestEvents>()
    const fn1 = vi.fn()
    const fn2 = vi.fn()
    bus.on('search_complete', fn1)
    bus.on('search_complete', fn2)
    bus.emit('search_complete', { total: 1 })
    expect(fn1).toHaveBeenCalledOnce()
    expect(fn2).toHaveBeenCalledOnce()
  })

  it('off() removes a specific listener', () => {
    const bus = new EventBus<TestEvents>()
    const fn = vi.fn()
    bus.on('search_complete', fn)
    bus.off('search_complete', fn)
    bus.emit('search_complete', { total: 1 })
    expect(fn).not.toHaveBeenCalled()
  })

  it('does not emit to listeners of a different event', () => {
    const bus = new EventBus<TestEvents>()
    const fn = vi.fn()
    bus.on('index_update', fn)
    bus.emit('search_complete', { total: 1 })
    expect(fn).not.toHaveBeenCalled()
  })

  it('emit does nothing when no listeners registered', () => {
    const bus = new EventBus<TestEvents>()
    // Should not throw
    expect(() => bus.emit('search_complete', { total: 0 })).not.toThrow()
  })

  it('clear(event) removes all listeners for that event only', () => {
    const bus = new EventBus<TestEvents>()
    const fnSearch = vi.fn()
    const fnIndex = vi.fn()
    bus.on('search_complete', fnSearch)
    bus.on('index_update', fnIndex)
    bus.clear('search_complete')
    bus.emit('search_complete', { total: 1 })
    bus.emit('index_update', { count: 1 })
    expect(fnSearch).not.toHaveBeenCalled()
    expect(fnIndex).toHaveBeenCalledOnce()
  })

  it('clear() with no args removes all listeners', () => {
    const bus = new EventBus<TestEvents>()
    const fn1 = vi.fn()
    const fn2 = vi.fn()
    bus.on('search_complete', fn1)
    bus.on('index_update', fn2)
    bus.clear()
    bus.emit('search_complete', { total: 1 })
    bus.emit('index_update', { count: 1 })
    expect(fn1).not.toHaveBeenCalled()
    expect(fn2).not.toHaveBeenCalled()
  })

  it('listenerCount reflects registrations and removals', () => {
    const bus = new EventBus<TestEvents>()
    expect(bus.listenerCount('search_complete')).toBe(0)
    const fn = vi.fn()
    bus.on('search_complete', fn)
    expect(bus.listenerCount('search_complete')).toBe(1)
    bus.off('search_complete', fn)
    expect(bus.listenerCount('search_complete')).toBe(0)
  })

  it('on() supports chaining', () => {
    const bus = new EventBus<TestEvents>()
    const result = bus.on('search_complete', vi.fn()).on('error', vi.fn())
    expect(result).toBe(bus)
  })

  it('error event receives Error objects', () => {
    const bus = new EventBus<TestEvents>()
    const fn = vi.fn()
    bus.on('error', fn)
    const err = new Error('test error')
    bus.emit('error', err)
    expect(fn).toHaveBeenCalledWith(err)
  })

  it('same callback registered twice is deduped (Set semantics)', () => {
    const bus = new EventBus<TestEvents>()
    const fn = vi.fn()
    bus.on('search_complete', fn)
    bus.on('search_complete', fn)
    bus.emit('search_complete', { total: 1 })
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
