/**
 * Type-safe pub/sub EventBus.
 *
 * Generic over an event map: `EventBus<{ search_complete: ResultPayload; error: Error }>`
 * ensures `emit('search_complete', ...)` only accepts the correct payload type.
 *
 * Uses Map<string, Set<callback>> for O(1) `off()` removal.
 */

type Listener<T> = (payload: T) => void

export class EventBus<
  EventMap extends Record<string, unknown> = Record<'search_complete' | 'index_update' | 'error', unknown>,
> {
  private readonly listeners = new Map<
    keyof EventMap,
    Set<Listener<never>>
  >()

  /** Subscribe to an event. Returns `this` for chaining. */
  on<K extends keyof EventMap>(
    event: K,
    callback: Listener<EventMap[K]>,
  ): this {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(callback as Listener<never>)
    return this
  }

  /** Unsubscribe a previously registered callback. */
  off<K extends keyof EventMap>(
    event: K,
    callback: Listener<EventMap[K]>,
  ): this {
    this.listeners.get(event)?.delete(callback as Listener<never>)
    return this
  }

  /** Emit an event, calling all listeners synchronously in registration order. */
  emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void {
    const set = this.listeners.get(event)
    if (!set) return
    for (const listener of set) {
      ;(listener as Listener<EventMap[K]>)(payload)
    }
  }

  /** Remove all listeners for a specific event, or all events if no argument. */
  clear(event?: keyof EventMap): void {
    if (event !== undefined) {
      this.listeners.delete(event)
    } else {
      this.listeners.clear()
    }
  }

  /** Number of listeners for a specific event. */
  listenerCount(event: keyof EventMap): number {
    return this.listeners.get(event)?.size ?? 0
  }
}
