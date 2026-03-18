import { describe, it, expect } from 'vitest'
import { PhoneticMatcher, soundex } from '../PhoneticMatcher.js'

describe('soundex()', () => {
  describe('spec examples', () => {
    it("'Robert' → 'R163'", () => {
      expect(soundex('Robert')).toBe('R163')
    })

    it("'Rupert' → 'R163' (same as Robert)", () => {
      expect(soundex('Rupert')).toBe('R163')
    })

    it("'Smith' → 'S530'", () => {
      expect(soundex('Smith')).toBe('S530')
    })

    it("'Smyth' → 'S530' (same as Smith — Y removed)", () => {
      expect(soundex('Smyth')).toBe('S530')
    })
  })

  describe('consonant mapping', () => {
    it('B, F, P, V → 1 (all code to 1, adjacent → collapsed to single 1)', () => {
      // A + b(1) + f(1, adjacent same) + p(1, adjacent same) + v(1, adjacent same)
      // collapsed: [1] → padded: [1,0,0] → A100
      expect(soundex('Abfpv')).toBe('A100')
    })

    it('C, G, J, K, Q, S, X, Z → 2 (all adjacent → single 2)', () => {
      // A + c(2) + g(2, adj) + j(2, adj) + k(2, adj) → collapsed [2] → A200
      expect(soundex('Acgjk')).toBe('A200')
    })

    it('D, T → 3', () => {
      // 'Adbt': A + d(3) + b(1) + t(3) → no adjacent same → [3,1,3] → A313
      expect(soundex('Adbt')).toBe('A313')
    })

    it('L → 4', () => {
      expect(soundex('Al')).toBe('A400')
    })

    it('M, N → 5 (adjacent → single 5)', () => {
      // A + m(5) + n(5, adjacent same) → collapsed [5] → A500
      expect(soundex('Amn')).toBe('A500')
    })

    it('R → 6', () => {
      expect(soundex('Ar')).toBe('A600')
    })
  })

  describe('vowel and H/W/Y removal', () => {
    it('vowels A E I O U are removed', () => {
      // 'Aaeiou' → first A, remaining aeiou → all removed → [] → A000
      expect(soundex('Aaeiou')).toBe('A000')
    })

    it('H is removed', () => {
      // 'Ahb' → A + h (removed) + b(1) → [1] → A100
      expect(soundex('Ahb')).toBe('A100')
    })

    it('W is removed', () => {
      expect(soundex('Awb')).toBe('A100')
    })

    it('Y is removed', () => {
      expect(soundex('Ayb')).toBe('A100')
    })
  })

  describe('adjacent duplicate collapsing', () => {
    it('collapses identical adjacent codes', () => {
      // 'Abbb' → A + b(1) + b(1, same) + b(1, same) → collapsed [1] → A100
      expect(soundex('Abbb')).toBe('A100')
    })

    it('keeps non-adjacent identical codes', () => {
      // 'Abab' → A + b(1) + a(removed) + b(1)
      // After removing vowels, digit list is [1, 1] — adjacent in the collected list → collapsed [1] → A100
      // (Per spec: "Gộp các số giống nhau đứng liền kề" = collapse in collected digit list)
      expect(soundex('Abab')).toBe('A100')
    })
  })

  describe('padding and truncation', () => {
    it('pads with 0 to reach 4 chars total', () => {
      expect(soundex('A')).toBe('A000')    // only first letter
      expect(soundex('Ab')).toBe('A100')   // 1 digit
      expect(soundex('Abr')).toBe('A160')  // 2 digits: b(1), r(6)
    })

    it('truncates to exactly 4 chars', () => {
      // 'Abcdlm' → A + b(1)+c(2)+d(3)+l(4)+m(5) → [1,2,3,4,5] → first 3: [1,2,3] → A123
      expect(soundex('Abcdlm')).toBe('A123')
    })
  })

  describe('edge cases', () => {
    it('empty string → 0000', () => {
      expect(soundex('')).toBe('0000')
    })

    it('single letter → X000', () => {
      expect(soundex('B')).toBe('B000')
      expect(soundex('Z')).toBe('Z000')
    })

    it('case-insensitive input', () => {
      expect(soundex('robert')).toBe('R163')
      expect(soundex('ROBERT')).toBe('R163')
      expect(soundex('Robert')).toBe('R163')
    })
  })
})

describe('PhoneticMatcher', () => {
  it('matches words that sound alike (Robert / Rupert)', () => {
    expect(new PhoneticMatcher('Robert').match('Rupert')).toBe(true)
    expect(new PhoneticMatcher('Rupert').match('Robert')).toBe(true)
  })

  it('matches Smith and Smyth', () => {
    expect(new PhoneticMatcher('Smith').match('Smyth')).toBe(true)
  })

  it('matches Johnson and Johnsen', () => {
    expect(new PhoneticMatcher('Johnson').match('Johnsen')).toBe(true)
  })

  it('does not match phonetically different names', () => {
    expect(new PhoneticMatcher('Robert').match('Smith')).toBe(false)
    expect(new PhoneticMatcher('Johnson').match('Williams')).toBe(false)
  })

  it('is case-insensitive', () => {
    expect(new PhoneticMatcher('robert').match('RUPERT')).toBe(true)
  })

  it('matches word against itself', () => {
    expect(new PhoneticMatcher('Alice').match('Alice')).toBe(true)
  })
})
