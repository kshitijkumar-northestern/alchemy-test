// Grouping and timestamps for saved chats: the History page and the sidebar's Recent list.

const DAY_MS = 24 * 3600 * 1000

/** Whole days from `iso` back to the start of today: 0 for today (or later), 1 for yesterday. NaN if unparseable. */
export function daysAgo(iso, now = new Date()) {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.max(0, Math.ceil((startOfToday - new Date(iso).getTime()) / DAY_MS))
}

const HISTORY_BUCKETS = [['Today', 0], ['Yesterday', 1], ['Previous 7 days', 7], ['Previous 30 days', 30]]
export const HISTORY_BUCKET_ORDER = [...HISTORY_BUCKETS.map(([name]) => name), 'Older']

/** The History page section for a chat last updated at `iso`. */
export function historyBucket(iso, now = new Date()) {
  const days = daysAgo(iso, now)
  return HISTORY_BUCKETS.find(([, maxDays]) => days <= maxDays)?.[0] ?? 'Older'
}

/** The sidebar heading for a chat: Today, Yesterday, or its date. */
export function recentBucket(iso, now = new Date()) {
  if (!iso) return 'Older'
  const days = daysAgo(iso, now)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** "Just now", "5m ago", "3h ago", "2d ago", then the date. */
export function relativeTime(iso, now = Date.now()) {
  if (!iso) return ''
  const d = new Date(iso)
  const diffMin = Math.floor((now - d) / 60000)
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 7) return `${diffDay}d ago`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/**
 * Items grouped by `bucketOf`, as [{name, items}] without empty groups. Names in `leading`
 * come first in that order; any others follow in the order they first appear.
 */
export function groupInOrder(items, bucketOf, leading = []) {
  const groups = new Map(leading.map((name) => [name, []]))
  for (const item of items) {
    const name = bucketOf(item)
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(item)
  }
  return [...groups].filter(([, list]) => list.length).map(([name, list]) => ({ name, items: list }))
}
