import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { FinancialsSummary } from './FinancialsSummary.jsx'

// theme.js reads window.matchMedia when it loads; the summary never uses the theme.
vi.mock('../../lib/theme.js', () => ({ useTheme: () => ({ theme: 'light', toggleTheme: () => {} }) }))

const ratio = (name, meets, value = '–') => ({ name, meets, value, rule: '> 0' })

const RATIOS = [
  ratio('Gross Margin (resilience)', true, '46.2%'),
  ratio('Operating Margin', true, '31.5%'),
  ratio('Debt to Equity', true, '1.52'),
]
const LATEST = { grossMargin: 46.21, operatingMargin: 31.51, netMargin: 23.97 }

const render = ({ data = {}, latest = LATEST, growth = 6.43 } = {}) => renderToStaticMarkup(
  <FinancialsSummary data={{ symbol: 'AAPL', ratios: RATIOS, ...data }} latest={latest} growth={growth} />,
)

/** One Stat by its label: the value's class and its text with any trend icon stripped. */
function stat(html, label) {
  const m = html.match(new RegExp(`<dt class="stat__label">${label}</dt><dd class="([^"]*)">(.*?)</dd>`))
  if (!m) throw new Error(`no stat labeled "${label}" in ${html}`)
  return { cls: m[1], value: m[2].replace(/<[^>]+>/g, '') }
}

const status = (html) => html.match(/<span class="status status--(\w+)">(?:<svg.*?<\/svg>)?(.*?)<\/span>/).slice(1)

describe('FinancialsSummary', () => {
  it('heads the panel with the ticker and no demo badge for live data', () => {
    const html = render()
    expect(html).toContain('<h3 id="fin-summary" class="panel__title"><span class="ticker ticker--lg">AAPL</span></h3>')
    expect(html).not.toContain('Demo data')
  })

  it('flags demo data with a badge', () => {
    expect(render({ data: { demoData: true } })).toContain('<span class="badge">Demo data</span>')
  })

  it.each([
    ['Strong when every check passes', [true, true, true], 'good', 'Strong · 3 of 3 checks pass'],
    ['Strong with a single miss', [true, true, true, false], 'good', 'Strong · 3 of 4 checks pass'],
    ['Mixed at 60% passing', [true, true, true, false, null], 'warn', 'Mixed · 3 of 5 checks pass'],
    ['Weak below 60%', [true, false, false, null, false], 'bad', 'Weak · 1 of 5 checks pass'],
  ])('grades the ratios as %s', (_, meets, expected, text) => {
    const ratios = meets.map((m, i) => ratio(`Check ${i}`, m))
    expect(status(render({ data: { ratios } }))).toEqual([expected, text])
  })

  it.each([
    ['empty', []],
    ['missing', undefined],
  ])('shows a neutral verdict without a count when the ratios are %s', (_, ratios) => {
    const html = render({ data: { ratios } })
    expect(status(html)).toEqual(['na', 'No checks available'])
    expect(stat(html, 'Debt to equity').value).toBe('–')
  })

  it('shows the latest margins and the reported debt to equity', () => {
    const html = render()
    expect(stat(html, 'Gross margin')).toEqual({ cls: 'stat__value', value: '46.2%' })
    expect(stat(html, 'Operating margin').value).toBe('31.5%')
    expect(stat(html, 'Net margin').value).toBe('24.0%')
    expect(stat(html, 'Debt to equity').value).toBe('1.52')
  })

  it('dashes margins the latest period could not compute', () => {
    const html = render({ latest: {} })
    expect(stat(html, 'Gross margin').value).toBe('–')
    expect(stat(html, 'Operating margin').value).toBe('–')
    expect(stat(html, 'Net margin').value).toBe('–')
  })

  it.each([
    ['growth as up', 6.43, 'stat__value stat__value--up', '+6.4%'],
    ['a decline as down', -3.2, 'stat__value stat__value--down', '−3.2%'],
    ['flat revenue as up', 0, 'stat__value stat__value--up', '0.0%'],
    ['unknown growth with no trend', null, 'stat__value', '–'],
  ])('signs revenue YoY and marks %s', (_, growth, cls, value) => {
    expect(stat(render({ growth }), 'Revenue YoY')).toEqual({ cls, value })
  })
})
