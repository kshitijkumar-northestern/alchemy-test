import { useEffect, useRef, useState } from 'react'
import { ThinkingOrb } from 'thinking-orbs'
import { ChatMessage } from './ChatMessage.jsx'

function Thinking() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [])

  return (
    <article className="msg msg--assistant msg--thinking" aria-label="Alchemy is thinking">
      <div className="thinking">
        {/* theme="auto" follows <html data-theme>: dark ink on light, light ink on dark.
            Reduced-motion users get a still frame (handled by thinking-orbs). */}
        <ThinkingOrb state="composing" size={32} aria-hidden="true" className="thinking__orb" />
        <div className="thinking__text">
          <span className="msg__author">Alchemy</span>
          <span className="thinking__label">
            Thinking
            <span className="thinking__time">{seconds}s</span>
          </span>
        </div>
      </div>
    </article>
  )
}

export function ChatHistory({ messages, isLoading, onRetry }) {
  const endRef = useRef(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [messages.length, isLoading])

  return (
    <div className="thread" role="log" aria-live="polite" aria-busy={isLoading}>
      {messages.map((msg, idx) => {
        // Only the latest error offers a retry, and not while a request is already running.
        const canRetry = msg.isError && idx === messages.length - 1 && !isLoading
        return <ChatMessage key={idx} message={msg} onRetry={canRetry ? onRetry : undefined} />
      })}
      {isLoading && <Thinking />}
      <div ref={endRef} className="thread__end" />
    </div>
  )
}
