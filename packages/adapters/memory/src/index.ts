import type {
  FilterClause,
  FilterLeaf,
  FilterGroup,
  IDataSource,
  OffsetPagination,
  Pagination,
  RawResult,
  SearchQuery,
} from '@kevinsearch/core'
import { SearchError } from '@kevinsearch/core'

/**
 * In-memory adapter for @kevinsearch — zero setup, zero external deps.
 * Stores all documents in a Map keyed by a configurable ID field.
 * Supports OffsetPagination. Cursor pagination is not supported (use SQLite/Postgres).
 *
 * Suitable for: 0–10K records, dev/testing, small tools.
 *
 * @example
 * ```typescript
 * const adapter = new InMemoryAdapter<MyDoc>('id');
 * await adapter.insert([{ id: '1', title: 'Hello' }]);
 * const result = await adapter.search({ pagination: { type: 'offset', page: 0, size: 10 } });
 * ```
 */
export class InMemoryAdapter<T extends object = Record<string, unknown>>
  implements IDataSource<T>
{
  private readonly store = new Map<string, T>()

  /**
   * @param idField — the property name used as the unique document ID.
   *                   Defaults to `'id'`.
   */
  constructor(private readonly idField: string = 'id') {}

  async insert(docs: T[]): Promise<void> {
    for (const doc of docs) {
      const id = this.getId(doc)
      this.store.set(id, JSON.parse(JSON.stringify(doc)) as T)
    }
  }

  async delete(ids: string[]): Promise<void> {
    for (const id of ids) {
      this.store.delete(id)
    }
  }

  async search(query: SearchQuery): Promise<RawResult<T>> {
    let docs = Array.from(this.store.values())

    // Apply filters
    if (query.filters && query.filters.length > 0) {
      docs = docs.filter((doc) =>
        query.filters!.every((f) => this.evaluateFilter(doc as Record<string, unknown>, f)),
      )
    }

    const total = docs.length

    // Apply pagination (offset only)
    const paginated = this.applyPagination(docs, query.pagination)

    return { docs: paginated, total }
  }

  async count(filter?: FilterClause): Promise<number> {
    if (!filter) return this.store.size
    const docs = Array.from(this.store.values())
    return docs.filter((doc) => this.evaluateFilter(doc as Record<string, unknown>, filter)).length
  }

  /** Number of documents currently stored. */
  get size(): number {
    return this.store.size
  }

  // ── private ──────────────────────────────────────────────

  private getId(doc: T): string {
    const record = doc as Record<string, unknown>
    const id = record[this.idField]
    if (typeof id === 'string') return id
    if (typeof id === 'number') return String(id)
    throw new SearchError(
      `InMemoryAdapter: document is missing a valid '${this.idField}' field (expected string or number)`,
      'ADAPTER_ERROR',
      { idField: this.idField, actualValue: id },
    )
  }

  private applyPagination(docs: T[], pagination: Pagination): T[] {
    if (pagination.type === 'offset') {
      const { page, size } = pagination as OffsetPagination
      const start = page * size
      return docs.slice(start, start + size)
    }
    // Cursor pagination: not supported in InMemoryAdapter — return full slice
    // Consumers requiring cursor should upgrade to SQLiteAdapter or PostgresAdapter.
    return docs.slice(0, pagination.size)
  }

  private evaluateFilter(doc: Record<string, unknown>, filter: FilterClause): boolean {
    if (filter.type === 'leaf') {
      return this.evaluateLeaf(doc, filter)
    }
    return this.evaluateGroup(doc, filter)
  }

  private evaluateLeaf(doc: Record<string, unknown>, leaf: FilterLeaf): boolean {
    const fieldValue = this.getNestedValue(doc, leaf.field)

    switch (leaf.operator) {
      case 'eq':
        return fieldValue === leaf.value
      case 'neq':
        return fieldValue !== leaf.value
      case 'gt':
        return typeof fieldValue === 'number' && typeof leaf.value === 'number' && fieldValue > leaf.value
      case 'gte':
        return typeof fieldValue === 'number' && typeof leaf.value === 'number' && fieldValue >= leaf.value
      case 'lt':
        return typeof fieldValue === 'number' && typeof leaf.value === 'number' && fieldValue < leaf.value
      case 'lte':
        return typeof fieldValue === 'number' && typeof leaf.value === 'number' && fieldValue <= leaf.value
      case 'in':
        return Array.isArray(leaf.value) && leaf.value.includes(fieldValue)
      case 'nin':
        return Array.isArray(leaf.value) && !leaf.value.includes(fieldValue)
      case 'exists':
        return fieldValue !== undefined && fieldValue !== null
      case 'notExists':
        return fieldValue === undefined || fieldValue === null
      case 'contains':
        return typeof fieldValue === 'string' && typeof leaf.value === 'string' && fieldValue.includes(leaf.value)
      case 'startsWith':
        return typeof fieldValue === 'string' && typeof leaf.value === 'string' && fieldValue.startsWith(leaf.value)
      case 'endsWith':
        return typeof fieldValue === 'string' && typeof leaf.value === 'string' && fieldValue.endsWith(leaf.value)
      case 'regex':
        if (typeof fieldValue !== 'string' || typeof leaf.value !== 'string') return false
        try { return new RegExp(leaf.value, 'u').test(fieldValue) } catch { return false }
      case 'jsonpath':
        // JSONPath is structural — not supported in basic InMemoryAdapter. Always false.
        return false
      default:
        return false
    }
  }

  private evaluateGroup(doc: Record<string, unknown>, group: FilterGroup): boolean {
    switch (group.type) {
      case 'and':
        return group.children.every((child) => this.evaluateFilter(doc, child))
      case 'or':
        return group.children.some((child) => this.evaluateFilter(doc, child))
      case 'not':
        return !group.children.some((child) => this.evaluateFilter(doc, child))
      default:
        return false
    }
  }

  /** Supports dot-notation for nested fields: 'address.city' → doc.address.city */
  private getNestedValue(obj: Record<string, unknown>, path: string): unknown {
    const parts = path.split('.')
    let current: unknown = obj
    for (const part of parts) {
      if (current === null || current === undefined) return undefined
      if (typeof current !== 'object') return undefined
      current = (current as Record<string, unknown>)[part]
    }
    return current
  }
}
