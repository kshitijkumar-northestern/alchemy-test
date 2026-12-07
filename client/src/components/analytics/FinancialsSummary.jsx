import { StatGrid, Stat, StatusLabel } from '../ui/Stat.jsx'
import { debtToEquity, summarizeRatios } from '../../lib/financials.js'
import { fmtPct } from '../../lib/format.js'

/** Ticker header with the overall verdict, then latest margins, growth, and leverage. */
export function FinancialsSummary({ data, latest, growth }) {
  const { pass, total, health: [status, verdict] } = summarizeRatios(data.ratios)

  return (
    <section className="panel" aria-labelledby="fin-summary">
      <header className="panel__head">
        <h3 id="fin-summary" className="panel__title">
          <span className="ticker ticker--lg">{data.symbol}</span>
          {data.demoData && <span className="badge">Demo data</span>}
        </h3>
        <StatusLabel status={status}>
          {total > 0 ? `${verdict} · ${pass} of ${total} checks pass` : verdict}
        </StatusLabel>
      </header>
      <StatGrid>
        <Stat label="Gross margin" value={fmtPct(latest.grossMargin)} />
        <Stat label="Operating margin" value={fmtPct(latest.operatingMargin)} />
        <Stat label="Net margin" value={fmtPct(latest.netMargin)} />
        <Stat label="Revenue YoY" value={fmtPct(growth, 1, { signed: true })} trend={growth == null ? null : growth >= 0 ? 'up' : 'down'} />
        <Stat label="Debt to equity" value={debtToEquity(data.ratios)} />
      </StatGrid>
    </section>
  )
}
