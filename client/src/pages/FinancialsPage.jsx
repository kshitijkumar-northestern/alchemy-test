import { useMemo, useState } from 'react'
import { FinancialsCharts } from '../components/analytics/FinancialsCharts.jsx'
import { FinancialsForm } from '../components/analytics/FinancialsForm.jsx'
import { FinancialsSummary } from '../components/analytics/FinancialsSummary.jsx'
import { RatioGroups } from '../components/analytics/RatioGroups.jsx'
import { ResultsSkeleton } from '../components/analytics/ResultsSkeleton.jsx'
import { StatementTable } from '../components/analytics/StatementTable.jsx'
import { ErrorToast } from '../components/ui/ErrorToast.jsx'
import { apiFetch, errorMessage } from '../lib/api.js'
import { buildPeriodSeries } from '../lib/financials.js'

const FINANCIALS_TIMEOUT_MS = 60_000

export function FinancialsContent() {
  const [symbol, setSymbol] = useState('AAPL')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(null)
  const [data, setData] = useState(null)

  const lookup = async () => {
    setError(null); setData(null); setIsLoading(true)
    try {
      const sym = symbol.trim().toUpperCase()
      setData(await apiFetch(`/api/financials/${encodeURIComponent(sym)}`, { timeout: FINANCIALS_TIMEOUT_MS }))
    } catch (err) {
      setError(`Couldn’t load ${symbol.trim().toUpperCase() || 'that ticker'}. ${errorMessage(err)}`)
    } finally {
      setIsLoading(false)
    }
  }

  const { revenue, margins, growth, latest } = useMemo(() => buildPeriodSeries(data?.incomeStatement), [data])

  return (
    <>
      <FinancialsForm symbol={symbol} onSymbolChange={setSymbol} onSubmit={lookup} isLoading={isLoading} />

      <ErrorToast message={error} onClose={() => setError(null)} />

      {isLoading && !data && <ResultsSkeleton />}

      {!data && !isLoading && (
        <p className="empty-hint">
          Enter a ticker to score its statements against Soros-style checks on margins, cost discipline, leverage, and liquidity.
        </p>
      )}

      {data && (
        <div className="results">
          <FinancialsSummary data={data} latest={latest} growth={growth} />
          <FinancialsCharts revenue={revenue} margins={margins} />
          <RatioGroups ratios={data.ratios} />

          <section className="statements" aria-labelledby="statements-heading">
            <h3 id="statements-heading" className="section-title">Financial statements</h3>
            <StatementTable title="Income statement" rows={data.incomeStatement} />
            <StatementTable title="Balance sheet" rows={data.balanceSheet} />
            <StatementTable title="Cash flow" rows={data.cashFlow} />
          </section>
        </div>
      )}
    </>
  )
}
