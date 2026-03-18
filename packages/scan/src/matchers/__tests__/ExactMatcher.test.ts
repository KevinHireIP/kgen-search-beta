import { describe, it, expect } from 'vitest'
import { ExactMatcher } from '../ExactMatcher.js'

describe('ExactMatcher', () => {
  describe('case-sensitive (default)', () => {
    it('matches identical strings', () => {
      expect(new ExactMatcher('hello').match('hello')).toBe(true)
    })

    it('rejects different strings', () => {
      expect(new ExactMatcher('hello').match('world')).toBe(false)
    })

    it('rejects when case differs', () => {
      expect(new ExactMatcher('Hello').match('hello')).toBe(false)
      expect(new ExactMatcher('hello').match('HELLO')).toBe(false)
    })

    it('rejects partial matches', () => {
      expect(new ExactMatcher('hello').match('hello world')).toBe(false)
      expect(new ExactMatcher('hello world').match('hello')).toBe(false)
    })

    it('matches empty string against empty pattern', () => {
      expect(new ExactMatcher('').match('')).toBe(true)
    })

    it('rejects empty string against non-empty pattern', () => {
      expect(new ExactMatcher('hello').match('')).toBe(false)
    })

    it('matches unicode text exactly', () => {
      expect(new ExactMatcher('Héllo').match('Héllo')).toBe(true)
      expect(new ExactMatcher('Héllo').match('Hello')).toBe(false)
    })
  })

  describe('case-insensitive (caseSensitive: false)', () => {
    it('matches identical strings', () => {
      expect(new ExactMatcher('hello', { caseSensitive: false }).match('hello')).toBe(true)
    })

    it('matches when case differs', () => {
      expect(new ExactMatcher('Hello', { caseSensitive: false }).match('hello')).toBe(true)
      expect(new ExactMatcher('hello', { caseSensitive: false }).match('HELLO')).toBe(true)
      expect(new ExactMatcher('TypeScript', { caseSensitive: false }).match('typescript')).toBe(true)
    })

    it('still rejects different strings', () => {
      expect(new ExactMatcher('hello', { caseSensitive: false }).match('world')).toBe(false)
    })

    it('still rejects partial matches', () => {
      expect(new ExactMatcher('hello', { caseSensitive: false }).match('hello world')).toBe(false)
    })

    it('matches empty string against empty pattern', () => {
      expect(new ExactMatcher('', { caseSensitive: false }).match('')).toBe(true)
    })
  })
})
