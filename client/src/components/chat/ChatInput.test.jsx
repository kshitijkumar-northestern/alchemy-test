import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatInput } from './ChatInput.jsx'

// Browser-only dependencies, driven per test through these objects.
const dictation = vi.hoisted(() => ({}))
const media = vi.hoisted(() => ({}))

// theme.js reads window.matchMedia when it loads.
vi.mock('../../lib/theme.js', () => ({ useTheme: () => ({ theme: 'light' }), usePrefersReducedMotion: () => false }))
// The real hook reads window.SpeechRecognition when it loads.
vi.mock('../../hooks/useDictation.js', () => ({
  useDictation: () => ({ ...dictation, start: () => {}, stop: () => {} }),
}))
vi.mock('../../hooks/useMediaQuery.js', () => ({ MOBILE_QUERY: '(max-width: 860px)', useMediaQuery: () => media.mobile }))
// The real screen portals into document.body, which the server renderer can't do.
vi.mock('./VoiceScreen.jsx', async () => {
  const { createElement } = await import('react')
  return { VoiceScreen: ({ transcript }) => createElement('div', { className: 'voice-screen-stub' }, transcript) }
})

const FILE = { filename: 'prices.csv', rows: 12, columns: 3 }
const MODELS = [
  { id: 'flash', label: 'Gemini 2.5 Flash' },
  { id: 'pro', label: 'Gemini 2.5 Pro' },
]

const render = (props) => renderToStaticMarkup(<ChatInput onSend={() => {}} {...props} />)
// The opening tag of the first element with this exact class attribute.
const tag = (html, className) => html.match(new RegExp(`<[a-z]+ [^>]*class="${className}"[^>]*>`))?.[0]
const isDisabled = (html, className) => / disabled=""/.test(tag(html, className))
const textarea = (html) => html.match(/<textarea [^>]*>([^<]*)<\/textarea>/)

beforeEach(() => {
  Object.assign(dictation, { supported: false, listening: false, transcript: '' })
  media.mobile = false
})

describe('ChatInput with an empty draft', () => {
  it('labels the textarea and shows the default prompt', () => {
    const html = render()
    const id = html.match(/<label for="([^"]+)" class="sr-only">Message Alchemy<\/label>/)?.[1]
    expect(id).toBeTruthy()
    const [open, value] = textarea(html)
    expect(open).toContain(`id="${id}"`)
    expect(open).toContain('placeholder="Ask about reflexivity, a ticker, or a pairs trade"')
    expect(open).not.toMatch(/readonly/i)
    expect(value).toBe('')
    expect(tag(html, 'composer')).toBe('<form class="composer">')
  })

  it('cannot send with nothing typed or attached, but can still attach', () => {
    const html = render()
    expect(isDisabled(html, 'send-btn')).toBe(true)
    expect(isDisabled(html, 'ghost-btn composer__attach')).toBe(false)
    expect(html).not.toContain('composer__file')
  })

  it('hides the mic when the browser has no speech recognition', () => {
    expect(render()).not.toContain('composer__mic')
  })
})

describe('ChatInput with an attached file', () => {
  it('shows the file chip and an upload-specific prompt', () => {
    const html = render({ attachedFile: FILE })
    expect(html).toContain('<span class="composer__file-name">prices.csv</span>')
    expect(html).toContain('<span class="composer__file-meta">12 rows · 3 cols</span>')
    expect(html).toContain('aria-label="Remove prices.csv"')
    expect(textarea(html)[0]).toContain('placeholder="Ask about your uploaded file"')
  })

  it('can send the file without any text', () => {
    expect(isDisabled(render({ attachedFile: FILE }), 'send-btn')).toBe(false)
  })

  it('locks sending and attaching while disabled', () => {
    const html = render({ attachedFile: FILE, disabled: true })
    expect(isDisabled(html, 'send-btn')).toBe(true)
    expect(isDisabled(html, 'ghost-btn composer__attach')).toBe(true)
  })
})

describe('ChatInput model picker', () => {
  it.each([
    ['no list', undefined],
    ['a single model', MODELS.slice(0, 1)],
  ])('stays hidden with %s', (_, models) => {
    expect(render({ models, model: 'flash' })).not.toContain('select__trigger')
  })

  it('shows the short name of the chosen model and the full name to screen readers', () => {
    const html = render({ models: MODELS, model: 'pro' })
    const trigger = tag(html, 'select__trigger')
    expect(trigger).toContain('aria-label="Model: Gemini 2.5 Pro"')
    expect(trigger).not.toContain('disabled')
    expect(html).toMatch(/class="select__trigger"[^>]*><span>2\.5 Pro<\/span>/)
  })

  it('locks while the composer is disabled', () => {
    expect(isDisabled(render({ models: MODELS, model: 'pro', disabled: true }), 'select__trigger')).toBe(true)
  })
})

describe('ChatInput voice input', () => {
  beforeEach(() => { dictation.supported = true })

  it('offers to start dictation when idle', () => {
    const mic = tag(render(), 'icon-btn composer__mic')
    expect(mic).toContain('aria-pressed="false"')
    expect(mic).toContain('aria-label="Start voice input"')
    expect(mic).toContain('title="Voice input"')
    expect(mic).not.toContain('disabled')
  })

  it('disables the mic with the rest of the composer', () => {
    expect(isDisabled(render({ disabled: true }), 'icon-btn composer__mic')).toBe(true)
  })

  it('shows the live transcript read-only while listening on desktop', () => {
    Object.assign(dictation, { listening: true, transcript: 'is NVDA overvalued' })
    const html = render({ attachedFile: FILE })
    const [open, value] = textarea(html)
    expect(open).toContain('placeholder="Listening…"')
    expect(open).toMatch(/ readonly=""/i)
    expect(value).toBe('is NVDA overvalued')
    expect(tag(html, 'composer composer--listening')).toBeTruthy()

    const mic = tag(html, 'icon-btn composer__mic composer__mic--on')
    expect(mic).toContain('aria-pressed="true"')
    expect(mic).toContain('aria-label="Stop voice input"')

    // Nothing sends or attaches mid-dictation, even with a file ready.
    expect(isDisabled(html, 'send-btn')).toBe(true)
    expect(isDisabled(html, 'ghost-btn composer__attach')).toBe(true)

    // Desktop glows the composer instead of opening the full-screen view.
    expect(tag(html, 'composer-voice')).toContain('data-active')
    expect(html).not.toContain('voice-screen-stub')
  })

  it('dictates in the full-screen view on phones', () => {
    Object.assign(dictation, { listening: true, transcript: 'hedge SPY with IWM' })
    media.mobile = true
    const html = render()
    expect(html).toContain('<div class="voice-screen-stub">hedge SPY with IWM</div>')
    expect(tag(html, 'composer-voice')).not.toContain('data-active')
  })

  it('keeps the full-screen view closed on phones until dictation starts', () => {
    media.mobile = true
    expect(render()).not.toContain('voice-screen-stub')
  })
})

describe('ChatInput invite beam', () => {
  const beamOn = (html) => tag(html, 'composer-beam').includes('data-active')

  it('runs on an empty home composer', () => {
    expect(beamOn(render({ beam: true }))).toBe(true)
  })

  it('stays off when not requested', () => {
    expect(beamOn(render())).toBe(false)
  })

  it('steps aside once a file makes a draft', () => {
    expect(beamOn(render({ beam: true, attachedFile: FILE }))).toBe(false)
  })

  it('steps aside for the voice glow while listening', () => {
    Object.assign(dictation, { supported: true, listening: true })
    expect(beamOn(render({ beam: true }))).toBe(false)
  })
})
