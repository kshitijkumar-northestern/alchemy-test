import { ThinkingOrb } from 'thinking-orbs'
import { Icon } from './Icon.jsx'
import { useTheme } from '../../lib/theme.js'

export function StatGrid({ children }) {
  return <dl className="stat-grid">{children}</dl>
}

/** trend: 'up' | 'down' colors the value and adds a direction icon (never color alone). */
export function Stat({ label, value, trend, note }) {
  return (
    <div className="stat">
      <dt className="stat__label">{label}</dt>
      <dd className={`stat__value${trend ? ` stat__value--${trend}` : ''}`}>
        {trend && <Icon name={trend === 'up' ? 'trendUp' : 'trendDown'} size={16} />}
        {value}
      </dd>
      {note && <dd className="stat__note">{note}</dd>}
    </div>
  )
}

const STATUS_ICON = { good: 'check', bad: 'x', warn: 'alert', na: 'minus' }

export function StatusLabel({ status = 'na', children }) {
  return (
    <span className={`status status--${status}`}>
      <Icon name={STATUS_ICON[status]} size={13} strokeWidth={2.25} />
      {children}
    </span>
  )
}

/** Small orb for in-button progress. The primary button inverts the page theme, so the orb does too. */
export function ButtonOrb({ state = 'working' }) {
  const { theme } = useTheme()
  return <ThinkingOrb state={state} size={20} theme={theme === 'dark' ? 'light' : 'dark'} aria-hidden="true" />
}
