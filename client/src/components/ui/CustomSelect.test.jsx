import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CustomSelect } from './CustomSelect.jsx'

// Static rendering can't click, so a test that needs the menu open queues the initial state
// CustomSelect should start from, in hook order: open, cursor, anchor. Every other render keeps
// the component's own. The menu goes through a portal, which the server renderer doesn't
// support, so it renders in place instead.
const initialStates = vi.hoisted(() => [])
vi.mock('react', async (importOriginal) => {
  const React = await importOriginal()
  return { ...React, useState: (init) => React.useState(initialStates.length ? initialStates.shift() : init) }
})
vi.mock('react-dom', async (importOriginal) => ({ ...(await importOriginal()), createPortal: (node) => node }))

afterEach(() => {
  initialStates.length = 0
  vi.unstubAllGlobals()
})

const options = [
  { value: 'fast', label: 'Fast model', short: 'Fast' },
  { value: 'deep', label: 'Deep reasoning' },
  { value: 'max', label: 'Max' },
]
const render = (props) =>
  renderToStaticMarkup(<CustomSelect options={options} value="deep" onChange={() => {}} label="Model" {...props} />)
const triggerOf = (html) => html.match(/<button[^>]*>/)[0]

describe('CustomSelect', () => {
  describe('closed', () => {
    it('shows the selected option on a collapsed trigger with no menu', () => {
      const html = render()
      expect(html).toMatch(/^<div class="select">/)
      expect(html).toContain('<span>Deep reasoning</span>')
      expect(html).toContain('select__chevron')
      expect(html).not.toContain('role="listbox"')
      const trigger = triggerOf(html)
      expect(trigger).toContain('aria-haspopup="listbox"')
      expect(trigger).toContain('aria-expanded="false"')
      expect(trigger).not.toContain('aria-activedescendant')
      expect(trigger).not.toContain('disabled')
    })

    it('shows the short label on the trigger but names the full one to screen readers', () => {
      const html = render({ value: 'fast' })
      expect(html).toContain('<span>Fast</span>')
      expect(triggerOf(html)).toContain('aria-label="Model: Fast model"')
    })

    it('names the trigger and titles it with the label', () => {
      const trigger = triggerOf(render())
      expect(trigger).toContain('aria-label="Model: Deep reasoning"')
      expect(trigger).toContain('title="Model"')
    })

    it('leaves the trigger unnamed and untitled without a label', () => {
      const trigger = triggerOf(render({ label: undefined }))
      expect(trigger).not.toContain('aria-label')
      expect(trigger).not.toContain('title=')
    })

    it('falls back to the first option when the value matches none', () => {
      expect(render({ value: 'gone' })).toContain('<span>Fast</span>')
    })

    it('shows an empty trigger with no options', () => {
      const html = render({ options: [], value: undefined })
      expect(html).toContain('<span></span>')
      expect(triggerOf(html)).toContain('aria-label="Model: "')
    })

    it('disables the trigger', () => {
      expect(triggerOf(render({ disabled: true }))).toContain('disabled=""')
    })

    it('points the trigger at the listbox id it will open', () => {
      expect(triggerOf(render())).toMatch(/aria-controls="[^"]+"/)
    })

    it('renders the same closed trigger whatever the placement', () => {
      expect(render({ placement: 'bottom' })).toBe(render())
    })
  })

  describe('open', () => {
    const anchor = { top: 700, bottom: 730, right: 900 }
    const renderOpen = (props, cursor = 1) => {
      vi.stubGlobal('window', { innerWidth: 1000, innerHeight: 800 })
      vi.stubGlobal('document', { body: {} })
      initialStates.push(true, cursor, anchor)
      return render(props)
    }

    it('expands the trigger and lists every option with the full label', () => {
      const html = renderOpen()
      expect(html).toMatch(/^<div class="select select--open">/)
      const listId = triggerOf(html).match(/aria-controls="([^"]+)"/)[1]
      expect(triggerOf(html)).toContain('aria-expanded="true"')
      expect(triggerOf(html)).toContain(`aria-activedescendant="${listId}-1"`)
      expect(html).toContain(`<ul class="select__menu" id="${listId}" role="listbox" aria-label="Model"`)
      expect(html.match(/role="option"/g)).toHaveLength(3)
      expect(html).toContain(`<li id="${listId}-0" role="option" aria-selected="false" class="select__option"><span>Fast model</span></li>`)
      expect(html).toContain('<span>Max</span>')
    })

    it('marks the selected option with a check and the cursor option as active', () => {
      const html = renderOpen({}, 2)
      const listId = triggerOf(html).match(/aria-controls="([^"]+)"/)[1]
      expect(html).toMatch(new RegExp(`<li id="${listId}-1" role="option" aria-selected="true" class="select__option"><span>Deep reasoning</span><svg`))
      expect(html).toContain(`<li id="${listId}-2" role="option" aria-selected="false" class="select__option select__option--active"><span>Max</span></li>`)
      expect(html.match(/<svg/g)).toHaveLength(2) // the chevron and the one check
    })

    it('opens above the trigger by default', () => {
      // 800 - 700 + 6px gap from the bottom; 1000 - 900 from the right
      expect(renderOpen()).toContain('style="right:100px;bottom:106px"')
    })

    it('opens below the trigger with any other placement', () => {
      // 730 + 6px gap from the top
      expect(renderOpen({ placement: 'bottom' })).toContain('style="right:100px;top:736px"')
    })

    it('keeps the menu closed until the trigger has been measured', () => {
      initialStates.push(true, 0, null)
      const html = render()
      expect(triggerOf(html)).toContain('aria-expanded="true"')
      expect(html).not.toContain('role="listbox"')
    })
  })
})
