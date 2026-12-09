import { useState } from 'react'
import { PairsCharts } from '../components/analytics/PairsCharts.jsx'
import { PairsForm } from '../components/analytics/PairsForm.jsx'
import { PairsInsight } from '../components/analytics/PairsInsight.jsx'
import { PairsSummary } from '../components/analytics/PairsSummary.jsx'
import { ResultsSkeleton } from '../components/analytics/ResultsSkeleton.jsx'
import { ErrorToast } from '../components/ui/ErrorToast.jsx'
import { errorMessage, postJson } from '../lib/api.js'
import { PAIRS_DEFAULTS, toPairsRequest } from '../lib/pairs.js'

// Backtest plus an optional AI note; allow longer than the default request timeout.
const PAIRS_TIMEOUT_MS = 120_000

export function PairsTradingContent() {
  const [params, setParams] = useState(PAIRS_DEFAULTS)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  const setParam = (key, value) => setParams((p) => ({ ...p, [key]: value }))

  const runBacktest = async () => {
    setError(null); setResult(null); setIsLoading(true)
    try {
      setResult(await postJson('/api/pairs', toPairsRequest(params), { timeout: PAIRS_TIMEOUT_MS }))
    } catch (err) {
      setError(`Backtest failed. ${errorMessage(err)}`)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <>
      <PairsForm params={params} onChange={setParam} onSubmit={runBacktest} isLoading={isLoading} />

      <ErrorToast message={error} onClose={() => setError(null)} />

      {isLoading && !result && <ResultsSkeleton />}

      {!result && !isLoading && (
        <p className="empty-hint">
          Pick two tickers that tend to move together, like SPY and IWM or KO and PEP, then run the backtest.
          Stock A is y and stock B is X, the hedge leg. The professor&apos;s example is BTC-USD against GC=F for 2025.
        </p>
      )}

      {result && (
        <div className="results">
          <PairsSummary result={result} />
          <PairsCharts result={result} entryZ={result.entryZ} exitZ={result.exitZ} />
          {result.sorosInsight && <PairsInsight text={result.sorosInsight} />}
        </div>
      )}
    </>
  )
}
