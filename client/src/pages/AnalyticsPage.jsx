import { useRef } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { PairsTradingContent } from './PairsTradingPage.jsx'
import { FinancialsContent } from './FinancialsPage.jsx'

const VIEWS = [
  {
    id: 'pairs',
    label: 'Pairs trading',
    intro: 'Optional cointegration test, the OLS spread with its ±1.2σ entry band, and a daily backtest on live prices.',
  },
  {
    id: 'financials',
    label: 'Financials',
    intro: 'Margins, cost discipline, leverage, and liquidity from the latest reported statements.',
  },
]

function AnalyticsPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const tabRefs = useRef({})

  // The URL is the source of truth: /analytics?view=, /pairs, or /financials.
  const view = searchParams.get('view') || (location.pathname.startsWith('/financials') ? 'financials' : 'pairs')

  const select = (id) => {
    if (location.pathname === '/analytics') setSearchParams({ view: id }, { replace: true })
    else navigate(id === 'financials' ? '/financials' : '/pairs')
  }

  // Roving focus between tabs with the arrow keys.
  const onTabKey = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const i = VIEWS.findIndex((v) => v.id === view)
    const next = VIEWS[(i + (e.key === 'ArrowRight' ? 1 : VIEWS.length - 1)) % VIEWS.length]
    select(next.id)
    tabRefs.current[next.id]?.focus()
  }

  const current = VIEWS.find((v) => v.id === view) || VIEWS[0]

  return (
    <div className="page">
      <div className="tabs" role="tablist" aria-label="Analytics views" onKeyDown={onTabKey}>
        {VIEWS.map((v) => (
          <button
            key={v.id}
            ref={(el) => { tabRefs.current[v.id] = el }}
            type="button"
            role="tab"
            id={`tab-${v.id}`}
            aria-selected={view === v.id}
            aria-controls={`panel-${v.id}`}
            tabIndex={view === v.id ? 0 : -1}
            className="tabs__tab"
            onClick={() => select(v.id)}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${current.id}`} aria-labelledby={`tab-${current.id}`} className="page__body">
        <header className="page__head">
          <h2 className="page__title">{current.label}</h2>
          <p className="page__lede">{current.intro}</p>
        </header>
        {current.id === 'pairs' ? <PairsTradingContent /> : <FinancialsContent />}
      </div>
    </div>
  )
}

export default AnalyticsPage
