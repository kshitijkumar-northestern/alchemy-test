import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PairsTradingContent } from './PairsTradingPage.jsx'
import { errorMessage, postJson } from '../lib/api.js'

// theme.js reads window.matchMedia when it loads (the chart theme hook imports it).
vi.mock('../lib/theme.js', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: () => {} }),
  usePrefersReducedMotion: () => false,
  useThemeHotkey: () => {},
}))

vi.mock('../lib/api.js', () => ({ postJson: vi.fn(), errorMessage: vi.fn(() => 'Server down.') }))

// The real form renders; this keeps a handle on the props the page hands it.
const form = vi.hoisted(() => ({ props: null }))
vi.mock('../components/analytics/PairsForm.jsx', async (importOriginal) => {
  const { PairsForm } = await importOriginal()
  return {
    PairsForm: (props) => {
      form.props = props
      return PairsForm(props)
    },
  }
})

const render = () => renderToStaticMarkup(<PairsTradingContent />)

describe('PairsTradingContent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    form.props = null
  })

  it('opens on the form with the default tickers and the cointegration test on', () => {
    const html = render()
    expect(html).toContain('<form class="panel form-panel" aria-label="Backtest inputs">')
    expect(html).toMatch(/<input id="stock1"[^>]*value="SPY"/)
    expect(html).toMatch(/<input id="stock2"[^>]*value="IWM"/)
    expect(html).toMatch(/<input id="start-date"[^>]*value=""/)
    expect(html).toMatch(/<input id="end-date"[^>]*value=""/)
    expect(html).toMatch(/<input type="checkbox" checked=""\/>Run the Engle–Granger cointegration test/)
    expect(html).toContain('<button type="submit" class="btn btn--primary form-grid__submit">Run backtest</button>')
    expect(form.props).toMatchObject({
      params: { stock1: 'SPY', stock2: 'IWM', startDate: '', endDate: '', runCointegration: true },
      isLoading: false,
    })
  })

  it('shows the empty-state hint and no results, skeleton, or error before a run', () => {
    const html = render()
    expect(html).toContain('<p class="empty-hint">Pick two tickers that tend to move together, like SPY and IWM or KO and PEP')
    expect(html).toContain('Stock A is y and stock B is X, the hedge leg.')
    expect(html).not.toContain('class="results"')
    expect(html).not.toContain('skeleton')
    expect(html).not.toContain('role="alert"')
    expect(postJson).not.toHaveBeenCalled()
  })

  it('posts the form values to /api/pairs with the long backtest timeout', async () => {
    postJson.mockResolvedValue({ symbols: { A: 'SPY', B: 'IWM' } })
    render()
    await form.props.onSubmit()
    expect(postJson).toHaveBeenCalledOnce()
    expect(postJson).toHaveBeenCalledWith(
      '/api/pairs',
      { stock1: 'SPY', stock2: 'IWM', start_date: null, end_date: null, run_cointegration: true },
      { timeout: 120_000 },
    )
    expect(errorMessage).not.toHaveBeenCalled()
  })

  it('turns a failed backtest into a message instead of throwing', async () => {
    const err = new Error('offline')
    postJson.mockRejectedValue(err)
    render()
    await expect(form.props.onSubmit()).resolves.toBeUndefined()
    expect(errorMessage).toHaveBeenCalledWith(err)
  })
})
