import { Icon } from '../ui/Icon.jsx'
import { useTheme, useThemeHotkey } from '../../lib/theme.js'

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme()
  useThemeHotkey(toggleTheme)
  const isDark = theme === 'dark'

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={`${isDark ? 'Light' : 'Dark'} theme`}
    >
      <Icon name="sun" size={17} className="theme-toggle__icon theme-toggle__icon--sun" />
      <Icon name="moon" size={17} className="theme-toggle__icon theme-toggle__icon--moon" />
    </button>
  )
}
