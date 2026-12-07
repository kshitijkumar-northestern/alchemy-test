import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BrandMark } from '../components/ui/BrandMark.jsx'
import { ChatHistory } from '../components/chat/ChatHistory.jsx'
import { ChatInput } from '../components/chat/ChatInput.jsx'
import { ErrorToast } from '../components/ui/ErrorToast.jsx'
import { Icon } from '../components/ui/Icon.jsx'
import { apiFetch, errorMessage, postJson } from '../lib/api.js'
import {
  GREETING_REPLY, assistantMessage, chatTitle, errorCard, isGreeting, ragRequest, userMessage, withoutErrors,
} from '../lib/chat.js'
import { useAttachment } from '../hooks/useAttachment.js'
import { useModelChoice } from '../hooks/useModelChoice.js'

const SUGGESTIONS = [
  { tag: 'Concept', prompt: 'Explain reflexivity in plain terms' },
  { tag: 'Ticker', prompt: 'Is NVDA overvalued from a reflexivity standpoint?' },
  { tag: 'Pairs', prompt: 'How would you set up a pairs trade on SPY and IWM?' },
  { tag: 'Risk', prompt: "What risk signals matter most in a company's financials?" },
]

// Gemini may retry for up to a minute and the local fallback can take another minute or two.
const RAG_TIMEOUT_MS = 180_000

function saveChat(id, msgs) {
  const saved = withoutErrors(msgs)
  if (!id || saved.length < 2) return
  // Best effort: a failed save shouldn't interrupt the conversation.
  postJson('/api/history', { id, title: chatTitle(saved), messages: saved }).catch(() => {})
}

// Loads the saved chat named in the URL once per session. A fresh session instead drops
// its ?new= marker, which the URL doesn't need.
function useOpenSavedChat(chatId, setMessages, setError) {
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    if (searchParams.get('new')) {
      setSearchParams({}, { replace: true })
      return undefined
    }
    if (!chatId) return undefined
    let cancelled = false
    apiFetch(`/api/history/${chatId}`)
      .then((data) => { if (!cancelled && data?.messages) setMessages(data.messages) })
      .catch((err) => {
        if (cancelled) return
        setError(err.status === 404 ? 'That conversation no longer exists.' : errorMessage(err))
      })
    return () => { cancelled = true }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}

// Each conversation is its own session: opening a saved chat (?chat=) or starting
// a new one (?new=) remounts with fresh state. Chats save after every reply.
export function ChatPage() {
  const [searchParams] = useSearchParams()
  const sessionKey = searchParams.get('chat') || searchParams.get('new') || 'fresh'
  return <ChatSession key={sessionKey} />
}

function ChatSession() {
  const [searchParams] = useSearchParams()
  const [messages, setMessages] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(null)
  const [chatId, setChatId] = useState(() => searchParams.get('chat'))
  const {
    inputRef, file: attachedFile, context: fileContext, isUploading, onInputChange, contextFor, pick, clearFile, remove,
  } = useAttachment(setError)
  const { models, model, setModel } = useModelChoice()
  useOpenSavedChat(chatId, setMessages, setError)

  const hasStartedChat = messages.length > 0

  // A new chat gets its id with the first message; a saved chat keeps its own.
  const ensureChatId = () => {
    if (chatId) return chatId
    const id = crypto.randomUUID()
    setChatId(id)
    return id
  }

  /** Ask the backend to answer the last user message in `thread`. */
  const requestReply = async (thread, id, context) => {
    setIsLoading(true)
    try {
      const data = await postJson('/api/rag', ragRequest(thread, { context, model }), { timeout: RAG_TIMEOUT_MS })
      const updated = [...thread, assistantMessage(data)]
      setMessages(updated)
      saveChat(id, updated)
      clearFile()
    } catch (err) {
      setMessages([...thread, errorCard(err)])
    } finally {
      setIsLoading(false)
    }
  }

  const handleSend = (text, file) => {
    setError(null)
    const context = contextFor(file)
    const id = ensureChatId()
    const userTurn = userMessage(text, file, attachedFile?.filename)

    if (!hasStartedChat && isGreeting(text)) {
      const greeted = [userTurn, { role: 'assistant', content: GREETING_REPLY }]
      setMessages(greeted)
      saveChat(id, greeted)
      return
    }

    const thread = [...messages, userTurn]
    setMessages(thread)
    requestReply(thread, id, context)
  }

  /** Drop the trailing error card and ask again for the same question. */
  const retryLast = () => {
    const thread = messages.slice(0, -1)
    if (thread[thread.length - 1]?.role !== 'user') return
    setMessages(thread)
    requestReply(thread, chatId, fileContext)
  }

  const composer = (
    <ChatInput
      onSend={handleSend}
      disabled={isLoading || isUploading}
      // Home screen only; a saved chat that's still loading isn't home.
      beam={!hasStartedChat && !chatId}
      attachedFile={attachedFile}
      onRemoveFile={remove}
      onAttachClick={pick}
      models={models}
      model={model}
      onModelChange={setModel}
      onVoiceError={setError}
    />
  )

  return (
    <div className={`chat-page${hasStartedChat ? ' chat-page--thread' : ''}`}>
      <ErrorToast message={error} onClose={() => setError(null)} />

      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={onInputChange}
        hidden
      />

      {hasStartedChat ? (
        <>
          <ChatHistory messages={messages} isLoading={isLoading} onRetry={retryLast} />
          <div className="composer-dock">
            {composer}
            <p className="fine-print">Educational only. Not investment advice.</p>
          </div>
        </>
      ) : (
        <WelcomeScreen composer={composer} onSuggest={handleSend} disabled={isLoading} />
      )}
    </div>
  )
}

function WelcomeScreen({ composer, onSuggest, disabled }) {
  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <BrandMark size={34} className="welcome__mark" />
      <h2 id="welcome-title" className="welcome__title">Markets, read through reflexivity.</h2>
      <p className="welcome__lede">
        Ask about George Soros&apos;s ideas, or point Alchemy at a ticker. Every answer shows
        the sources it drew on and the tools it ran.
      </p>

      {composer}

      <div className="welcome__suggest">
        <h3 className="eyebrow">Try asking</h3>
        <ul className="suggest-list">
          {SUGGESTIONS.map((s) => (
            <li key={s.prompt}>
              <button type="button" className="suggest" onClick={() => onSuggest(s.prompt)} disabled={disabled}>
                <span className="suggest__tag">{s.tag}</span>
                <span className="suggest__text">{s.prompt}</span>
                <Icon name="arrowRight" size={15} className="suggest__arrow" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
