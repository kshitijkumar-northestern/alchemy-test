import { StatusLabel } from '../ui/Stat.jsx'
import { categorize, meetsStatus, ratioLabel } from '../../lib/financials.js'

/** Soros-style checks grouped by theme; each shows its value, target, and pass/fail/N/A. */
export function RatioGroups({ ratios }) {
  const groups = categorize(ratios)

  return (
    <div className="ratio-grid">
      {Object.entries(groups).map(([group, items]) => items.length > 0 && (
        <section key={group} className="panel ratio-group" aria-label={group}>
          <h3 className="panel__title">{group}</h3>
          <ul className="ratio-list">
            {items.map((r) => {
              const m = meetsStatus(r.meets)
              return (
                <li key={r.name} className="ratio">
                  <div className="ratio__main">
                    <span className="ratio__name">{ratioLabel(r.name)}</span>
                    <span className="ratio__rule">Target {r.rule}</span>
                  </div>
                  <span className="ratio__value">{r.value}</span>
                  <StatusLabel status={m.status}>{m.label}</StatusLabel>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
