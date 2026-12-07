import { describe, expect, it } from 'vitest'
import { fmtCompact, fmtDateLong, fmtDateTick, fmtInt, fmtNum, fmtPct } from './format.js'

const MINUS = '−'

describe('test environment', () => {
  // vitest.config.js pins these; without them the date and locale assertions below would be
  // either vacuous (UTC) or machine-dependent (locale).
  it('runs behind UTC in en-US, so a UTC parse of YYYY-MM-DD would land on the previous day', () => {
    const { timeZone, locale } = Intl.DateTimeFormat().resolvedOptions()
    expect(timeZone).toBe('America/Los_Angeles')
    expect(locale).toBe('en-US')
  })
})

describe('fmtCompact', () => {
  it.each([null, undefined, NaN, Infinity, -Infinity, '1200', {}])('returns an en dash for %s', (v) => {
    expect(fmtCompact(v)).toBe('–')
  })

  it.each([
    [0, '0'],
    [7, '7'],
    [12.5, '12.5'],
    [0.123, '0.12'],
    [999, '999'],
    [1000, '1K'],
    [1284, '1.3K'],
    [999_000, '999K'],
    [1e6, '1M'],
    [2_500_000, '2.5M'],
    [1e9, '1B'],
    [4.2e9, '4.2B'],
    [4.25e9, '4.3B'],
    [600e9, '600B'],
    [1e12, '1T'],
    [1.5e15, '1500T'],
  ])('formats %d as %s', (n, out) => {
    expect(fmtCompact(n)).toBe(out)
  })

  it('prefixes negatives with the Unicode minus sign, not a hyphen', () => {
    expect(fmtCompact(-1284)).toBe(`${MINUS}1.3K`)
    expect(fmtCompact(-5)).toBe(`${MINUS}5`)
    expect(fmtCompact(-2.5e12)).toBe(`${MINUS}2.5T`)
    expect(fmtCompact(-1284)).not.toContain('-')
  })

  it('never adds a plus sign', () => {
    expect(fmtCompact(1284)).toBe('1.3K')
  })
})

describe('fmtNum', () => {
  it.each([null, undefined, NaN, Infinity, '3.14'])('returns an en dash for %s', (v) => {
    expect(fmtNum(v)).toBe('–')
    expect(fmtNum(v, 2, { signed: true })).toBe('–')
  })

  it('defaults to two decimals', () => {
    expect(fmtNum(3.14159)).toBe('3.14')
    expect(fmtNum(0)).toBe('0.00')
    expect(fmtNum(2)).toBe('2.00')
  })

  it('honors the digits argument', () => {
    expect(fmtNum(2.413729, 4)).toBe('2.4137')
    expect(fmtNum(2.5, 0)).toBe('3')
    expect(fmtNum(0.25, 1)).toBe('0.3')
    expect(fmtNum(1234567.891, 1)).toBe('1234567.9')
  })

  it('uses the Unicode minus sign for negatives, signed or not', () => {
    expect(fmtNum(-0.5)).toBe(`${MINUS}0.50`)
    expect(fmtNum(-2.78312, 2, { signed: true })).toBe(`${MINUS}2.78`)
  })

  it('adds a plus sign only when signed and positive', () => {
    expect(fmtNum(1.5, 2, { signed: true })).toBe('+1.50')
    expect(fmtNum(1.5)).toBe('1.50')
    expect(fmtNum(0, 2, { signed: true })).toBe('0.00')
  })

  it('treats negative zero as zero', () => {
    expect(fmtNum(-0)).toBe('0.00')
    expect(fmtNum(-0, 2, { signed: true })).toBe('0.00')
  })
})

describe('fmtPct', () => {
  it('appends a percent sign to an already-scaled value', () => {
    expect(fmtPct(12.3)).toBe('12.3%')
    expect(fmtPct(46.2134)).toBe('46.2%')
    expect(fmtPct(0)).toBe('0.0%')
    expect(fmtPct(150, 0)).toBe('150%')
  })

  it('returns a bare en dash (no percent sign) for missing values', () => {
    expect(fmtPct(null)).toBe('–')
    expect(fmtPct(undefined, 2, { signed: true })).toBe('–')
    expect(fmtPct(NaN)).toBe('–')
  })

  it('signs like fmtNum', () => {
    expect(fmtPct(-15.8213, 2, { signed: true })).toBe(`${MINUS}15.82%`)
    expect(fmtPct(4.5, 1, { signed: true })).toBe('+4.5%')
    expect(fmtPct(0, 1, { signed: true })).toBe('0.0%')
    expect(fmtPct(-3)).toBe(`${MINUS}3.0%`)
  })
})

describe('fmtInt', () => {
  it('groups thousands with the locale separator', () => {
    expect(fmtInt(1234567)).toBe('1,234,567')
    expect(fmtInt(0)).toBe('0')
    expect(fmtInt(999)).toBe('999')
  })

  it('uses the locale minus (a hyphen in en-US) for negatives', () => {
    expect(fmtInt(-1234)).toBe('-1,234')
  })

  it.each([null, undefined, NaN, Infinity, '12'])('returns an en dash for %s', (v) => {
    expect(fmtInt(v)).toBe('–')
  })
})

describe('fmtDateTick', () => {
  it('shows month and two-digit year', () => {
    expect(fmtDateTick('2024-01-05')).toBe('Jan 24')
    expect(fmtDateTick('2025-12-31')).toBe('Dec 25')
  })

  it('reads the date as local midnight, not UTC', () => {
    expect(fmtDateTick('2024-01-01')).toBe('Jan 24')
  })

  it.each(['2024-1-5', '2024-01-05T10:00:00', 'Q3 2024', ''])('passes %j through unchanged', (s) => {
    expect(fmtDateTick(s)).toBe(s)
  })

  it('passes non-strings through unchanged', () => {
    expect(fmtDateTick(null)).toBe(null)
    expect(fmtDateTick(20240105)).toBe(20240105)
  })
})

describe('fmtDateLong', () => {
  it('shows month, day, and year', () => {
    expect(fmtDateLong('2024-01-05')).toBe('Jan 5, 2024')
    expect(fmtDateLong('2026-09-21')).toBe('Sep 21, 2026')
  })

  it('reads the date as local midnight, not UTC', () => {
    expect(fmtDateLong('2024-01-01')).toBe('Jan 1, 2024')
  })

  it('passes anything that is not YYYY-MM-DD through unchanged', () => {
    expect(fmtDateLong('2024-09-28 00:00:00')).toBe('2024-09-28 00:00:00')
    expect(fmtDateLong(undefined)).toBe(undefined)
  })
})
