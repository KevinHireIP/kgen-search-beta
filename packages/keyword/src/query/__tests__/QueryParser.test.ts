import { describe, it, expect } from 'vitest'
import { QueryParser } from '../QueryParser.js'
import type { QueryASTNode } from '../QueryParser.js'

const parser = new QueryParser()

// Helper to cast ast from Record<string, unknown> to our typed nodes
const ast = (raw: string): QueryASTNode | undefined =>
  parser.parse(raw).ast as unknown as QueryASTNode | undefined

describe('QueryParser', () => {
  // ── empty / whitespace ────────────────────────────────────────────────────

  describe('empty input', () => {
    it('returns empty terms for empty string', () => {
      const result = parser.parse('')
      expect(result.terms).toEqual([])
      expect(result.ast).toBeUndefined()
    })

    it('returns empty terms for whitespace-only string', () => {
      const result = parser.parse('   ')
      expect(result.terms).toEqual([])
      expect(result.ast).toBeUndefined()
    })
  })

  // ── mode detection ────────────────────────────────────────────────────────

  describe('detectMode', () => {
    it('detects phrase mode for quoted input', () => {
      expect(parser.detectMode('"hello world"')).toBe('phrase')
    })

    it('detects boolean mode for AND', () => {
      expect(parser.detectMode('react AND node')).toBe('boolean')
    })

    it('detects boolean mode for OR', () => {
      expect(parser.detectMode('react OR node')).toBe('boolean')
    })

    it('detects boolean mode for NOT', () => {
      expect(parser.detectMode('react NOT angular')).toBe('boolean')
    })

    it('does NOT detect boolean for lowercase and/or/not', () => {
      expect(parser.detectMode('react and node')).toBe('simple')
    })

    it('does NOT detect boolean for partial matches like "android"', () => {
      expect(parser.detectMode('android developer')).toBe('simple')
    })

    it('detects wildcard mode for trailing *', () => {
      expect(parser.detectMode('react*')).toBe('wildcard')
    })

    it('does NOT detect wildcard for lone asterisk', () => {
      // Single * is not a valid wildcard prefix
      expect(parser.detectMode('*')).toBe('simple')
    })

    it('defaults to simple mode', () => {
      expect(parser.detectMode('react developer')).toBe('simple')
    })

    it('prioritizes phrase over boolean', () => {
      // Entire input is in quotes — phrase wins even if AND is present
      expect(parser.detectMode('"react AND node"')).toBe('phrase')
    })

    it('prioritizes boolean over wildcard', () => {
      expect(parser.detectMode('react* AND node')).toBe('boolean')
    })
  })

  // ── simple mode ───────────────────────────────────────────────────────────

  describe('simple mode', () => {
    it('parses single term', () => {
      const result = parser.parse('react')
      expect(result.terms).toEqual(['react'])
      const node = ast('react')!
      expect(node.type).toBe('term')
      if (node.type === 'term') expect(node.value).toBe('react')
    })

    it('parses multiple terms as implicit AND chain', () => {
      const result = parser.parse('react developer senior')
      expect(result.terms).toEqual(['react', 'developer', 'senior'])

      // Should be left-folded AND: ((react AND developer) AND senior)
      const root = ast('react developer senior')!
      expect(root.type).toBe('and')
      if (root.type === 'and') {
        expect(root.right.type).toBe('term')
        if (root.right.type === 'term') expect(root.right.value).toBe('senior')
        expect(root.left.type).toBe('and')
        if (root.left.type === 'and') {
          if (root.left.left.type === 'term') expect(root.left.left.value).toBe('react')
          if (root.left.right.type === 'term') expect(root.left.right.value).toBe('developer')
        }
      }
    })

    it('trims extra whitespace', () => {
      const result = parser.parse('  react   node  ')
      expect(result.terms).toEqual(['react', 'node'])
    })
  })

  // ── phrase mode ───────────────────────────────────────────────────────────

  describe('phrase mode', () => {
    it('parses quoted phrase', () => {
      const result = parser.parse('"hello world"')
      expect(result.terms).toEqual(['hello world'])
      const node = ast('"hello world"')!
      expect(node.type).toBe('phrase')
      if (node.type === 'phrase') expect(node.value).toBe('hello world')
    })

    it('handles empty quotes', () => {
      const result = parser.parse('""')
      expect(result.terms).toEqual([])
      const node = ast('""')!
      expect(node.type).toBe('phrase')
      if (node.type === 'phrase') expect(node.value).toBe('')
    })
  })

  // ── wildcard mode ─────────────────────────────────────────────────────────

  describe('wildcard mode', () => {
    it('parses single wildcard term', () => {
      const result = parser.parse('react*')
      expect(result.terms).toEqual(['react'])
      const node = ast('react*')!
      expect(node.type).toBe('wildcard')
      if (node.type === 'wildcard') expect(node.prefix).toBe('react')
    })

    it('parses mixed wildcard + term', () => {
      const result = parser.parse('react* developer')
      expect(result.terms).toEqual(['react', 'developer'])
      // AND chain: (wildcard:react AND term:developer)
      const root = ast('react* developer')!
      expect(root.type).toBe('and')
    })
  })

  // ── boolean mode ──────────────────────────────────────────────────────────

  describe('boolean mode', () => {
    it('parses simple AND', () => {
      const result = parser.parse('react AND node')
      expect(result.terms).toEqual(['react', 'node'])
      const root = ast('react AND node')!
      expect(root.type).toBe('and')
      if (root.type === 'and') {
        expect(root.left).toEqual({ type: 'term', value: 'react' })
        expect(root.right).toEqual({ type: 'term', value: 'node' })
      }
    })

    it('parses simple OR', () => {
      const result = parser.parse('react OR vue')
      expect(result.terms).toEqual(['react', 'vue'])
      const root = ast('react OR vue')!
      expect(root.type).toBe('or')
      if (root.type === 'or') {
        expect(root.left).toEqual({ type: 'term', value: 'react' })
        expect(root.right).toEqual({ type: 'term', value: 'vue' })
      }
    })

    it('parses NOT as exclusion', () => {
      const result = parser.parse('react NOT angular')
      expect(result.terms).toEqual(['react', 'angular'])
      const root = ast('react NOT angular')!
      expect(root.type).toBe('not')
      if (root.type === 'not') {
        expect(root.include).toEqual({ type: 'term', value: 'react' })
        expect(root.exclude).toEqual({ type: 'term', value: 'angular' })
      }
    })

    it('respects AND > NOT > OR precedence', () => {
      // "a OR b AND c NOT d" should parse as: a OR ((b AND c) NOT d)
      const result = parser.parse('a OR b AND c NOT d')
      expect(result.terms).toEqual(['a', 'b', 'c', 'd'])
      const root = ast('a OR b AND c NOT d')!
      expect(root.type).toBe('or')
      if (root.type === 'or') {
        // Left: a
        expect(root.left).toEqual({ type: 'term', value: 'a' })
        // Right: (b AND c) NOT d
        expect(root.right.type).toBe('not')
        if (root.right.type === 'not') {
          expect(root.right.exclude).toEqual({ type: 'term', value: 'd' })
          expect(root.right.include.type).toBe('and')
          if (root.right.include.type === 'and') {
            expect(root.right.include.left).toEqual({ type: 'term', value: 'b' })
            expect(root.right.include.right).toEqual({ type: 'term', value: 'c' })
          }
        }
      }
    })

    it('parses complex chain: react AND node NOT angular', () => {
      const result = parser.parse('react AND node NOT angular')
      expect(result.terms).toEqual(['react', 'node', 'angular'])
      const root = ast('react AND node NOT angular')!
      // (react AND node) NOT angular
      expect(root.type).toBe('not')
      if (root.type === 'not') {
        expect(root.exclude).toEqual({ type: 'term', value: 'angular' })
        expect(root.include.type).toBe('and')
        if (root.include.type === 'and') {
          expect(root.include.left).toEqual({ type: 'term', value: 'react' })
          expect(root.include.right).toEqual({ type: 'term', value: 'node' })
        }
      }
    })

    it('handles quoted phrase inside boolean', () => {
      const result = parser.parse('"hello world" AND react')
      expect(result.terms).toEqual(['hello world', 'react'])
      const root = ast('"hello world" AND react')!
      expect(root.type).toBe('and')
      if (root.type === 'and') {
        expect(root.left.type).toBe('phrase')
        if (root.left.type === 'phrase') expect(root.left.value).toBe('hello world')
        expect(root.right).toEqual({ type: 'term', value: 'react' })
      }
    })

    it('handles wildcard inside boolean', () => {
      const result = parser.parse('react* AND node')
      expect(result.terms).toEqual(['react', 'node'])
      const root = ast('react* AND node')!
      expect(root.type).toBe('and')
      if (root.type === 'and') {
        expect(root.left.type).toBe('wildcard')
        if (root.left.type === 'wildcard') expect(root.left.prefix).toBe('react')
      }
    })

    it('handles multiple OR operators', () => {
      const result = parser.parse('a OR b OR c')
      expect(result.terms).toEqual(['a', 'b', 'c'])
      const root = ast('a OR b OR c')!
      // Left-associative: (a OR b) OR c
      expect(root.type).toBe('or')
      if (root.type === 'or') {
        expect(root.right).toEqual({ type: 'term', value: 'c' })
        expect(root.left.type).toBe('or')
      }
    })
  })
})
