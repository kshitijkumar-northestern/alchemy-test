import { describe, expect, it } from 'vitest'
import {
  buildPeriodSeries, categorize, debtToEquity, findRow, formatStatementCell, meetsStatus,
  periodColumns, ratioLabel, summarizeRatios,
} from './financials.js'

const EMPTY = { revenue: [], margins: [], growth: null, latest: {} }

// Newest period first, as the backend reports statements.
const row = (Item, values, periods = ['2025-09-27', '2024-09-28', '2023-09-30']) =>
  ({ Item, ...Object.fromEntries(periods.map((p, i) => [p, values[i]])) })

describe('periodColumns', () => {
  it('lists every key except Item, in row order', () => {
    expect(periodColumns(row('Total Revenue', [1, 2, 3]))).toEqual(['2025-09-27', '2024-09-28', '2023-09-30'])
    expect(periodColumns({ Item: 'x' })).toEqual([])
  })
})

describe('findRow', () => {
  const rows = [
    { Item: 'Operating Revenue' },
    { Item: 'Total Revenue' },
    { Item: 'Net Income' },
  ]

  it('tries patterns in priority order rather than row order', () => {
    expect(findRow(rows, 'total\\s*revenue', 'revenue')).toBe(rows[1])
  })

  it('falls back to a later pattern', () => {
    expect(findRow(rows.filter((r) => r.Item !== 'Total Revenue'), 'total\\s*revenue', 'revenue')).toBe(rows[0])
  })

  it('matches case-insensitively and with flexible spacing', () => {
    expect(findRow([{ Item: 'NET  INCOME' }], 'net\\s*income')).toEqual({ Item: 'NET  INCOME' })
  })

  it('returns null for no rows or no match', () => {
    expect(findRow(undefined, 'x')).toBeNull()
    expect(findRow([], 'x')).toBeNull()
    expect(findRow(rows, 'ebitda')).toBeNull()
  })
})

describe('buildPeriodSeries', () => {
  it('returns the empty shape for missing statements or no revenue row', () => {
    expect(buildPeriodSeries(undefined)).toEqual(EMPTY)
    expect(buildPeriodSeries([])).toEqual(EMPTY)
    expect(buildPeriodSeries([row('Net Income', [1, 2, 3])])).toEqual(EMPTY)
  })

  it("reads revenue from Yahoo's newer label, never from cost of revenue", () => {
    const out = buildPeriodSeries([
      row('Reconciled Cost Of Revenue', [50, 40, 30]),
      row('Cost Of Revenue', [50, 40, 30]),
      row('Operating Revenue', [200, 100, 80]),
      row('Gross Profit', [150, 60, 50]),
    ])
    expect(out.revenue.map((r) => r.revenue)).toEqual([80, 100, 200])
    expect(out.latest.grossMargin).toBe(75)
  })

  it('orders periods oldest first and computes margins as a percent of revenue', () => {
    const out = buildPeriodSeries([
      row('Total Revenue', [200, 100, 400]),
      row('Gross Profit', [80, 50, 100]),
      row('Operating Income', [50, 20, 40]),
      row('Net Income', [20, 10, -40]),
    ])
    expect(out.revenue).toEqual([
      { period: '2023-09-30', revenue: 400, netIncome: -40 },
      { period: '2024-09-28', revenue: 100, netIncome: 10 },
      { period: '2025-09-27', revenue: 200, netIncome: 20 },
    ])
    expect(out.margins).toEqual([
      { period: '2023-09-30', grossMargin: 25, operatingMargin: 10, netMargin: -10 },
      { period: '2024-09-28', grossMargin: 50, operatingMargin: 20, netMargin: 10 },
      { period: '2025-09-27', grossMargin: 40, operatingMargin: 25, netMargin: 10 },
    ])
    expect(out.latest).toBe(out.margins[2])
    expect(out.growth).toBe(100)
  })

  it('shortens timestamp period keys to year and month', () => {
    const out = buildPeriodSeries([row('Total Revenue', [2, 1], ['2025-09-27 00:00:00', '2024-09-28 00:00:00'])])
    expect(out.revenue.map((r) => r.period)).toEqual(['2024-09', '2025-09'])
  })

  it('turns non-numeric cells into nulls and skips margins without a usable revenue', () => {
    const out = buildPeriodSeries([
      row('Total Revenue', [200, 0, 'N/A']),
      row('Gross Profit', ['N/A', 10, 10]),
      row('Net Income', [50, 5, 5]),
    ])
    expect(out.revenue).toEqual([
      { period: '2023-09-30', revenue: null, netIncome: 5 },
      { period: '2024-09-28', revenue: 0, netIncome: 5 },
      { period: '2025-09-27', revenue: 200, netIncome: 50 },
    ])
    expect(out.margins).toEqual([
      { period: '2023-09-30', grossMargin: null, operatingMargin: null, netMargin: null },
      { period: '2024-09-28', grossMargin: null, operatingMargin: null, netMargin: null },
      { period: '2025-09-27', grossMargin: null, operatingMargin: null, netMargin: 25 },
    ])
  })

  it('leaves net income and margins null when their rows are missing', () => {
    const out = buildPeriodSeries([row('Total Revenue', [300, 200, 100])])
    expect(out.revenue.map((r) => r.netIncome)).toEqual([null, null, null])
    expect(out.latest).toEqual({ period: '2025-09-27', grossMargin: null, operatingMargin: null, netMargin: null })
  })

  describe('growth', () => {
    const growthOf = (latest, prev) =>
      buildPeriodSeries([row('Total Revenue', [latest, prev], ['2025-09-27', '2024-09-28'])]).growth

    it('is the change from the previous period in percent', () => {
      expect(growthOf(220, 200)).toBe(10)
      expect(growthOf(150, 200)).toBe(-25)
      expect(growthOf(200, 200)).toBe(0)
    })

    it('measures against the size of a negative previous value', () => {
      expect(growthOf(50, -100)).toBe(150)
    })

    it('is null when the previous value is zero or either value is missing', () => {
      expect(growthOf(100, 0)).toBeNull()
      expect(growthOf(100, 'N/A')).toBeNull()
      expect(growthOf('N/A', 100)).toBeNull()
    })

    it('is null with a single period', () => {
      expect(buildPeriodSeries([row('Total Revenue', [100], ['2025-09-27'])]).growth).toBeNull()
    })

    it('uses only the two most recent periods', () => {
      expect(buildPeriodSeries([row('Total Revenue', [110, 100, 1])]).growth).toBe(10)
    })
  })
})

describe('categorize', () => {
  it('groups by keyword, keeping input order within each group', () => {
    const ratios = [
      { name: 'Gross Margin (resilience)' },
      { name: 'SG&A / Gross Profit (cost discipline)' },
      { name: 'R&D / Gross Profit (innovation spend)' },
      { name: 'Depreciation / Gross Profit (asset intensity)' },
      { name: 'Interest Exp / Operating Income (debt burden)' },
      { name: 'Net Margin (profit capture)' },
      { name: 'Debt to Equity (leverage)' },
      { name: 'Cash vs Current Debt (liquidity)' },
    ]
    const g = categorize(ratios)
    expect(Object.keys(g)).toEqual(['Profitability', 'Cost discipline', 'Leverage and liquidity'])
    expect(g.Profitability.map((r) => r.name)).toEqual(['Gross Margin (resilience)', 'Net Margin (profit capture)'])
    expect(g['Cost discipline'].map((r) => r.name)).toEqual([
      'SG&A / Gross Profit (cost discipline)',
      'R&D / Gross Profit (innovation spend)',
      'Depreciation / Gross Profit (asset intensity)',
    ])
    expect(g['Leverage and liquidity'].map((r) => r.name)).toEqual([
      'Interest Exp / Operating Income (debt burden)',
      'Debt to Equity (leverage)',
      'Cash vs Current Debt (liquidity)',
    ])
  })

  it('matches case-insensitively, and margin wins over cost keywords', () => {
    const g = categorize([{ name: 'OPERATING MARGIN' }, { name: 'R&D margin' }])
    expect(g.Profitability).toHaveLength(2)
    expect(g['Cost discipline']).toHaveLength(0)
  })

  it('returns three empty groups for no ratios', () => {
    expect(categorize(undefined)).toEqual({ Profitability: [], 'Cost discipline': [], 'Leverage and liquidity': [] })
  })
})

describe('summarizeRatios', () => {
  const ratios = (pass, other, total) =>
    Array.from({ length: total }, (_, i) => ({ name: `r${i}`, meets: i < pass ? true : other }))

  it.each([
    [9, 9, ['good', 'Strong']],
    [8, 9, ['good', 'Strong']],
    [7, 9, ['warn', 'Mixed']],
    [6, 9, ['warn', 'Mixed']],
    [5, 9, ['bad', 'Weak']],
    [4, 5, ['good', 'Strong']],
    [3, 5, ['warn', 'Mixed']],
    [2, 5, ['bad', 'Weak']],
  ])('%i of %i passing is %j', (pass, total, health) => {
    expect(summarizeRatios(ratios(pass, false, total))).toEqual({ pass, total, health })
  })

  it('does not count checks that could not be computed as passing', () => {
    expect(summarizeRatios(ratios(7, null, 9))).toEqual({ pass: 7, total: 9, health: ['warn', 'Mixed'] })
  })

  it.each([
    ['missing', undefined],
    ['null', null],
    ['empty', []],
  ])('gives a neutral verdict, not Strong, when ratios are %s', (_label, input) => {
    expect(summarizeRatios(input)).toEqual({ pass: 0, total: 0, health: ['na', 'No checks available'] })
  })

  it.each([
    [1, 1, ['good', 'Strong']],
    [0, 1, ['good', 'Strong']],
    [0, 2, ['bad', 'Weak']],
  ])('still grades a short list: %i of %i passing is %j', (pass, total, health) => {
    expect(summarizeRatios(ratios(pass, false, total))).toEqual({ pass, total, health })
  })
})

describe('debtToEquity', () => {
  it('returns the reported value as is', () => {
    expect(debtToEquity([{ name: 'Gross Margin', value: '46%' }, { name: 'Debt to Equity (leverage)', value: '4.29' }])).toBe('4.29')
  })

  it('matches case-insensitively and with flexible spacing', () => {
    expect(debtToEquity([{ name: 'DEBT  TO  EQUITY', value: '0.8' }])).toBe('0.8')
  })

  it('returns a dash when the ratio or its value is missing', () => {
    expect(debtToEquity([{ name: 'Gross Margin', value: '46%' }])).toBe('–')
    expect(debtToEquity([{ name: 'Debt to Equity', value: null }])).toBe('–')
    expect(debtToEquity(undefined)).toBe('–')
  })
})

describe('ratioLabel', () => {
  it.each([
    ['Gross Margin (resilience)', 'Gross Margin'],
    ['CapEx / Net Income (cash demands)', 'CapEx / Net Income'],
    ['Operating Margin', 'Operating Margin'],
    ['Cash (USD) vs Debt', 'Cash (USD) vs Debt'],
    ['Net Margin (profit capture)  ', 'Net Margin'],
  ])('%j -> %j', (name, label) => {
    expect(ratioLabel(name)).toBe(label)
  })
})

describe('meetsStatus', () => {
  it.each([
    [true, { status: 'good', label: 'Pass' }],
    [false, { status: 'bad', label: 'Fail' }],
    [null, { status: 'na', label: 'N/A' }],
    [undefined, { status: 'na', label: 'N/A' }],
  ])('%s -> %j', (meets, out) => {
    expect(meetsStatus(meets)).toEqual(out)
  })
})

describe('formatStatementCell', () => {
  it('groups thousands for numbers', () => {
    expect(formatStatementCell(416161000000)).toBe('416,161,000,000')
    expect(formatStatementCell(-12715000000)).toBe('-12,715,000,000')
    expect(formatStatementCell(7.46)).toBe('7.46')
    expect(formatStatementCell(0)).toBe('0')
  })

  it('passes text through and shows a dash for missing cells', () => {
    expect(formatStatementCell('N/A')).toBe('N/A')
    expect(formatStatementCell('')).toBe('')
    expect(formatStatementCell(null)).toBe('–')
    expect(formatStatementCell(undefined)).toBe('–')
  })
})
