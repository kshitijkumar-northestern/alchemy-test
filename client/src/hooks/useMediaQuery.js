import { useCallback, useSyncExternalStore } from 'react'

/** Live `matchMedia` match, e.g. useMediaQuery('(max-width: 860px)'). */
export function useMediaQuery(query) {
  const subscribe = useCallback((onChange) => {
    const mql = window.matchMedia(query)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [query])
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** Matches the layout breakpoint in App.css where the sidebar becomes the bottom nav. */
export const MOBILE_QUERY = '(max-width: 860px)'
