import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ErrorToast } from '../components/ui/ErrorToast.jsx'
import { Icon } from '../components/ui/Icon.jsx'
import { apiFetch, errorMessage } from '../lib/api.js'
import { HISTORY_BUCKET_ORDER, groupInOrder, historyBucket, relativeTime } from '../lib/history.js'

export function HistoryPage() {
  const navigate = useNavigate()
  const [chats, setChats] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    let cancelled = false
    apiFetch('/api/history')
      .then((data) => { if (!cancelled) setChats(Array.isArray(data) ? data : []) })
      .catch((err) => { if (!cancelled) setError(`Couldn’t load your conversations. ${errorMessage(err)}`) })
      .finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
  }, [])

  const handleDelete = async (chatId) => {
    try {
      await apiFetch(`/api/history/${chatId}`, { method: 'DELETE' })
      setChats((prev) => prev.filter((c) => c.id !== chatId))
    } catch (err) {
      setError(`Couldn’t delete that conversation. ${errorMessage(err)}`)
    }
  }

  const filtered = useMemo(
    () => chats.filter((c) => (c.title || '').toLowerCase().includes(search.trim().toLowerCase())),
    [chats, search],
  )

  const grouped = useMemo(
    () => groupInOrder(filtered, (c) => historyBucket(c.updatedAt), HISTORY_BUCKET_ORDER),
    [filtered],
  )

  return (
    <div className="page page--narrow">
      <header className="page__head page__head--row">
        <div>
          <h2 className="page__title">Conversations</h2>
          <p className="page__lede">Pick up where you left off.</p>
        </div>
        <button type="button" className="btn btn--secondary" onClick={() => navigate(`/?new=${Date.now()}`)}>
          <Icon name="plus" size={15} /> New chat
        </button>
      </header>

      <div className="search-field">
        <Icon name="search" size={15} className="search-field__icon" />
        <label htmlFor="history-search" className="sr-only">Search conversations</label>
        <input
          id="history-search"
          type="search"
          className="input search-field__input"
          placeholder="Search conversations"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <ErrorToast message={error} onClose={() => setError(null)} />

      {isLoading && (
        <ul className="history-list" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => <li key={i} className="skeleton skeleton--row" />)}
        </ul>
      )}

      {!isLoading && filtered.length === 0 && (
        <EmptyHistory
          search={chats.length > 0 ? search : null}
          onStart={() => navigate('/')}
          onClearSearch={() => setSearch('')}
        />
      )}

      {!isLoading && grouped.map((group) => (
        <HistoryGroup key={group.name} name={group.name} chats={group.items} onDelete={handleDelete} />
      ))}
    </div>
  )
}

// `search` is the unmatched query, or null when there are no chats at all.
function EmptyHistory({ search, onStart, onClearSearch }) {
  return (
    <div className="empty-state">
      {search === null ? (
        <>
          <p className="empty-state__title">No conversations yet</p>
          <p className="empty-state__text">Chats are saved here automatically once Alchemy replies.</p>
          <button type="button" className="btn btn--primary" onClick={onStart}>Start a chat</button>
        </>
      ) : (
        <>
          <p className="empty-state__title">No matches for “{search}”</p>
          <button type="button" className="btn btn--secondary" onClick={onClearSearch}>Clear search</button>
        </>
      )}
    </div>
  )
}

function HistoryGroup({ name, chats, onDelete }) {
  return (
    <section className="history-group" aria-label={name}>
      <h3 className="eyebrow">
        {name} <span className="history-group__count">{chats.length}</span>
      </h3>
      <ul className="history-list">
        {chats.map((chat) => <HistoryItem key={chat.id} chat={chat} onDelete={onDelete} />)}
      </ul>
    </section>
  )
}

function HistoryItem({ chat, onDelete }) {
  const title = chat.title || 'Untitled'
  return (
    <li className="history-item">
      <Link to={`/?chat=${chat.id}`} className="history-item__link">
        <span className="history-item__title">{title}</span>
        <span className="history-item__meta">{chat.messageCount} messages · {relativeTime(chat.updatedAt)}</span>
      </Link>
      <button
        type="button"
        className="icon-btn history-item__delete"
        onClick={() => onDelete(chat.id)}
        aria-label={`Delete “${title}”`}
        title="Delete"
      >
        <Icon name="trash" size={15} />
      </button>
    </li>
  )
}
