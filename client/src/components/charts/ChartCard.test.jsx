import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChartCard, ChartTooltip } from './ChartCard.jsx'

// Static rendering can't click the view switch, so a test that needs the table view queues the
// initial state ChartCard should start from. Every other render keeps the component's own.
const initialStates = vi.hoisted(() => [])
vi.mock('react', async (importOriginal) => {
  const React = await importOriginal()
  return { ...React, useState: (init) => React.useState(initialStates.length ? initialStates.shift() : init) }
})

afterEach(() => {
  initialStates.length = 0
})

describe('ChartTooltip', () => {
  const tip = (props) => renderToStaticMarkup(<ChartTooltip active label="Jan 2" {...props} />)
  const series = (overrides) => ({ name: 'Spread', value: 1.234, color: '#f00', ...overrides })

  it.each([
    ['inactive', { active: false, payload: [series()] }],
    ['without a payload', { payload: undefined }],
    ['with an empty payload', { payload: [] }],
  ])('renders nothing when %s', (_, props) => {
    expect(tip(props)).toBe('')
  })

  it('shows the label as given without a labelFormat', () => {
    expect(tip({ payload: [series()] })).toContain('<div class="chart-tooltip__label">Jan 2</div>')
  })

  it('passes the label through labelFormat when there is one', () => {
    const html = tip({ payload: [series()], labelFormat: (l) => `Day of ${l}` })
    expect(html).toContain('<div class="chart-tooltip__label">Day of Jan 2</div>')
  })

  it('shows numbers to two places and other values as they are without a format', () => {
    const html = tip({ payload: [series({ name: 'Z', value: 1.234 }), series({ name: 'Regime', value: 'calm' })] })
    expect(html).toContain('<span class="chart-tooltip__name">Z</span><span class="chart-tooltip__value">1.23</span>')
    expect(html).toContain('<span class="chart-tooltip__name">Regime</span><span class="chart-tooltip__value">calm</span>')
  })

  it('formats every value, and each end of a range, with format when there is one', () => {
    const format = (v) => `$${v}`
    const html = tip({ payload: [series({ name: 'Price', value: 10 }), series({ name: 'Band', value: [9, 11] })], format })
    expect(html).toContain('<span class="chart-tooltip__value">$10</span>')
    expect(html).toContain('<span class="chart-tooltip__value">$9 to $11</span>')
  })

  it('shows a range as its two ends without a format', () => {
    expect(tip({ payload: [series({ value: [0.5, 1] })] })).toContain('<span class="chart-tooltip__value">0.50 to 1.00</span>')
  })

  it('drops series with no value but keeps a zero', () => {
    const html = tip({
      payload: [series({ name: 'Gap', value: null }), series({ name: 'Missing', value: undefined }), series({ name: 'Flat', value: 0 })],
    })
    expect(html).not.toContain('Gap')
    expect(html).not.toContain('Missing')
    expect(html).toContain('<span class="chart-tooltip__name">Flat</span><span class="chart-tooltip__value">0.00</span>')
    expect(html.match(/chart-tooltip__row/g)).toHaveLength(1)
  })

  it.each([
    ['color first', { color: '#111', stroke: '#222', fill: '#333' }, '#111'],
    ['stroke without a color', { color: undefined, stroke: '#222', fill: '#333' }, '#222'],
    ['fill without a color or stroke', { color: undefined, fill: '#333' }, '#333'],
  ])('keys each row with the series %s', (_, colors, key) => {
    const html = tip({ payload: [series(colors)] })
    expect(html).toContain(`<span class="chart-tooltip__key" style="--key:${key}" aria-hidden="true"></span>`)
  })
})

describe('ChartCard', () => {
  const card = (props) =>
    renderToStaticMarkup(
      <ChartCard title="Spread" {...props}>
        <svg data-testid="plot" />
      </ChartCard>,
    )
  const table = {
    columns: [
      { key: 'date', label: 'Date' },
      { key: 'z', label: 'Z-score', numeric: true, format: (v, row) => `${v.toFixed(1)} (${row.date})` },
    ],
    rows: [
      { date: 'Jan 2', z: 1.24 },
      { date: 'Jan 3', z: -0.5 },
    ],
  }

  it('shows the title and the chart at the default height with nothing optional', () => {
    const html = card()
    const titleId = html.match(/<h3 id="([^"]+)" class="panel__title">Spread<\/h3>/)?.[1]
    expect(titleId).toBeTruthy()
    expect(html).toContain(`<section class="panel chart-card" aria-labelledby="${titleId}">`)
    expect(html).toContain('<div class="chart-card__plot" style="height:240px"><svg data-testid="plot"></svg></div>')
    expect(html).not.toContain('panel__hint')
    expect(html).not.toContain('legend')
    expect(html).not.toContain('view-switch')
    expect(html).not.toContain('<table')
  })

  it('adds the hint under the title', () => {
    expect(card({ hint: 'Daily closes' })).toContain('<p class="panel__hint">Daily closes</p>')
  })

  it('draws the plot at a custom height', () => {
    expect(card({ height: 320 })).toContain('<div class="chart-card__plot" style="height:320px">')
  })

  it('lists legend items keyed by their shape, a line by default', () => {
    const html = card({ legend: [{ label: 'A', color: '#111' }, { label: 'B', color: '#222', shape: 'area' }] })
    expect(html).toContain('<ul class="legend">')
    expect(html).toContain('<span class="legend__key legend__key--line" style="--key:#111" aria-hidden="true"></span>A</li>')
    expect(html).toContain('<span class="legend__key legend__key--area" style="--key:#222" aria-hidden="true"></span>B</li>')
  })

  it('offers a chart and table switch with a table, starting on the chart', () => {
    const html = card({ table, legend: [{ label: 'A', color: '#111' }] })
    expect(html).toContain('<div class="view-switch" role="group" aria-label="Show Spread as">')
    expect(html).toContain('<button type="button" aria-pressed="true" title="Chart">')
    expect(html).toContain('<button type="button" aria-pressed="false" title="Table">')
    expect(html).toContain('<span class="sr-only">Chart</span>')
    expect(html).toContain('<span class="sr-only">Table</span>')
    expect(html).toContain('chart-card__plot')
    expect(html).toContain('<ul class="legend">')
    expect(html).not.toContain('<table')
  })

  it('in the table view shows the data in place of the chart and legend', () => {
    initialStates.push('table')
    const html = card({ table, legend: [{ label: 'A', color: '#111' }], height: 200 })
    expect(html).toContain('<button type="button" aria-pressed="false" title="Chart">')
    expect(html).toContain('<button type="button" aria-pressed="true" title="Table">')
    expect(html).toContain('<div class="data-table-wrap" style="max-height:230px" tabindex="0" role="region" aria-label="Spread data">')
    expect(html).toContain('<caption class="sr-only">Spread data</caption>')
    expect(html).toContain('<th scope="col">Date</th><th scope="col" class="num">Z-score</th>')
    expect(html).toContain('<tr><td>Jan 2</td><td class="num">1.2 (Jan 2)</td></tr>')
    expect(html).toContain('<tr><td>Jan 3</td><td class="num">-0.5 (Jan 3)</td></tr>')
    expect(html).not.toContain('chart-card__plot')
    expect(html).not.toContain('<ul class="legend">')
  })
})
