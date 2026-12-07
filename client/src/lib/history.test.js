import { describe, expect, it } from 'vitest'
import { HISTORY_BUCKET_ORDER, daysAgo, groupInOrder, historyBucket, recentBucket, relativeTime } from './history.js'

// Local time (America/Los_Angeles, pinned in vitest.config.js): mid-afternoon on Fri 23 Oct 2026.
const NOW = new Date(2026, 9, 23, 15, 30)
const at = (day, hour = 12, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString()

describe('daysAgo', () => {
  it.each([
    [at(23, 0, 0), 0],
    [at(23, 23, 59), 0],
    [at(24), 0], // later than now still counts as today
    [at(22, 23, 59), 1],
    [at(22, 0, 0), 1],
    [at(21, 23, 59), 2],
    [at(16, 0, 0), 7],
    [at(15, 23, 59), 8],
  ])('%s is %i days back', (iso, days) => {
    expect(daysAgo(iso, NOW)).toBe(days)
  })

  it('is NaN for an unparseable timestamp', () => {
    expect(daysAgo('not a date', NOW)).toBeNaN()
  })
})

describe('historyBucket', () => {
  it.each([
    [at(23, 0, 0), 'Today'],
    [at(22, 0, 0), 'Yesterday'],
    [at(21, 23, 59), 'Previous 7 days'],
    [at(16, 0, 0), 'Previous 7 days'],
    [at(15, 23, 59), 'Previous 30 days'],
    [new Date(2026, 8, 23).toISOString(), 'Previous 30 days'],
    [new Date(2026, 8, 22, 23, 59).toISOString(), 'Older'],
  ])('puts %s under %s', (iso, bucket) => {
    expect(historyBucket(iso, NOW)).toBe(bucket)
  })

  it.each([null, undefined, '', 'not a date'])('puts %s under Older', (iso) => {
    expect(historyBucket(iso, NOW)).toBe('Older')
  })

  it('names every bucket it returns in HISTORY_BUCKET_ORDER', () => {
    expect(HISTORY_BUCKET_ORDER).toEqual(['Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days', 'Older'])
  })
})

describe('recentBucket', () => {
  it('says Today and Yesterday, then the date', () => {
    expect(recentBucket(at(23, 9), NOW)).toBe('Today')
    expect(recentBucket(at(22, 9), NOW)).toBe('Yesterday')
    expect(recentBucket(at(21, 9), NOW)).toBe('Oct 21, 2026')
  })

  it('puts a chat without a timestamp under Older', () => {
    expect(recentBucket(undefined, NOW)).toBe('Older')
  })
})

describe('relativeTime', () => {
  const ago = (ms) => new Date(NOW.getTime() - ms).toISOString()
  const MIN = 60_000

  it.each([
    [ago(30_000), 'Just now'],
    [ago(MIN), '1m ago'],
    [ago(59 * MIN), '59m ago'],
    [ago(60 * MIN), '1h ago'],
    [ago(23 * 60 * MIN), '23h ago'],
    [ago(24 * 60 * MIN), '1d ago'],
    [ago(6 * 24 * 60 * MIN), '6d ago'],
    [ago(7 * 24 * 60 * MIN), 'Oct 16'],
  ])('shows %s as %s', (iso, text) => {
    expect(relativeTime(iso, NOW.getTime())).toBe(text)
  })

  it('is empty without a timestamp', () => {
    expect(relativeTime(null, NOW.getTime())).toBe('')
  })
})

describe('groupInOrder', () => {
  const byFirstLetter = (word) => word[0]

  it('drops empty groups and keeps leading names first', () => {
    expect(groupInOrder(['bee', 'ant', 'bat', 'cat'], byFirstLetter, ['c', 'x', 'b'])).toEqual([
      { name: 'c', items: ['cat'] },
      { name: 'b', items: ['bee', 'bat'] },
      { name: 'a', items: ['ant'] },
    ])
  })

  it('orders unlisted groups by first appearance', () => {
    expect(groupInOrder(['bee', 'ant', 'bat'], byFirstLetter).map((g) => g.name)).toEqual(['b', 'a'])
  })

  it('returns nothing for no items', () => {
    expect(groupInOrder([], byFirstLetter, ['a'])).toEqual([])
  })
})
