import { describe, expect, it, vi } from 'vitest'
import { runKeyHandler } from './keys.js'

const press = (key) => ({ key, preventDefault: vi.fn() })

describe('runKeyHandler', () => {
  it('runs the bound handler and stops the default', () => {
    const onEnter = vi.fn()
    const e = press('Enter')
    expect(runKeyHandler(e, { Enter: onEnter })).toBe(true)
    expect(onEnter).toHaveBeenCalledOnce()
    expect(e.preventDefault).toHaveBeenCalledOnce()
  })

  it('leaves unbound keys alone', () => {
    const onEnter = vi.fn()
    const e = press('a')
    expect(runKeyHandler(e, { Enter: onEnter })).toBe(false)
    expect(onEnter).not.toHaveBeenCalled()
    expect(e.preventDefault).not.toHaveBeenCalled()
  })

  it('matches the space key by its value', () => {
    const onSpace = vi.fn()
    runKeyHandler(press(' '), { ' ': onSpace })
    expect(onSpace).toHaveBeenCalledOnce()
  })
})
