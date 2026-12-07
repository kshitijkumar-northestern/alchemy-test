import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { CommandPalette } from './CommandPalette.jsx'
import { SiteFooter } from './SiteFooter.jsx'
import { BrandMark } from '../ui/BrandMark.jsx'
import { Icon } from '../ui/Icon.jsx'
import { ThemeToggle } from './ThemeToggle.jsx'
import { apiFetch } from '../../lib/api.js'
import { groupInOrder, recentBucket } from '../../lib/history.js'

const NAV = [
  { to: '/', label: 'Chat', end: true },
  { to: '/analytics', label: 'Analytics', also: ['/pairs', '/financials'] },
  { to: '/history', label: 'History' },
  { to: '/about', label: 'About' },
]

const PAGE_TITLES = {
  '/': 'Chat',
  '/history': 'History',
  '/analytics': 'Analytics',
  '/pairs': 'Analytics',
  '/financials': 'Analytics',
  '/about': 'About',
}

const RECENT_POLL_MS = 15_000
const RECENT_PER_GROUP = 6

// NavLink className: `base`, plus `base--active` on the item's page or one it also covers.
const navLinkClass = (base, item, pathname) => ({ isActive }) =>
  `${base}${isActive || item.also?.includes(pathname) ? ` ${base}--active` : ''}`

// The phone menu closes on Escape (focus back on its button) or a tap outside the top bar.
function useMenuDismiss(menuOpen, setMenuOpen, topbarRef, menuButtonRef) {
  useEffect(() => {
    if (!menuOpen) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
    const onPointer = (e) => {
      if (!topbarRef.current?.contains(e.target)) setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [menuOpen, setMenuOpen, topbarRef, menuButtonRef])
}

// Cmd+K (Ctrl+K elsewhere) toggles the command palette.
function usePaletteHotkey(setPaletteOpen) {
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setPaletteOpen])
}

/** Saved chats for the sidebar, grouped under Today, Yesterday, then each earlier date. */
function useRecentChats() {
  const [recent, setRecent] = useState([])

  useEffect(() => {
    const load = () =>
      apiFetch('/api/history', { timeout: 10_000 })
        .then((data) => setRecent(Array.isArray(data) ? data : []))
        .catch(() => {}) // the Recent list is optional; keep the last good copy
    load()
    const id = setInterval(load, RECENT_POLL_MS)
    return () => clearInterval(id)
  }, [])

  return useMemo(() => groupInOrder(recent, (c) => recentBucket(c.updatedAt), ['Today', 'Yesterday']), [recent])
}

export function AppShell() {
  const navigate = useNavigate()
  const location = useLocation()
  const recentGroups = useRecentChats()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const topbarRef = useRef(null)
  const menuButtonRef = useRef(null)
  useMenuDismiss(menuOpen, setMenuOpen, topbarRef, menuButtonRef)
  usePaletteHotkey(setPaletteOpen)

  const newChat = () => navigate(`/?new=${Date.now()}`)
  const activeChatId = new URLSearchParams(location.search).get('chat')

  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">Skip to content</a>

      <aside className="sidebar" aria-label="Sidebar">
        <div className="sidebar__head">
          <Link to="/" className="brand" aria-label="Alchemy home">
            <BrandMark size={20} />
            <span className="brand__name">Alchemy</span>
          </Link>
        </div>

        <button type="button" className="sidebar__new" onClick={newChat}>
          New chat
        </button>

        <nav className="sidebar__nav" aria-label="Primary">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass('nav-item', item, location.pathname)}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <RecentChats groups={recentGroups} activeChatId={activeChatId} />
      </aside>

      <div className="app-main">
        <header className="topbar" ref={topbarRef}>
          <div className="topbar__left">
            {/* Phones show the brand here instead of the page title (kept for screen readers). */}
            <Link to="/" className="topbar__brand brand" aria-label="Alchemy home">
              <BrandMark size={20} />
              <span className="brand__name">Alchemy</span>
            </Link>
            <h1 className="topbar__title">{PAGE_TITLES[location.pathname] || 'Alchemy'}</h1>
          </div>
          <div className="topbar__right">
            <button type="button" className="search-btn" onClick={() => setPaletteOpen(true)} aria-label="Search pages and chats">
              <Icon name="search" size={15} />
              <span className="search-btn__label">Search</span>
            </button>
            <ThemeToggle />
            <MenuButton buttonRef={menuButtonRef} open={menuOpen} onToggle={() => setMenuOpen((open) => !open)} />
          </div>

          <MobileMenu
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            onNewChat={newChat}
            pathname={location.pathname}
          />
        </header>

        <main id="main" className="app-content" tabIndex={-1}>
          <Outlet />
        </main>
        <SiteFooter />
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(path) => navigate(path)}
        onNewChat={newChat}
      />
    </div>
  )
}

function RecentChats({ groups, activeChatId }) {
  return (
    <section className="sidebar__recent" aria-labelledby="recent-heading">
      <h2 id="recent-heading" className="eyebrow sidebar__eyebrow">Recent</h2>
      {groups.length === 0 && <p className="sidebar__empty">Conversations you start will show up here.</p>}
      {groups.map((g) => (
        <div key={g.name} className="recent-group">
          <h3 className="recent-group__date">{g.name}</h3>
          <ul>
            {g.items.slice(0, RECENT_PER_GROUP).map((c) => (
              <li key={c.id}>
                <RecentLink chat={c} active={activeChatId === c.id} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

function RecentLink({ chat, active }) {
  return (
    <Link
      to={`/?chat=${chat.id}`}
      className={`recent-item${active ? ' recent-item--active' : ''}`}
      aria-current={active ? 'page' : undefined}
      title={chat.title}
    >
      {chat.title || 'Untitled'}
    </Link>
  )
}

function MenuButton({ buttonRef, open, onToggle }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className="icon-btn topbar__menu-btn"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls="mobile-menu"
      aria-label={open ? 'Close menu' : 'Open menu'}
    >
      <Icon name={open ? 'x' : 'menu'} size={18} />
    </button>
  )
}

// Phones: navigation drops down from the top bar, as on canvasui.dev.
function MobileMenu({ open, onClose, onNewChat, pathname }) {
  return (
    <nav id="mobile-menu" className="mobile-menu" aria-label="Primary" hidden={!open}>
      <button type="button" className="mobile-menu__link" onClick={() => { onClose(); onNewChat() }}>
        New chat
      </button>
      {NAV.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} onClick={onClose} className={navLinkClass('mobile-menu__link', item, pathname)}>
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}
