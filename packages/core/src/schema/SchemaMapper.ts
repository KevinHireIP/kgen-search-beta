import type { FieldSchema, FieldType, ISchemaMap } from '../interfaces.js'

/**
 * Read-only utility over ISchemaMap.
 * Provides query methods for stream engines to inspect field metadata
 * without re-implementing the same logic everywhere.
 */
export class SchemaMapper {
  constructor(private readonly schema: ISchemaMap) {}

  /** All field names whose FieldSchema.searchable is true (or type is 'text' when searchable is omitted). */
  getSearchableFields(): string[] {
    return Object.entries(this.schema)
      .filter(([, field]) => this.isSearchable(field))
      .map(([name]) => name)
  }

  /** All field names whose FieldSchema.filterable is true. */
  getFilterableFields(): string[] {
    return Object.entries(this.schema)
      .filter(([, field]) => field.filterable === true)
      .map(([name]) => name)
  }

  /** All field names whose FieldSchema.sortable is true. */
  getSortableFields(): string[] {
    return Object.entries(this.schema)
      .filter(([, field]) => field.sortable === true)
      .map(([name]) => name)
  }

  /** Return the boost value for a field, or undefined if not set. Caller decides default. */
  getFieldBoost(fieldName: string): number | undefined {
    return this.getField(fieldName)?.boost
  }

  /** True if the field exists and its type is 'vector'. */
  isVectorField(fieldName: string): boolean {
    return this.getField(fieldName)?.type === 'vector'
  }

  /** Return the FieldType for a given field name, or undefined if the field doesn't exist. */
  getFieldType(fieldName: string): FieldType | undefined {
    return this.getField(fieldName)?.type
  }

  /** Return the full FieldSchema for a field, or undefined. */
  getField(fieldName: string): FieldSchema | undefined {
    return this.schema[fieldName]
  }

  /** All field names of a given type. */
  getFieldsByType(type: FieldType): string[] {
    return Object.entries(this.schema)
      .filter(([, field]) => field.type === type)
      .map(([name]) => name)
  }

  /** Number of fields in the schema. */
  get size(): number {
    return Object.keys(this.schema).length
  }

  // ── private ──

  /** Default: searchable is true for 'text' fields, false for all others. */
  private isSearchable(field: FieldSchema): boolean {
    if (field.searchable !== undefined) return field.searchable
    return field.type === 'text'
  }
}
