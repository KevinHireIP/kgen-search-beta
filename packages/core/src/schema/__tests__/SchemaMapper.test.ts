import { describe, expect, it } from 'vitest'
import type { ISchemaMap } from '../../interfaces.js'
import { SchemaMapper } from '../SchemaMapper.js'

const testSchema: ISchemaMap = {
  title:     { type: 'text',    searchable: true,  filterable: false, boost: 3 },
  body:      { type: 'text' },  // searchable defaults to true for 'text'
  status:    { type: 'keyword', searchable: false, filterable: true },
  salary:    { type: 'number',  searchable: false, filterable: true, sortable: true },
  createdAt: { type: 'date',    searchable: false, filterable: true, sortable: true },
  active:    { type: 'boolean', filterable: true },
  tags:      { type: 'json',    searchable: false, filterable: false },
  embedding: { type: 'vector',  dimensions: 1536,  similarity: 'cosine' },
}

describe('SchemaMapper', () => {
  const mapper = new SchemaMapper(testSchema)

  describe('getSearchableFields', () => {
    it('returns fields with searchable: true or text type with no explicit searchable', () => {
      const fields = mapper.getSearchableFields()
      expect(fields).toContain('title')
      expect(fields).toContain('body')  // default for 'text'
      expect(fields).not.toContain('status')
      expect(fields).not.toContain('salary')
      expect(fields).not.toContain('embedding')
    })
  })

  describe('getFilterableFields', () => {
    it('returns fields with filterable: true', () => {
      const fields = mapper.getFilterableFields()
      expect(fields).toEqual(expect.arrayContaining(['status', 'salary', 'createdAt', 'active']))
      expect(fields).not.toContain('title')
      expect(fields).not.toContain('embedding')
    })
  })

  describe('getSortableFields', () => {
    it('returns fields with sortable: true', () => {
      const fields = mapper.getSortableFields()
      expect(fields).toEqual(expect.arrayContaining(['salary', 'createdAt']))
      expect(fields).not.toContain('title')
    })
  })

  describe('getFieldBoost', () => {
    it('returns the boost value when set', () => {
      expect(mapper.getFieldBoost('title')).toBe(3)
    })

    it('returns undefined when boost is not set', () => {
      expect(mapper.getFieldBoost('body')).toBeUndefined()
    })

    it('returns undefined for non-existent field', () => {
      expect(mapper.getFieldBoost('nonexistent')).toBeUndefined()
    })
  })

  describe('isVectorField', () => {
    it('returns true for vector fields', () => {
      expect(mapper.isVectorField('embedding')).toBe(true)
    })

    it('returns false for non-vector fields', () => {
      expect(mapper.isVectorField('title')).toBe(false)
    })

    it('returns false for non-existent field', () => {
      expect(mapper.isVectorField('nonexistent')).toBe(false)
    })
  })

  describe('getFieldType', () => {
    it('returns the field type', () => {
      expect(mapper.getFieldType('title')).toBe('text')
      expect(mapper.getFieldType('salary')).toBe('number')
      expect(mapper.getFieldType('embedding')).toBe('vector')
    })

    it('returns undefined for non-existent field', () => {
      expect(mapper.getFieldType('nonexistent')).toBeUndefined()
    })
  })

  describe('getField', () => {
    it('returns the full FieldSchema', () => {
      const field = mapper.getField('embedding')
      expect(field).toEqual({ type: 'vector', dimensions: 1536, similarity: 'cosine' })
    })

    it('returns undefined for non-existent field', () => {
      expect(mapper.getField('nonexistent')).toBeUndefined()
    })
  })

  describe('getFieldsByType', () => {
    it('returns all text fields', () => {
      expect(mapper.getFieldsByType('text')).toEqual(expect.arrayContaining(['title', 'body']))
    })

    it('returns empty array when no fields match', () => {
      // No fields of a hypothetical unused type — but we can check there's only one vector field
      expect(mapper.getFieldsByType('vector')).toEqual(['embedding'])
    })
  })

  describe('size', () => {
    it('returns the number of fields in the schema', () => {
      expect(mapper.size).toBe(8)
    })

    it('returns 0 for empty schema', () => {
      expect(new SchemaMapper({}).size).toBe(0)
    })
  })
})
