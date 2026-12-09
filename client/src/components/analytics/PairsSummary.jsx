import { StatGrid, Stat, StatusLabel } from '../ui/Stat.jsx'
import { cointegrationStatus } from '../../lib/pairs.js'
import { fmtDateLong, fmtNum, fmtPct } from '../../lib/format.js'

/** Pair header with the cointegration verdict, then the backtest's headline numbers. */
export function PairsSummary({ result }) {
  const ret = result.cumulativeReturn != null ? result.cumulativeReturn * 100 : null

  return (
    <section className="panel" aria-labelledby="pairs-summary">
      <header className="panel__head">
        <h3 id="pairs-summary" className="panel__title">
          <span className="ticker">{result.symbols.A}</span>
          <span className="panel__title-sep">/</span>
          <span className="ticker">{result.symbols.B}</span>
        </h3>
        <StatusLabel status={cointegrationStatus(result.cointegrationPValue)}>
          {result.cointegrationInterpretation}
        </StatusLabel>
      </header>
      <StatGrid>
        <Stat label="Hedge ratio" value={fmtNum(result.hedgeRatio, 4)} />
        <Stat label="Cointegration p" value={fmtNum(result.cointegrationPValue, 4)} />
        <Stat label="Latest z-score" value={fmtNum(result.latestZScore, 2, { signed: true })} />
        <Stat label="Trades" value={result.trades ?? '–'} />
        <Stat
          label="Cumulative return"
          value={fmtPct(ret, 2, { signed: true })}
          trend={ret == null ? null : ret >= 0 ? 'up' : 'down'}
        />
        <Stat
          label="Period"
          value={result.tradingDays != null ? `${result.tradingDays} days` : '–'}
          note={result.dateRange ? `${fmtDateLong(result.dateRange.start)} to ${fmtDateLong(result.dateRange.end)}` : null}
        />
      </StatGrid>
    </section>
  )
}
