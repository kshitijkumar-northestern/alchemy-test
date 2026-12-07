import { useCallback, useEffect, useSyncExternalStore } from 'react'

// Must match the inline script in index.html, which stamps the theme before first paint.
const STORAGE_KEY = 'alchemy-theme'
const THEME_COLOR = { light: '#fcfcfe', dark: '#0c0c0e' }

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
const listeners = new Set()

const isTheme = (value) => value === 'light' || value === 'dark'
const systemTheme = () => (darkQuery.matches ? 'dark' : 'light')
const opposite = (theme) => (theme === 'dark' ? 'light' : 'dark')
// View transitions crossfade the swap where supported, unless the visitor prefers less motion.
const canCrossfade = () => Boolean(document.startViewTransition) && !reducedMotionQuery.matches

function readStored() {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return isTheme(value) ? value : null
  } catch {
    return null
  }
}

function apply(theme) {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
  listeners.forEach((fn) => fn())
}

function current() {
  const stamped = document.documentElement.dataset.theme
  return isTheme(stamped) ? stamped : readStored() ?? systemTheme()
}

// Follow the OS setting until the visitor picks a theme explicitly.
darkQuery.addEventListener('change', (e) => {
  if (!readStored()) apply(e.matches ? 'dark' : 'light')
})

function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, current)

  const toggleTheme = useCallback(() => {
    const next = opposite(current())
    try { localStorage.setItem(STORAGE_KEY, next) } catch { /* private mode: theme still applies */ }
    if (canCrossfade()) document.startViewTransition(() => apply(next))
    else apply(next)
  }, [])

  return { theme, toggleTheme }
}

const isThemeKey = (e) => e.key === 'd' || e.key === 'D'
const isPlainPress = (e) => !(e.metaKey || e.ctrlKey || e.altKey || e.repeat)

function isEditable(target) {
  return target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
}

/** "D" toggles the theme anywhere outside a text field, as on canvasui.dev. */
export function useThemeHotkey(toggleTheme) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (isThemeKey(e) && isPlainPress(e) && !isEditable(e.target)) toggleTheme()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleTheme])
}

export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (fn) => {
      reducedMotionQuery.addEventListener('change', fn)
      return () => reducedMotionQuery.removeEventListener('change', fn)
    },
    () => reducedMotionQuery.matches,
  )
}
