/** Initial values for the backtest form. Numbers stay as typed (strings) once edited. */
export const PAIRS_DEFAULTS = {
  stock1: 'SPY',
  stock2: 'IWM',
  startDate: '',
  endDate: '',
  zThreshold: 1.0,
  exitZ: 0.25,
  rollingWindow: 60,
}

// A cleared or unusable number field means "use the default". Number('') is 0, so without this
// an emptied input would send 0 instead.
function numberOr(value, fallback) {
  if (value == null || String(value).trim() === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

/**
 * Form values -> POST /api/pairs body. An empty date lets the backend pick the range; an empty
 * number field sends its PAIRS_DEFAULTS value. A typed 0 is sent as is for the backend to check.
 */
export function toPairsRequest(params) {
  return {
    stock1: params.stock1,
    stock2: params.stock2,
    start_date: params.startDate || null,
    end_date: params.endDate || null,
    z_threshold: numberOr(params.zThreshold, PAIRS_DEFAULTS.zThreshold),
    exit_z: numberOr(params.exitZ, PAIRS_DEFAULTS.exitZ),
    rolling_window: numberOr(params.rollingWindow, PAIRS_DEFAULTS.rollingWindow),
  }
}

/** p < 0.05 reads as cointegrated; a missing p-value means the test couldn't run. */
export function cointegrationStatus(pValue) {
  if (pValue == null) return 'na'
  return pValue < 0.05 ? 'good' : 'bad'
}

// Both legs rebased to 100 at the first point. A leg with no usable base price stays null.
function normalizePrices(priceSeries) {
  if (!priceSeries?.length) return []
  const base = priceSeries[0]
  return priceSeries.map((r) => ({
    date: r.date,
    a: base.priceA ? (r.priceA / base.priceA) * 100 : null,
    b: base.priceB ? (r.priceB / base.priceB) * 100 : null,
  }))
}

/** Backtest response -> chart rows for the price, spread, z-score, and return charts. */
export function buildPairsSeries(result) {
  return {
    price: normalizePrices(result?.priceSeries),
    // The entry band is drawn as one area spanning [lower, upper].
    spread: (result?.spreadSeries || []).map((r) => ({
      date: r.date, spread: r.spread, mean: r.mean, upper: r.entryUpper, lower: r.entryLower,
      band: r.entryLower != null && r.entryUpper != null ? [r.entryLower, r.entryUpper] : null,
    })),
    z: (result?.zHistory || []).map((r) => ({ date: r.date, z: r.z })),
    // Cumulative return in percent; a missing point counts as flat.
    pnl: (result?.pnlSeries || []).map((r) => ({ date: r.date, pnl: (r.cumulativeReturn ?? 0) * 100 })),
  }
}
