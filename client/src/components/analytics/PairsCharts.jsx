import { useMemo } from 'react'
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, AreaChart, Area, ReferenceLine, ComposedChart,
} from 'recharts'
import { ChartCard, ChartTooltip } from '../charts/ChartCard.jsx'
import { useChartTheme } from '../../hooks/useChartTheme.js'
import { buildPairsSeries } from '../../lib/pairs.js'
import { fmtCompact, fmtDateLong, fmtDateTick, fmtNum, fmtPct } from '../../lib/format.js'

const dateCol = { key: 'date', label: 'Date', format: fmtDateLong }
const POSITION_LABELS = { 1: 'Long', [-1]: 'Short', 0: 'Flat' }

/** Normalized prices, spread with its entry band, z-score, and cumulative return. */
export function PairsCharts({ result, entryZ, exitZ }) {
  const t = useChartTheme()
  const { price, spread, z, pnl } = useMemo(() => buildPairsSeries(result), [result])

  return (
    <div className="chart-grid">
      {price.length > 0 && (
        <ChartCard
          title="Normalized price"
          hint="Both legs rebased to 100 at the start of the window."
          legend={[
            { label: result.symbols.A, color: t.c.s1 },
            { label: result.symbols.B, color: t.c.s2 },
          ]}
          table={{
            columns: [dateCol,
              { key: 'a', label: result.symbols.A, numeric: true, format: (v) => fmtNum(v, 2) },
              { key: 'b', label: result.symbols.B, numeric: true, format: (v) => fmtNum(v, 2) }],
            rows: price,
          }}
        >
          <ResponsiveContainer>
            <LineChart data={price} margin={t.margin}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" tickFormatter={fmtDateTick} {...t.xAxis} />
              <YAxis domain={['auto', 'auto']} {...t.yAxis} />
              <Tooltip cursor={t.cursor} content={<ChartTooltip labelFormat={fmtDateLong} format={(v) => fmtNum(v, 2)} />} />
              <ReferenceLine y={100} stroke={t.c.axis} />
              <Line type="monotone" dataKey="a" name={result.symbols.A} stroke={t.c.s1} strokeWidth={2} dot={false} isAnimationActive={t.animate} />
              <Line type="monotone" dataKey="b" name={result.symbols.B} stroke={t.c.s2} strokeWidth={2} dot={false} isAnimationActive={t.animate} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      <ChartCard
        title="Spread and entry band"
        hint={`Spread is ${result.symbols.A} − (α + β·${result.symbols.B}) from one OLS over the window. Shaded band is its mean ±${fmtNum(entryZ, 1)}σ, where trades open.`}
        legend={[
          { label: 'Spread', color: t.c.s1 },
          { label: 'Mean', color: t.c.subtle },
          { label: 'Entry band', color: t.c.s1, shape: 'area' },
        ]}
        table={{
          columns: [dateCol,
            { key: 'spread', label: 'Spread', numeric: true, format: (v) => fmtNum(v, 3) },
            { key: 'mean', label: 'Mean', numeric: true, format: (v) => fmtNum(v, 3) },
            { key: 'lower', label: 'Lower', numeric: true, format: (v) => fmtNum(v, 3) },
            { key: 'upper', label: 'Upper', numeric: true, format: (v) => fmtNum(v, 3) }],
          rows: spread,
        }}
      >
        <ResponsiveContainer>
          <ComposedChart data={spread} margin={t.margin}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" tickFormatter={fmtDateTick} {...t.xAxis} />
            <YAxis domain={['auto', 'auto']} tickFormatter={fmtCompact} {...t.yAxis} />
            <Tooltip cursor={t.cursor} content={<ChartTooltip labelFormat={fmtDateLong} format={(v) => fmtNum(v, 3)} />} />
            <Area type="monotone" dataKey="band" name="Entry band" stroke="none" fill={t.c.s1} fillOpacity={0.1} isAnimationActive={t.animate} />
            <Line type="monotone" dataKey="mean" name="Mean" stroke={t.c.subtle} strokeWidth={1.25} dot={false} isAnimationActive={t.animate} />
            <Line type="monotone" dataKey="spread" name="Spread" stroke={t.c.s1} strokeWidth={2} dot={false} isAnimationActive={t.animate} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Z-score"
        hint={`Entry beyond ±${fmtNum(entryZ, 1)}, exit inside ±${fmtNum(exitZ, 2)}.`}
        table={{
          columns: [dateCol, { key: 'z', label: 'Z-score', numeric: true, format: (v) => fmtNum(v, 2, { signed: true }) }],
          rows: z,
        }}
      >
        <ResponsiveContainer>
          <LineChart data={z} margin={t.margin}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" tickFormatter={fmtDateTick} {...t.xAxis} />
            <YAxis tickFormatter={(v) => fmtNum(v, 1)} {...t.yAxis} />
            <Tooltip cursor={t.cursor} content={<ChartTooltip labelFormat={fmtDateLong} format={(v) => fmtNum(v, 2, { signed: true })} />} />
            <ReferenceLine y={0} stroke={t.c.axis} />
            <ReferenceLine y={entryZ} stroke={t.c.subtle} strokeDasharray="4 4" label={{ value: `+${fmtNum(entryZ, 1)}`, position: 'insideTopRight', className: 'chart-ref-label' }} />
            <ReferenceLine y={-entryZ} stroke={t.c.subtle} strokeDasharray="4 4" label={{ value: `${fmtNum(-entryZ, 1)}`, position: 'insideBottomRight', className: 'chart-ref-label' }} />
            <Line type="monotone" dataKey="z" name="Z-score" stroke={t.c.s1} strokeWidth={2} dot={false} isAnimationActive={t.animate} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Cumulative return"
        hint="Compounded daily. Each day's return goes to the position held at the previous close."
        table={{
          columns: [dateCol,
            { key: 'position', label: 'Position at close', format: (v) => POSITION_LABELS[v] ?? '–' },
            { key: 'pnl', label: 'Return', numeric: true, format: (v) => fmtPct(v, 2, { signed: true }) }],
          rows: pnl,
        }}
      >
        <ResponsiveContainer>
          <AreaChart data={pnl} margin={t.margin}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" tickFormatter={fmtDateTick} {...t.xAxis} />
            <YAxis tickFormatter={(v) => fmtPct(v, 0)} {...t.yAxis} />
            <Tooltip cursor={t.cursor} content={<ChartTooltip labelFormat={fmtDateLong} format={(v) => fmtPct(v, 2, { signed: true })} />} />
            <ReferenceLine y={0} stroke={t.c.axis} />
            <Area type="monotone" dataKey="pnl" name="Cumulative return" stroke={t.c.s1} strokeWidth={2} fill={t.c.s1} fillOpacity={0.1} isAnimationActive={t.animate} />
          </AreaChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  )
}
