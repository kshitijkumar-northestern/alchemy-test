import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { StatementTable } from './StatementTable.jsx'

const PERIODS = ['2025-09-27', '2024-09-28']

// Statement rows as the backend reports them: {Item, <period>: value, ...}.
const lineItems = (n) => Array.from({ length: n }, (_, i) => ({ Item: `Line ${i + 1}`, [PERIODS[0]]: i, [PERIODS[1]]: i * 2 }))

const render = (rows, title = 'Income statement') => renderToStaticMarkup(<StatementTable title={title} rows={rows} />)

const bodyRows = (html) => [...html.matchAll(/<tr><th scope="row">(.*?)<\/th>(.*?)<\/tr>/g)]
  .map(([, item, cells]) => [item, ...[...cells.matchAll(/<td class="num">(.*?)<\/td>/g)].map((c) => c[1])])

describe('StatementTable', () => {
  it.each([
    ['missing', undefined],
    ['empty', []],
  ])('renders nothing when the statement is %s', (_, rows) => {
    expect(render(rows)).toBe('')
  })

  it('labels the panel and its scrollable region with the title', () => {
    const html = render(lineItems(2), 'Balance sheet')
    expect(html).toContain('<section class="panel statement" aria-label="Balance sheet">')
    expect(html).toContain('<h4 class="panel__title">Balance sheet</h4>')
    expect(html).toContain('role="region" aria-label="Balance sheet table"')
  })

  it('counts line items and periods, with one header per period after Item', () => {
    const html = render(lineItems(3))
    expect(html).toContain('<span class="panel__meta">3 line items · 2 periods</span>')
    expect(html).toContain(
      '<tr><th scope="col">Item</th><th scope="col" class="num">2025-09-27</th><th scope="col" class="num">2024-09-28</th></tr>',
    )
  })

  it('formats numbers with separators, passes text through, and dashes missing cells', () => {
    const rows = [
      { Item: 'Total Revenue', [PERIODS[0]]: 391035000000, [PERIODS[1]]: -1234.5 },
      { Item: 'Tax Rate', [PERIODS[0]]: 'N/A', [PERIODS[1]]: null },
      // Periods come from the first row; a later row missing one shows a dash.
      { Item: 'Other', [PERIODS[0]]: 0 },
    ]
    expect(bodyRows(render(rows))).toEqual([
      ['Total Revenue', '391,035,000,000', '-1,234.5'],
      ['Tax Rate', 'N/A', '–'],
      ['Other', '0', '–'],
    ])
  })

  it('shows every row and no toggle at the preview limit of eight', () => {
    const html = render(lineItems(8))
    expect(bodyRows(html)).toHaveLength(8)
    expect(html).not.toContain('<button')
  })

  it('collapses a longer statement to the first eight rows behind a toggle', () => {
    const html = render(lineItems(11))
    const items = bodyRows(html).map(([item]) => item)
    expect(items).toEqual(['Line 1', 'Line 2', 'Line 3', 'Line 4', 'Line 5', 'Line 6', 'Line 7', 'Line 8'])
    expect(html).toContain('11 line items · 2 periods')
    expect(html).toContain(
      '<button class="link-btn statement__toggle" type="button" aria-expanded="false">Show all 11 rows</button>',
    )
  })
})
