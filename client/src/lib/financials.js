/** Statement rows are {Item, <period>: value, ...}; this lists the period keys in row order. */
export function periodColumns(row) {
  return Object.keys(row).filter((k) => k !== 'Item')
}

/** First row whose Item matches a pattern, trying the patterns in priority order. */
export function findRow(rows, ...patterns) {
  if (!rows?.length) return null
  for (const p of patterns) {
    const re = new RegExp(p, 'i')
    const hit = rows.find((r) => re.test(r.Item))
    if (hit) return hit
  }
  return null
}

const num = (v) => (typeof v === 'number' ? v : null)

/**
 * Income statement (newest period first, as reported) -> oldest-first series for the
 * revenue and margin charts, the latest period's margins, and revenue growth over the
 * previous period in percent. Non-numeric cells ("N/A") become null.
 */
export function buildPeriodSeries(incomeStatement) {
  if (!incomeStatement?.length) return { revenue: [], margins: [], growth: null, latest: {} }
  // Yahoo labels revenue "Total Revenue" in older statements and "Operating Revenue" in newer ones.
  // Match whole names: a loose /revenue/ would pick "Cost Of Revenue", which comes first.
  const rev = findRow(incomeStatement, '^total\\s*revenue$', '^operating\\s*revenue$', '^revenue$')
  const ni = findRow(incomeStatement, 'net\\s*income')
  const gp = findRow(incomeStatement, 'gross\\s*profit')
  const op = findRow(incomeStatement, 'operating\\s*income')
  if (!rev) return { revenue: [], margins: [], growth: null, latest: {} }
  const cols = periodColumns(rev).reverse()
  // Timestamp-style keys ("2024-09-28 00:00:00") shorten to year and month.
  const period = (c) => (c.length > 10 ? c.slice(0, 7) : c)
  const revenue = cols.map((c) => ({
    period: period(c),
    revenue: num(rev[c]),
    netIncome: ni ? num(ni[c]) : null,
  }))
  const margins = cols.map((c) => {
    const r = rev[c]
    const pct = (v) => (typeof v === 'number' && typeof r === 'number' && r !== 0 ? (v / r) * 100 : null)
    return { period: period(c), grossMargin: pct(gp?.[c]), operatingMargin: pct(op?.[c]), netMargin: pct(ni?.[c]) }
  })

  let growth = null
  if (revenue.length >= 2) {
    const latest = revenue[revenue.length - 1]?.revenue
    const prev = revenue[revenue.length - 2]?.revenue
    if (typeof latest === 'number' && typeof prev === 'number' && prev !== 0) {
      growth = ((latest - prev) / Math.abs(prev)) * 100
    }
  }
  return { revenue, margins, growth, latest: margins[margins.length - 1] || {} }
}

/** Ratios grouped for display, in render order. Anything not about margins or costs is leverage. */
export function categorize(ratios) {
  const g = { Profitability: [], 'Cost discipline': [], 'Leverage and liquidity': [] }
  for (const r of ratios || []) {
    const n = r.name.toLowerCase()
    if (/margin/.test(n)) g.Profitability.push(r)
    else if (/sg&a|r&d|depreciation/.test(n)) g['Cost discipline'].push(r)
    else g['Leverage and liquidity'].push(r)
  }
  return g
}

/**
 * Pass count and an overall verdict: Strong when at most one check doesn't pass, Mixed when
 * at least 60% pass, otherwise Weak. Checks that couldn't be computed (meets: null) don't pass.
 * With no checks at all there is nothing to grade, so the verdict is neutral.
 */
export function summarizeRatios(ratios) {
  const rows = ratios || []
  const pass = rows.filter((r) => r.meets === true).length
  const total = rows.length
  return { pass, total, health: verdict(pass, total) }
}

function verdict(pass, total) {
  if (total === 0) return ['na', 'No checks available']
  if (pass >= total - 1) return ['good', 'Strong']
  if (pass >= Math.ceil(total * 0.6)) return ['warn', 'Mixed']
  return ['bad', 'Weak']
}

/** The reported debt-to-equity value, or a dash when that ratio is missing. */
export function debtToEquity(ratios) {
  return (ratios || []).find((x) => /debt\s*to\s*equity/i.test(x.name))?.value ?? '–'
}

/** "Gross Margin (resilience)" -> "Gross Margin": drops a trailing parenthetical note. */
export function ratioLabel(name) {
  return name.replace(/\s*\(.*?\)\s*$/, '')
}

const MEETS = {
  true: { status: 'good', label: 'Pass' },
  false: { status: 'bad', label: 'Fail' },
  null: { status: 'na', label: 'N/A' },
}

/** A ratio's meets flag (true, false, or null/missing when not computable) -> status label. */
export function meetsStatus(meets) {
  return MEETS[String(meets ?? null)]
}

/** Statement cell: numbers get thousands separators, text ("N/A") passes through, missing is a dash. */
export function formatStatementCell(value) {
  return typeof value === 'number' ? value.toLocaleString() : (value ?? '–')
}
