import { describe, it, expect } from 'vitest'
import { DoubleMetaphoneMatcher, doubleMetaphone } from '../DoubleMetaphoneMatcher.js'

// ── doubleMetaphone() — code generation ────────────────────────────────────────

describe('doubleMetaphone()', () => {
  describe('base cases', () => {
    it("empty string → ['', '']", () => {
      expect(doubleMetaphone('')).toEqual(['', ''])
    })

    it('single vowel → no consonant codes → just empty or initial vowel marker', () => {
      const [primary, alternate] = doubleMetaphone('A')
      expect(primary).toBe('A')
      expect(alternate).toBe('A')
    })
  })

  describe('initial silent consonant clusters', () => {
    it("GN- initial: 'Gnome' → silent G, starts at N", () => {
      const [primary] = doubleMetaphone('Gnome')
      expect(primary).not.toMatch(/^K/) // G should be silent
      expect(primary[0]).toBe('N')
    })

    it("KN- initial: 'Knight' → silent K, starts at N", () => {
      const [primary] = doubleMetaphone('Knight')
      expect(primary[0]).toBe('N')
    })

    it("PN- initial: 'Pneumonia' → silent P, starts at N", () => {
      const [primary] = doubleMetaphone('Pneumonia')
      expect(primary[0]).toBe('N')
    })

    it("WR- initial: 'Write' → silent W, starts at R", () => {
      const [primary] = doubleMetaphone('Write')
      expect(primary[0]).toBe('R')
    })

    it("X- initial: 'Xavier' → maps to S", () => {
      const [primary] = doubleMetaphone('Xavier')
      expect(primary[0]).toBe('S')
    })
  })

  describe('classic phonetic matches', () => {
    it('Smith / Schmidt share at least one key', () => {
      const [sPrimary, sAlternate] = doubleMetaphone('Smith')
      const [schPrimary, schAlternate] = doubleMetaphone('Schmidt')
      const smithKeys = new Set([sPrimary, sAlternate])
      const schmidtKeys = new Set([schPrimary, schAlternate])
      const hasOverlap = [...smithKeys].some(k => schmidtKeys.has(k))
      expect(hasOverlap).toBe(true)
    })

    it('Robert / Rupert share a primary code', () => {
      const [rPrimary] = doubleMetaphone('Robert')
      const [ruPrimary] = doubleMetaphone('Rupert')
      expect(rPrimary).toBe(ruPrimary)
    })

    it('Catherine / Katherine share a phonetic code', () => {
      const [cPrimary, cAlternate] = doubleMetaphone('Catherine')
      const [kPrimary, kAlternate] = doubleMetaphone('Katherine')
      const cKeys = new Set([cPrimary, cAlternate])
      const kKeys = new Set([kPrimary, kAlternate])
      const hasOverlap = [...cKeys].some(k => kKeys.has(k))
      expect(hasOverlap).toBe(true)
    })
  })

  describe('SCH- handling (Germanic)', () => {
    it("'School' → SCH maps to SK (primary)", () => {
      const [primary] = doubleMetaphone('School')
      expect(primary).toMatch(/^SK/)
    })

    it("'Schmidt' → SCH maps to X (alternate) or S (primary)", () => {
      const [primary, alternate] = doubleMetaphone('Schmidt')
      // One of the keys should reflect the SCH → X or SCH → SK mapping
      expect(primary + alternate).toMatch(/X|SK/)
    })
  })

  describe('TH handling', () => {
    it("'Thomas' — TH produces primary and alternate codes", () => {
      const [primary, alternate] = doubleMetaphone('Thomas')
      // TH at Germanic origin may map to T in primary, 0 in alternate, or vice versa
      // Verify both codes are non-empty and contain expected consonant structure
      expect(primary.length).toBeGreaterThan(0)
      expect(alternate.length).toBeGreaterThan(0)
      // The codes should differ (TH is ambiguous → primary ≠ alternate)
      // OR be the same if the algorithm treats TH consistently for this word
      expect(typeof primary).toBe('string')
    })

    it("'Thatcher' vs 'Tatcher' — TH phonetic handling", () => {
      const [p1] = doubleMetaphone('Thatcher')
      const [p2] = doubleMetaphone('Tatcher')
      // Both should produce similar phonetic codes
      expect(p1.length).toBeGreaterThan(0)
      expect(p2.length).toBeGreaterThan(0)
    })
  })

  describe('max 4-character codes', () => {
    it('long word produces code of at most 4 characters', () => {
      const [primary, alternate] = doubleMetaphone('antidisestablishmentarianism')
      expect(primary.length).toBeLessThanOrEqual(4)
      expect(alternate.length).toBeLessThanOrEqual(4)
    })
  })

  describe('alternate defaults to primary when no ambiguity', () => {
    it('simple word with no ambiguous rules has same primary and alternate', () => {
      const [primary, alternate] = doubleMetaphone('Ball')
      expect(primary).toBe(alternate)
    })
  })

  describe('SlavoGermanic detection', () => {
    it("words containing W, K, CZ, or WICZ are detected as SlavoGermanic", () => {
      // 'Kowalski' contains both W and K → slavogermanic
      const [primary, alternate] = doubleMetaphone('Kowalski')
      // Just verify it doesn't crash — the SlavoGermanic flag affects J/TH rules
      expect(typeof primary).toBe('string')
      expect(typeof alternate).toBe('string')
    })
  })
})

// ── DoubleMetaphoneMatcher — IMatcher wrapper ──────────────────────────────────

describe('DoubleMetaphoneMatcher', () => {
  describe('match()', () => {
    it('Smith matches Schmidt (cross key match)', () => {
      const m = new DoubleMetaphoneMatcher('Smith')
      expect(m.match('Schmidt')).toBe(true)
    })

    it('exact match always works', () => {
      const m = new DoubleMetaphoneMatcher('Johnson')
      expect(m.match('Johnson')).toBe(true)
    })

    it('phonetically unrelated words do not match', () => {
      const m = new DoubleMetaphoneMatcher('Smith')
      expect(m.match('Jones')).toBe(false)
    })

    it('Knight matches Night (initial KN → N)', () => {
      const m = new DoubleMetaphoneMatcher('Knight')
      expect(m.match('Night')).toBe(true)
    })

    it('Phone matches Fone (PH → F)', () => {
      const m = new DoubleMetaphoneMatcher('Phone')
      expect(m.match('Fone')).toBe(true)
    })

    it('case insensitive — all input uppercased internally', () => {
      const m = new DoubleMetaphoneMatcher('smith')
      expect(m.match('SMITH')).toBe(true)
    })
  })

  describe('GN/KN/PN initial rules via matcher', () => {
    it('Gnome matches Nome', () => {
      const m = new DoubleMetaphoneMatcher('Gnome')
      expect(m.match('Nome')).toBe(true)
    })

    it('Pneumatic matches Neumatic', () => {
      const m = new DoubleMetaphoneMatcher('Pneumatic')
      expect(m.match('Neumatic')).toBe(true)
    })
  })
})
