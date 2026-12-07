const isNum = (n) => typeof n === 'number' && Number.isFinite(n)
const MINUS = '−'

const withSign = (s, n, signed) => (n < 0 ? `${MINUS}${s}` : signed && n > 0 ? `+${s}` : s)

/** 1284 -> "1.3K", 4.2e9 -> "4.2B". */
export function fmtCompact(n) {
  if (!isNum(n)) return '–'
  const a = Math.abs(n)
  const short = (v) => String(Number(v.toFixed(1))) // 600.0 -> "600", 4.25 -> "4.3"
  const body =
    a >= 1e12 ? `${short(a / 1e12)}T` :
    a >= 1e9 ? `${short(a / 1e9)}B` :
    a >= 1e6 ? `${short(a / 1e6)}M` :
    a >= 1e3 ? `${short(a / 1e3)}K` :
    String(Number(a.toFixed(2)))
  return withSign(body, n)
}

export function fmtNum(n, digits = 2, { signed = false } = {}) {
  if (!isNum(n)) return '–'
  return withSign(Math.abs(n).toFixed(digits), n, signed)
}

/** Percent of an already-scaled value: fmtPct(12.3) -> "12.3%". */
export function fmtPct(n, digits = 1, { signed = false } = {}) {
  if (!isNum(n)) return '–'
  return `${fmtNum(n, digits, { signed })}%`
}

export function fmtInt(n) {
  return isNum(n) ? n.toLocaleString() : '–'
}

const dateFmtShort = new Intl.DateTimeFormat(undefined, { month: 'short', year: '2-digit' })
const dateFmtLong = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
const parseDay = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : null)

/** "2024-01-05" -> "Jan 24" for axis ticks. */
export function fmtDateTick(s) {
  const d = parseDay(s)
  return d ? dateFmtShort.format(d) : s
}

/** "2024-01-05" -> "Jan 5, 2024" for tooltips and tables. */
export function fmtDateLong(s) {
  const d = parseDay(s)
  return d ? dateFmtLong.format(d) : s
}
