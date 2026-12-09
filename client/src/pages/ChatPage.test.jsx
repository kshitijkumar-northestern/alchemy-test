import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ChatPage } from './ChatPage.jsx'

// Browser-only modules the composer pulls in: theme.js and the real dictation hook read
// window when they load, and useMediaQuery calls matchMedia while rendering.
vi.mock('../lib/theme.js', () => ({ useTheme: () => ({ theme: 'light' }), usePrefersReducedMotion: () => false }))
vi.mock('../hooks/useDictation.js', () => ({
  useDictation: () => ({ supported: false, listening: false, transcript: '', start: () => {}, stop: () => {} }),
}))
vi.mock('../hooks/useMediaQuery.js', () => ({ MOBILE_QUERY: '(max-width: 860px)', useMediaQuery: () => false }))

const SUGGESTIONS = [
  ['Concept', 'Explain reflexivity in plain terms'],
  ['Ticker', 'Is NVDA overvalued from a reflexivity standpoint?'],
  ['Pairs', 'How would you set up a pairs trade on SPY and IWM?'],
  ['Risk', 'What risk signals matter most in a company&#x27;s financials?'],
]

const render = (url) => renderToStaticMarkup(
  <MemoryRouter initialEntries={[url]}>
    <ChatPage />
  </MemoryRouter>,
)
const beamOn = (html) => /<div [^>]*class="composer-beam"/.exec(html)[0].includes('data-active')

// Effects don't run here, so every case shows the first render: no messages yet.
describe('ChatPage on a fresh session', () => {
  const html = render('/')

  it('shows the welcome screen, not a thread', () => {
    expect(html).toMatch(/^<div class="chat-page">/)
    expect(html).toContain('<section class="welcome" aria-labelledby="welcome-title">')
    expect(html).toContain('<h2 id="welcome-title" class="welcome__title">Markets, read through reflexivity.</h2>')
    expect(html).not.toContain('composer-dock')
    expect(html).not.toContain('Educational only. Not investment advice.')
  })

  it('offers every suggestion as an enabled button', () => {
    const buttons = html.match(/<button type="button" class="suggest"[^>]*>/g)
    expect(buttons).toHaveLength(SUGGESTIONS.length)
    buttons.forEach((b) => expect(b).not.toContain('disabled'))
    SUGGESTIONS.forEach(([label, prompt]) => {
      expect(html).toContain(`<span class="suggest__tag">${label}</span><span class="suggest__text">${prompt}</span>`)
    })
  })

  it('invites a first question with the composer beam', () => {
    expect(beamOn(html)).toBe(true)
  })

  it('has a hidden spreadsheet picker and no error or attachment yet', () => {
    expect(html).toContain('<input type="file" accept=".xlsx,.xls,.csv" hidden=""/>')
    expect(html).not.toContain('composer__file')
    expect(html).not.toContain('role="alert"')
  })

  it('hides the model menu until the model list arrives', () => {
    expect(html).not.toContain('select__trigger')
  })
})

describe('ChatPage routes', () => {
  it('drops the invite beam for a saved chat that is still loading', () => {
    const html = render('/?chat=3f2a9c')
    expect(html).toContain('class="welcome"')
    expect(beamOn(html)).toBe(false)
  })

  it('treats a ?new= session as a fresh home screen', () => {
    expect(beamOn(render(`/?new=${Date.UTC(2026, 0, 1)}`))).toBe(true)
  })
})
