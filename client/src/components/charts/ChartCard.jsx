import { useId, useState } from 'react'
import { Icon } from '../ui/Icon.jsx'

/** Legend keys mirror the mark: a short stroke for lines, a swatch for areas and bars. */
function Legend({ items }) {
  return (
    <ul className="legend">
      {items.map((item) => (
        <li key={item.label} className="legend__item">
          <span className={`legend__key legend__key--${item.shape || 'line'}`} style={{ '--key': item.color }} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

/** Values lead, series names follow; rows keyed with a short stroke of the series color. */
export function ChartTooltip({ active, payload, label, format, labelFormat }) {
  if (!active || !payload?.length) return null
  const fmt = (v) => {
    if (Array.isArray(v)) return `${fmt(v[0])} to ${fmt(v[1])}`
    if (format) return format(v)
    return typeof v === 'number' ? v.toFixed(2) : v
  }
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip__label">{labelFormat ? labelFormat(label) : label}</div>
      {payload
        .filter((p) => p.value != null)
        .map((p) => (
          <div key={p.name} className="chart-tooltip__row">
            <span className="chart-tooltip__key" style={{ '--key': p.color || p.stroke || p.fill }} aria-hidden="true" />
            <span className="chart-tooltip__name">{p.name}</span>
            <span className="chart-tooltip__value">{fmt(p.value)}</span>
          </div>
        ))}
    </div>
  )
}

function DataTable({ caption, columns, rows, maxHeight }) {
  return (
    <div className="data-table-wrap" style={maxHeight ? { maxHeight } : undefined} tabIndex={0} role="region" aria-label={caption}>
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col" className={col.numeric ? 'num' : undefined}>{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {columns.map((col) => (
                <td key={col.key} className={col.numeric ? 'num' : undefined}>
                  {col.format ? col.format(row[col.key], row) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A titled chart with an optional legend and a table view of the same data. */
export function ChartCard({ title, hint, legend, table, height = 240, children }) {
  const [view, setView] = useState('chart')
  const titleId = useId()

  return (
    <section className="panel chart-card" aria-labelledby={titleId}>
      <header className="chart-card__head">
        <div>
          <h3 id={titleId} className="panel__title">{title}</h3>
          {hint && <p className="panel__hint">{hint}</p>}
        </div>
        {table && (
          <div className="view-switch" role="group" aria-label={`Show ${title} as`}>
            {['chart', 'table'].map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                title={v === 'chart' ? 'Chart' : 'Table'}
              >
                <Icon name={v} size={14} />
                <span className="sr-only">{v === 'chart' ? 'Chart' : 'Table'}</span>
              </button>
            ))}
          </div>
        )}
      </header>

      {view === 'chart' ? (
        <>
          {legend && <Legend items={legend} />}
          <div className="chart-card__plot" style={{ height }}>{children}</div>
        </>
      ) : (
        <DataTable caption={`${title} data`} {...table} maxHeight={height + 30} />
      )}
    </section>
  )
}
