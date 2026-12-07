import { useMemo } from 'react'
import { usePrefersReducedMotion, useTheme } from '../lib/theme.js'

// Series strokes are resolved to concrete colors (SVG presentation attributes
// can't rely on var()); grid, axis and tick styling comes from styles/analytics.css.
const VARS = {
  s1: '--series-1',
  s2: '--series-2',
  s3: '--series-3',
  axis: '--chart-axis',
  subtle: '--text-subtle',
  surface: '--surface',
}

export function useChartTheme() {
  const { theme } = useTheme()
  const reducedMotion = usePrefersReducedMotion()

  return useMemo(() => {
    const styles = getComputedStyle(document.documentElement)
    const c = Object.fromEntries(
      Object.entries(VARS).map(([key, cssVar]) => [key, styles.getPropertyValue(cssVar).trim()]),
    )
    return {
      c,
      animate: !reducedMotion,
      margin: { top: 8, right: 24, bottom: 0, left: 4 },
      xAxis: { tickLine: false, axisLine: { stroke: c.axis }, tickMargin: 8, minTickGap: 36 },
      yAxis: { tickLine: false, axisLine: false, tickMargin: 6, width: 48 },
      cursor: { stroke: c.axis, strokeWidth: 1 },
    }
    // theme drives the recompute: the CSS variables change with it
  }, [theme, reducedMotion]) // eslint-disable-line react-hooks/exhaustive-deps
}
