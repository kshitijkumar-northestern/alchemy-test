import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FinancialsContent } from './FinancialsPage.jsx'
import { apiFetch, errorMessage } from '../lib/api.js'

// theme.js reads window.matchMedia when it loads (the chart theme hook imports it).
vi.mock('../lib/theme.js', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: () => {} }),
  usePrefersReducedMotion: () => false,
  useThemeHotkey: () => {},
}))

vi.mock('../lib/api.js', () => ({ apiFetch: vi.fn(), errorMessage: vi.fn(() => 'Server down.') }))

// The real form renders; this keeps a handle on the props the page hands it.
const form = vi.hoisted(() => ({ props: null }))
vi.mock('../components/analytics/FinancialsForm.jsx', async (importOriginal) => {
  const { FinancialsForm } = await importOriginal()
  return {
    FinancialsForm: (props) => {
      form.props = props
      return FinancialsForm(props)
    },
  }
})

const render = () => renderToStaticMarkup(<FinancialsContent />)

describe('FinancialsContent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    form.props = null
  })

  it('opens on the lookup form with AAPL filled in and ready to submit', () => {
    const html = render()
    expect(html).toContain('<form class="panel form-panel" aria-label="Ticker lookup">')
    expect(html).toMatch(/<input id="symbol"[^>]*value="AAPL"/)
    expect(html).toContain('<button type="submit" class="btn btn--primary form-grid__submit">Get financials</button>')
    expect(form.props).toMatchObject({ symbol: 'AAPL', isLoading: false })
  })

  it('shows the empty-state hint and no results, statements, skeleton, or error before a lookup', () => {
    const html = render()
    expect(html).toContain(
      '<p class="empty-hint">Enter a ticker to score its statements against Soros-style checks on margins, cost discipline, leverage, and liquidity.</p>',
    )
    expect(html).not.toContain('class="results"')
    expect(html).not.toContain('Financial statements')
    expect(html).not.toContain('skeleton')
    expect(html).not.toContain('role="alert"')
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('fetches the ticker from /api/financials with its own timeout', async () => {
    apiFetch.mockResolvedValue({ symbol: 'AAPL', ratios: [], incomeStatement: [] })
    render()
    await form.props.onSubmit()
    expect(apiFetch).toHaveBeenCalledOnce()
    expect(apiFetch).toHaveBeenCalledWith('/api/financials/AAPL', { timeout: 60_000 })
    expect(errorMessage).not.toHaveBeenCalled()
  })

  it('turns a failed lookup into a message instead of throwing', async () => {
    const err = new Error('offline')
    apiFetch.mockRejectedValue(err)
    render()
    await expect(form.props.onSubmit()).resolves.toBeUndefined()
    expect(errorMessage).toHaveBeenCalledWith(err)
  })
})
