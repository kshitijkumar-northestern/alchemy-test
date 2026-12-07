import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, LineChart, Line, ReferenceLine,
} from 'recharts'
import { ChartCard, ChartTooltip } from '../charts/ChartCard.jsx'
import { useChartTheme } from '../../hooks/useChartTheme.js'
import { fmtCompact, fmtPct } from '../../lib/format.js'

/** Revenue against net income, and the margin trend, per reported period (see buildPeriodSeries). */
export function FinancialsCharts({ revenue, margins }) {
  const t = useChartTheme()

  return (
    <div className="chart-grid">
      {revenue.length > 0 && (
        <ChartCard
          title="Revenue and net income"
          hint="Top line against bottom line, per reported period."
          legend={[
            { label: 'Revenue', color: t.c.s1, shape: 'area' },
            { label: 'Net income', color: t.c.s2, shape: 'area' },
          ]}
          table={{
            columns: [
              { key: 'period', label: 'Period' },
              { key: 'revenue', label: 'Revenue', numeric: true, format: fmtCompact },
              { key: 'netIncome', label: 'Net income', numeric: true, format: fmtCompact },
            ],
            rows: revenue,
          }}
        >
          <ResponsiveContainer>
            <BarChart data={revenue} margin={t.margin} barGap={2} barCategoryGap="28%">
              <CartesianGrid vertical={false} />
              <XAxis dataKey="period" {...t.xAxis} />
              <YAxis tickFormatter={fmtCompact} {...t.yAxis} />
              <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={<ChartTooltip format={fmtCompact} />} />
              <ReferenceLine y={0} stroke={t.c.axis} />
              <Bar dataKey="revenue" name="Revenue" fill={t.c.s1} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={t.animate} />
              <Bar dataKey="netIncome" name="Net income" fill={t.c.s2} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={t.animate} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {margins.length > 0 && (
        <ChartCard
          title="Margin trend"
          hint="Gross, operating, and net margin as a share of revenue."
          legend={[
            { label: 'Gross', color: t.c.s1 },
            { label: 'Operating', color: t.c.s2 },
            { label: 'Net', color: t.c.s3 },
          ]}
          table={{
            columns: [
              { key: 'period', label: 'Period' },
              { key: 'grossMargin', label: 'Gross', numeric: true, format: (v) => fmtPct(v) },
              { key: 'operatingMargin', label: 'Operating', numeric: true, format: (v) => fmtPct(v) },
              { key: 'netMargin', label: 'Net', numeric: true, format: (v) => fmtPct(v) },
            ],
            rows: margins,
          }}
        >
          <ResponsiveContainer>
            <LineChart data={margins} margin={t.margin}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="period" {...t.xAxis} />
              <YAxis tickFormatter={(v) => fmtPct(v, 0)} {...t.yAxis} />
              <Tooltip cursor={t.cursor} content={<ChartTooltip format={(v) => fmtPct(v, 2)} />} />
              {[['grossMargin', 'Gross', t.c.s1], ['operatingMargin', 'Operating', t.c.s2], ['netMargin', 'Net', t.c.s3]].map(([key, name, color]) => (
                <Line
                  key={key} type="monotone" dataKey={key} name={name} stroke={color} strokeWidth={2}
                  dot={{ r: 4, fill: color, stroke: t.c.surface, strokeWidth: 2 }}
                  activeDot={{ r: 5, fill: color, stroke: t.c.surface, strokeWidth: 2 }}
                  isAnimationActive={t.animate}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}
    </div>
  )
}
