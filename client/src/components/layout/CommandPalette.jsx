import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../ui/Icon.jsx'
import { apiFetch } from '../../lib/api.js'
import { runKeyHandler } from '../../lib/keys.js'

const NAV_ITEMS = [
  { id: 'nav-chat', group: 'Pages', title: 'Chat', hint: 'Ask Alchemy', to: '/' },
  { id: 'nav-pairs', group: 'Pages', title: 'Pairs trading', hint: 'Cointegration backtest', to: '/pairs' },
  { id: 'nav-fin', group: 'Pages', title: 'Financials', hint: 'Ratios and statements', to: '/financials' },
  { id: 'nav-history', group: 'Pages', title: 'History', hint: 'Past conversations', to: '/history' },
  { id: 'nav-about', group: 'Pages', title: 'About', hint: 'How Alchemy works', to: '/about' },
]
const ACTIONS = [
  { id: 'act-new', group: 'Actions', title: 'New chat', hint: 'Start a fresh conversation', action: 'new' },
]
const GROUPS = ['Pages', 'Actions', 'Conversations']

const matches = (needle, ...fields) => !needle || fields.some((f) => f?.toLowerCase().includes(needle))
// Pages carry their path; a saved chat opens by its id.
const pathFor = (item) => item.to ?? `/?chat=${item.chatId}`

export function CommandPalette({ open, ...props }) {
  return open ? <PaletteDialog {...props} /> : null
}

// Mounted fresh on every open, so query and cursor always start clean.
function PaletteDialog({ onClose, onNavigate, onNewChat }) {
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const [chats, setChats] = useState([])
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const returnFocusRef = useRef(null)

  useEffect(() => {
    returnFocusRef.current = document.activeElement
    requestAnimationFrame(() => inputRef.current?.focus())
    apiFetch('/api/history', { timeout: 10_000 })
      .then((data) => setChats(Array.isArray(data) ? data : []))
      .catch(() => {}) // pages and actions still work without past chats
    return () => returnFocusRef.current?.focus?.()
  }, [])

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const chatItems = chats
      .filter((c) => matches(needle, c.title))
      .slice(0, 8)
      .map((c) => ({
        id: `chat-${c.id}`, group: 'Conversations', title: c.title || 'Untitled',
        hint: `${c.messageCount ?? 0} messages`, chatId: c.id,
      }))
    return [
      ...NAV_ITEMS.filter((n) => matches(needle, n.title, n.hint)),
      ...ACTIONS.filter((a) => matches(needle, a.title, a.hint)),
      ...chatItems,
    ]
  }, [query, chats])

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${cursor}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  const runItem = (item) => {
    if (!item) return
    if (item.action === 'new') onNewChat()
    else onNavigate(pathFor(item))
    onClose()
  }

  const listKeys = {
    Escape: onClose,
    ArrowDown: () => setCursor((c) => Math.min(c + 1, items.length - 1)),
    ArrowUp: () => setCursor((c) => Math.max(c - 1, 0)),
    Enter: () => runItem(items[cursor]),
    Tab: () => {}, // focus stays in the search field
  }

  return createPortal(
    <div className="cmdk-overlay" onMouseDown={onClose}>
      <div
        className="cmdk"
        role="dialog"
        aria-modal="true"
        aria-label="Search pages, actions, and chats"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => runKeyHandler(e, listKeys)}
      >
        <div className="cmdk__header">
          <Icon name="search" className="cmdk__search-icon" />
          <input
            ref={inputRef}
            className="cmdk__input"
            placeholder="Search pages, actions, chats"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setCursor(0) }}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={items[cursor] ? `cmdk-${items[cursor].id}` : undefined}
            aria-autocomplete="list"
            spellCheck={false}
          />
        </div>

        <PaletteResults
          listRef={listRef}
          query={query}
          items={items}
          cursor={cursor}
          onHover={setCursor}
          onRun={runItem}
        />
      </div>
    </div>,
    document.body,
  )
}

function PaletteResults({ listRef, query, items, cursor, onHover, onRun }) {
  const groups = GROUPS
    .map((name) => ({ name, items: items.filter((it) => it.group === name) }))
    .filter((g) => g.items.length)

  return (
    <div className="cmdk__list" id="cmdk-list" role="listbox" ref={listRef} aria-label="Results">
      {items.length === 0 && <p className="cmdk__empty">No results for “{query}”.</p>}
      {groups.map((g) => (
        <div key={g.name} role="group" aria-label={g.name} className="cmdk__group">
          <div className="eyebrow cmdk__group-label" aria-hidden="true">{g.name}</div>
          {g.items.map((it) => {
            const idx = items.indexOf(it)
            const active = idx === cursor
            return (
              <div
                key={it.id}
                id={`cmdk-${it.id}`}
                role="option"
                aria-selected={active}
                data-idx={idx}
                className={`cmdk__item${active ? ' cmdk__item--active' : ''}`}
                onMouseMove={() => onHover(idx)}
                onClick={() => onRun(it)}
              >
                <span className="cmdk__item-title">{it.title}</span>
                <span className="cmdk__item-hint">{it.hint}</span>
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
