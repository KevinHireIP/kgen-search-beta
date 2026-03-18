import { describe, it, expect } from 'vitest'
import { GlobMatcher, globToRegex } from '../GlobMatcher.js'

describe('GlobMatcher', () => {
  describe('* wildcard — matches any sequence', () => {
    it('* at start matches any prefix', () => {
      expect(new GlobMatcher('*.ts').match('index.ts')).toBe(true)
      expect(new GlobMatcher('*.ts').match('src/app.ts')).toBe(true)
    })

    it('* at end matches any suffix', () => {
      expect(new GlobMatcher('react*').match('react')).toBe(true)
      expect(new GlobMatcher('react*').match('react-dom')).toBe(true)
      expect(new GlobMatcher('react*').match('reactivity')).toBe(true)
    })

    it('* in the middle', () => {
      expect(new GlobMatcher('re*ct').match('react')).toBe(true)
      expect(new GlobMatcher('re*ct').match('rect')).toBe(true)
      expect(new GlobMatcher('re*ct').match('reabcdefct')).toBe(true)
    })

    it('* matches empty sequence', () => {
      expect(new GlobMatcher('react*').match('react')).toBe(true) // * matches ''
    })

    it('standalone * matches any string', () => {
      expect(new GlobMatcher('*').match('')).toBe(true)
      expect(new GlobMatcher('*').match('anything here')).toBe(true)
    })

    it('two stars works as wildcard', () => {
      expect(new GlobMatcher('**').match('anything')).toBe(true)
    })

    it('does not match across wrong pattern', () => {
      expect(new GlobMatcher('*.ts').match('index.tsx')).toBe(false)
    })
  })

  describe('? wildcard — matches exactly one character', () => {
    it('? matches any single character', () => {
      expect(new GlobMatcher('re?ct').match('react')).toBe(true)
      expect(new GlobMatcher('re?ct').match('reyct')).toBe(true)
    })

    it('? does not match empty', () => {
      expect(new GlobMatcher('re?ct').match('rect')).toBe(false)
    })

    it('? does not match two characters', () => {
      expect(new GlobMatcher('re?ct').match('reabct')).toBe(false)
    })

    it('multiple ? wildcards', () => {
      expect(new GlobMatcher('r??ct').match('react')).toBe(true)
      expect(new GlobMatcher('r??ct').match('rxct')).toBe(false) // only 1 char between r and ct
    })
  })

  describe('special regex chars are escaped (no injection)', () => {
    it('. is literal, not "any char"', () => {
      expect(new GlobMatcher('a.b').match('a.b')).toBe(true)
      expect(new GlobMatcher('a.b').match('axb')).toBe(false)
    })

    it('+ is literal', () => {
      expect(new GlobMatcher('a+b').match('a+b')).toBe(true)
      expect(new GlobMatcher('a+b').match('ab')).toBe(false)
    })

    it('^ and $ are literal', () => {
      expect(new GlobMatcher('^hello$').match('^hello$')).toBe(true)
      expect(new GlobMatcher('^hello$').match('hello')).toBe(false)
    })

    it('(group) is literal', () => {
      expect(new GlobMatcher('(a)').match('(a)')).toBe(true)
      expect(new GlobMatcher('(a)').match('a')).toBe(false)
    })

    it('[bracket] is literal', () => {
      expect(new GlobMatcher('[abc]').match('[abc]')).toBe(true)
      expect(new GlobMatcher('[abc]').match('a')).toBe(false)
    })

    it('{braces} are literal', () => {
      expect(new GlobMatcher('*.{ts,tsx}').match('index.{ts,tsx}')).toBe(true)
      expect(new GlobMatcher('*.{ts,tsx}').match('index.ts')).toBe(false)
    })

    it('backslash is literal', () => {
      expect(new GlobMatcher('C:\\*').match('C:\\')).toBe(true)
      expect(new GlobMatcher('C:\\*').match('C:\\file.txt')).toBe(true)
    })
  })

  describe('case-sensitive (default)', () => {
    it('rejects when case differs', () => {
      expect(new GlobMatcher('Hello').match('hello')).toBe(false)
      expect(new GlobMatcher('*.TS').match('index.ts')).toBe(false)
    })
  })

  describe('case-insensitive (caseSensitive: false)', () => {
    it('matches when case differs', () => {
      expect(new GlobMatcher('*.TS', { caseSensitive: false }).match('index.ts')).toBe(true)
      expect(new GlobMatcher('Hello*', { caseSensitive: false }).match('hello world')).toBe(true)
    })
  })

  describe('edge cases', () => {
    it('empty pattern matches only empty string', () => {
      expect(new GlobMatcher('').match('')).toBe(true)
      expect(new GlobMatcher('').match('a')).toBe(false)
    })

    it('pattern with only ? does not match empty string', () => {
      expect(new GlobMatcher('?').match('')).toBe(false)
      expect(new GlobMatcher('?').match('a')).toBe(true)
    })
  })
})

describe('globToRegex', () => {
  it('produces anchored regex (^ and $)', () => {
    const re = globToRegex('hello')
    expect(re.source).toBe('^hello$')
  })

  it('* → .*', () => {
    const re = globToRegex('a*b')
    expect(re.source).toBe('^a.*b$')
  })

  it('? → .', () => {
    const re = globToRegex('a?b')
    expect(re.source).toBe('^a.b$')
  })

  it('applies flags', () => {
    const re = globToRegex('hello', 'i')
    expect(re.flags).toContain('i')
  })
})
