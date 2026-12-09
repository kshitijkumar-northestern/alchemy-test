import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { PairsSummary } from './PairsSummary.jsx'

// theme.js reads window.matchMedia when it loads; the summary never uses the theme.
vi.mock('../../lib/theme.js', () => ({ useTheme: () => ({ theme: 'light', toggleTheme: () => {} }) }))

// A cointegrated pair that made money, as POST /api/pairs returns it.
const RESULT = {
  symbols: { A: 'KO', B: 'PEP' },
  cointegrationPValue: 0.012,
  cointegrationInterpretation: 'Cointegrated at the 5% level',
  hedgeRatio: 1.23456,
  latestZScore: -1.5,
  trades: 14,
  cumulativeReturn: 0.0523,
  tradingDays: 250,
  dateRange: { start: '2024-01-02', end: '2024-12-31' },
}

const render = (overrides = {}) => renderToStaticMarkup(<PairsSummary result={{ ...RESULT, ...overrides }} />)

/** One Stat by its label: the value's class, its text with any trend icon stripped, and its note. */
function stat(html, label) {
  const m = html.match(new RegExp(
    `<dt class="stat__label">${label}</dt><dd class="([^"]*)">(.*?)</dd>(?:<dd class="stat__note">(.*?)</dd>)?</div>`,
  ))
  if (!m) throw new Error(`no stat labeled "${label}" in ${html}`)
  return { cls: m[1], value: m[2].replace(/<[^>]+>/g, ''), note: m[3] ?? null }
}

const status = (html) => html.match(/<span class="status status--(\w+)">(?:<svg.*?<\/svg>)?(.*?)<\/span>/).slice(1)

describe('PairsSummary', () => {
  it('heads the panel with both tickers and the backend interpretation', () => {
    const html = render()
    expect(html).toContain('<span class="ticker">KO</span><span class="panel__title-sep">/</span><span class="ticker">PEP</span>')
    expect(status(html)).toEqual(['good', 'Cointegrated at the 5% level'])
  })

  it.each([
    ['p < 0.05 as cointegrated', 0.049, 'good', '0.0490'],
    ['p >= 0.05 as not cointegrated', 0.05, 'bad', '0.0500'],
    ['a missing p-value as not run', null, 'na', '–'],
  ])('labels %s', (_, cointegrationPValue, expected, shown) => {
    const html = render({ cointegrationPValue })
    expect(status(html)[0]).toBe(expected)
    expect(stat(html, 'Cointegration p').value).toBe(shown)
  })

  it('formats the hedge ratio, signed z-score, and trade count', () => {
    const html = render()
    expect(stat(html, 'Hedge ratio')).toEqual({ cls: 'stat__value', value: '1.2346', note: null })
    expect(stat(html, 'Latest z-score').value).toBe('−1.50')
    expect(render({ latestZScore: 2.1 })).toContain('+2.10')
    expect(stat(html, 'Trades').value).toBe('14')
  })

  it('shows dashes for a missing trade count, hedge ratio, and z-score', () => {
    const html = render({ trades: undefined, hedgeRatio: null, latestZScore: undefined })
    expect(stat(html, 'Trades').value).toBe('–')
    expect(stat(html, 'Hedge ratio').value).toBe('–')
    expect(stat(html, 'Latest z-score').value).toBe('–')
  })

  it('shows a zero trade count rather than a dash', () => {
    expect(stat(render({ trades: 0 }), 'Trades').value).toBe('0')
  })

  it.each([
    ['a gain as up', 0.0523, 'stat__value stat__value--up', '+5.23%'],
    ['a loss as down', -0.0684, 'stat__value stat__value--down', '−6.84%'],
    ['a flat result as up', 0, 'stat__value stat__value--up', '0.00%'],
    ['a missing return with no trend', null, 'stat__value', '–'],
  ])('converts the return fraction to percent and marks %s', (_, cumulativeReturn, cls, value) => {
    const s = stat(render({ cumulativeReturn }), 'Cumulative return')
    expect(s.cls).toBe(cls)
    expect(s.value).toBe(value)
  })

  it('draws a trend icon only when the return has a direction', () => {
    expect(render()).toContain('<svg')
    // Stats carry no icon without a trend; the status label always has one.
    expect(render({ cumulativeReturn: null }).match(/<svg/g)).toHaveLength(1)
  })

  it('shows the period length with the date range as a note', () => {
    expect(stat(render(), 'Period')).toEqual({
      cls: 'stat__value', value: '250 days', note: 'Jan 2, 2024 to Dec 31, 2024',
    })
  })

  it('falls back to a dash and drops the note when the period is unknown', () => {
    const html = render({ tradingDays: null, dateRange: undefined })
    expect(stat(html, 'Period')).toEqual({ cls: 'stat__value', value: '–', note: null })
    expect(html).not.toContain('stat__note')
  })
})
