import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import AnalyticsPage from './AnalyticsPage.jsx'

// Each view's content has its own tests; here they only mark which panel rendered.
vi.mock('./PairsTradingPage.jsx', async () => {
  const { createElement } = await import('react')
  return { PairsTradingContent: () => createElement('div', { 'data-content': 'pairs' }) }
})
vi.mock('./FinancialsPage.jsx', async () => {
  const { createElement } = await import('react')
  return { FinancialsContent: () => createElement('div', { 'data-content': 'financials' }) }
})

const PAIRS_INTRO = 'Optional cointegration test, the OLS spread with its ±1.2σ entry band, and a daily backtest on live prices.'
const FINANCIALS_INTRO = 'Margins, cost discipline, leverage, and liquidity from the latest reported statements.'

const render = (url) => renderToStaticMarkup(
  <MemoryRouter initialEntries={[url]}>
    <AnalyticsPage />
  </MemoryRouter>,
)
const tab = (html, id) => html.match(new RegExp(`<button [^>]*id="tab-${id}"[^>]*>`))[0]

function expectView(html, selected, other, { label, intro }) {
  expect(tab(html, selected)).toContain('aria-selected="true"')
  expect(tab(html, selected)).toContain('tabindex="0"')
  expect(tab(html, other)).toContain('aria-selected="false"')
  expect(tab(html, other)).toContain('tabindex="-1"')
  expect(html).toContain(`<div role="tabpanel" id="panel-${selected}" aria-labelledby="tab-${selected}" class="page__body">`)
  expect(html).toContain(`<h2 class="page__title">${label}</h2>`)
  expect(html).toContain(`<p class="page__lede">${intro}</p>`)
  expect(html).toContain(`<div data-content="${selected}"></div>`)
  expect(html).not.toContain(`data-content="${other}"`)
}

const pairs = (html) => expectView(html, 'pairs', 'financials', { label: 'Pairs trading', intro: PAIRS_INTRO })
const financials = (html) => expectView(html, 'financials', 'pairs', { label: 'Financials', intro: FINANCIALS_INTRO })

describe('AnalyticsPage', () => {
  it('lists both views as tabs controlling their panels', () => {
    const html = render('/pairs')
    expect(html).toContain('<div class="tabs" role="tablist" aria-label="Analytics views">')
    expect(tab(html, 'pairs')).toContain('aria-controls="panel-pairs"')
    expect(tab(html, 'financials')).toContain('aria-controls="panel-financials"')
  })

  it('shows pairs trading on /pairs', () => {
    pairs(render('/pairs'))
  })

  it('shows financials on /financials', () => {
    financials(render('/financials'))
  })

  it('defaults /analytics to pairs trading', () => {
    pairs(render('/analytics'))
  })

  it('lets ?view= pick the view on /analytics', () => {
    financials(render('/analytics?view=financials'))
    pairs(render('/analytics?view=pairs'))
  })

  it('lets ?view= override the path', () => {
    pairs(render('/financials?view=pairs'))
  })

  it('falls back to the pairs panel for an unknown view', () => {
    const html = render('/analytics?view=bogus')
    expect(html).toContain('id="panel-pairs"')
    expect(html).toContain(`<p class="page__lede">${PAIRS_INTRO}</p>`)
    expect(html).toContain('<div data-content="pairs"></div>')
  })
})
