import { describe, it, expect } from 'vitest'
import type { ISchemaMap } from '@kevinsearch/core'
import { FieldBooster } from '../FieldBooster.js'

const booster = new FieldBooster()

const schema: ISchemaMap = {
  title: { type: 'text', boost: 10 },
  body: { type: 'text', boost: 1 },
  tags: { type: 'keyword' },           // no boost defined
  status: { type: 'keyword', boost: 0 }, // explicit zero boost
}

describe('FieldBooster', () => {
  it('multiplies by schema boost when present', () => {
    expect(booster.boost(1.5, 'title', schema)).toBe(15)
  })

  it('returns baseScore when field has boost=1', () => {
    expect(booster.boost(2.0, 'body', schema)).toBe(2.0)
  })

  it('returns baseScore when field has no boost defined', () => {
    expect(booster.boost(1.5, 'tags', schema)).toBe(1.5)
  })

  it('returns 0 when field boost is 0', () => {
    expect(booster.boost(1.5, 'status', schema)).toBe(0)
  })

  it('returns baseScore when schema is undefined', () => {
    expect(booster.boost(1.5, 'title')).toBe(1.5)
  })

  it('returns baseScore when field is not in schema', () => {
    expect(booster.boost(1.5, 'unknown', schema)).toBe(1.5)
  })

  it('handles baseScore of 0', () => {
    expect(booster.boost(0, 'title', schema)).toBe(0)
  })

  it('handles fractional boost values', () => {
    const fractionalSchema: ISchemaMap = {
      description: { type: 'text', boost: 0.5 },
    }
    expect(booster.boost(2.0, 'description', fractionalSchema)).toBe(1.0)
  })
})
