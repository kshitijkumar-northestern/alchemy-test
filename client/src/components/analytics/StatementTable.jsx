import { useState } from 'react'
import { formatStatementCell, periodColumns } from '../../lib/financials.js'

const STATEMENT_PREVIEW_ROWS = 8

/** One financial statement as a table with a sticky item column, collapsed to the first rows. */
export function StatementTable({ title, rows }) {
  const [expanded, setExpanded] = useState(false)
  if (!rows?.length) return null
  const cols = periodColumns(rows[0])
  const visible = expanded ? rows : rows.slice(0, STATEMENT_PREVIEW_ROWS)

  return (
    <section className="panel statement" aria-label={title}>
      <header className="panel__head">
        <h4 className="panel__title">{title}</h4>
        <span className="panel__meta">{rows.length} line items · {cols.length} periods</span>
      </header>
      <div className="data-table-wrap" tabIndex={0} role="region" aria-label={`${title} table`}>
        <table className="data-table data-table--sticky">
          <thead>
            <tr>
              <th scope="col">Item</th>
              {cols.map((c) => <th key={c} scope="col" className="num">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, i) => (
              <tr key={i}>
                <th scope="row">{row.Item}</th>
                {cols.map((c) => (
                  <td key={c} className="num">{formatStatementCell(row[c])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > STATEMENT_PREVIEW_ROWS && (
        <button className="link-btn statement__toggle" type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
          {expanded ? 'Show fewer rows' : `Show all ${rows.length} rows`}
        </button>
      )}
    </section>
  )
}
