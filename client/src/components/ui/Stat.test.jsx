import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { Stat } from './Stat.jsx'

// theme.js reads window.matchMedia when it loads; Stat itself never uses the theme.
vi.mock('../../lib/theme.js', () => ({ useTheme: () => ({ theme: 'light', toggleTheme: () => {} }) }))

const render = (props) => renderToStaticMarkup(<Stat label="Return" value="+5%" {...props} />)

describe('Stat', () => {
  it('shows the label and value without a trend or note', () => {
    const html = render()
    expect(html).toContain('<dt class="stat__label">Return</dt>')
    expect(html).toContain('<dd class="stat__value">+5%</dd>')
    expect(html).not.toContain('stat__note')
    expect(html).not.toContain('<svg')
  })

  it.each([
    ['up', 'stat__value--up'],
    ['down', 'stat__value--down'],
  ])('marks a %s trend with a class and an icon, never color alone', (trend, cls) => {
    const html = render({ trend })
    expect(html).toContain(`stat__value ${cls}`)
    expect(html).toContain('<svg')
  })

  it('adds the note when there is one', () => {
    expect(render({ note: 'Jan 1 to Dec 31' })).toContain('<dd class="stat__note">Jan 1 to Dec 31</dd>')
  })
})
