import ReactMarkdown from 'react-markdown'
import { BrandMark } from '../ui/BrandMark.jsx'
import { Icon } from '../ui/Icon.jsx'

const SKILL_LABELS = {
  get_market_snapshot: 'Market snapshot',
  analyze_financials: 'Financials',
  run_pairs_backtest: 'Pairs backtest',
  calculate_position_size: 'Position sizing',
  assess_reflexivity: 'Reflexivity score',
}

const skillLabel = (s) => SKILL_LABELS[s] || s.replace(/_/g, ' ')

// Covers Gemini's quota and the server's own per-client limit, so it names neither window.
const ERROR_TITLES = {
  rate_limited: 'Usage limit reached',
  model_busy: 'Gemini is busy',
  timeout: 'No answer in time',
  offline: 'Server unreachable',
  bad_response: 'Unexpected server reply',
  blocked: 'Request blocked',
  not_configured: 'Gemini isn’t connected',
}

// Why the local fallback answered instead of Gemini (backend error codes).
const FALLBACK_REASONS = {
  rate_limited: 'Gemini’s daily limit is used up',
  model_busy: 'Gemini is overloaded right now',
  timeout: 'Gemini didn’t answer in time',
  not_configured: 'Gemini isn’t connected',
}

// Each model has its own quota and load, so switching is the quickest way past these.
const SWITCH_MODEL_HINT = new Set(['rate_limited', 'model_busy', 'timeout'])

function AssistantHeader() {
  return (
    <div className="msg__head">
      <BrandMark size={14} />
      <span className="msg__author">Alchemy</span>
    </div>
  )
}

export function ChatMessage({ message, onRetry }) {
  if (message.role === 'user') return <UserMessage message={message} />
  if (message.isError) return <ErrorMessage message={message} onRetry={onRetry} />
  return <AssistantMessage message={message} />
}

function UserMessage({ message }) {
  const { file } = message
  return (
    <article className="msg msg--user" aria-label="You">
      <div className="msg__bubble">
        {file && (
          <div className="msg__file">
            <Icon name="file" size={14} />
            <span className="msg__file-name">{file.filename}</span>
            <span className="msg__file-meta">{file.rows} rows · {file.columns} cols</span>
          </div>
        )}
        <p>{message.content}</p>
      </div>
    </article>
  )
}

function ErrorMessage({ message, onRetry }) {
  return (
    <article className="msg msg--assistant" aria-label="Alchemy">
      <AssistantHeader />
      <div className="msg-error">
        <Icon name="alert" size={16} className="msg-error__icon" />
        <div>
          <p className="msg-error__title">{ERROR_TITLES[message.errorCode] || 'Couldn’t get an answer'}</p>
          <p className="msg-error__text">{message.content}</p>
          {SWITCH_MODEL_HINT.has(message.errorCode) && (
            <p className="msg-error__text">You can also pick another model from the menu in the message box.</p>
          )}
          {onRetry && (
            <button type="button" className="btn btn--secondary btn--sm msg-error__retry" onClick={onRetry}>
              <Icon name="refresh" size={14} />
              Try again
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

function AssistantMessage({ message }) {
  return (
    <article className="msg msg--assistant" aria-label="Alchemy">
      <AssistantHeader />
      <FallbackNotice answeredBy={message.answeredBy} reason={message.fallbackReason} />
      <ToolList skills={message.skills_used} />
      <div className="prose">
        <ReactMarkdown>{message.content}</ReactMarkdown>
      </div>
      <SourceList sources={message.sources} />
    </article>
  )
}

// Shown when the local model answered because Gemini couldn't.
function FallbackNotice({ answeredBy, reason }) {
  if (!answeredBy) return null
  return (
    <p className="msg__notice">
      <Icon name="info" size={13} />
      <span>
        {FALLBACK_REASONS[reason] || 'Gemini couldn’t answer'}, so {answeredBy} answered
        on this computer. Live market tools are off for this reply.
      </span>
    </p>
  )
}

function ToolList({ skills }) {
  if (!skills?.length) return null
  return (
    <ul className="msg__tools" aria-label="Tools used">
      {skills.map((skill) => (
        <li key={skill} className="tool-chip">
          <Icon name="tool" size={12} />
          {skillLabel(skill)}
        </li>
      ))}
    </ul>
  )
}

function SourceList({ sources }) {
  if (!sources?.length) return null
  return (
    <details className="sources">
      <summary className="sources__toggle">
        <Icon name="chevronRight" size={14} className="sources__chevron" />
        {sources.length} {sources.length === 1 ? 'source' : 'sources'} from the Soros Q&amp;A corpus
      </summary>
      <ol className="sources__list">
        {sources.map((src, i) => (
          <li key={i} className="sources__item">
            <span className="sources__q">{src.question}</span>
            <span className="sources__score" title="Cosine similarity to your question">
              {(src.score * 100).toFixed(0)}% match
            </span>
          </li>
        ))}
      </ol>
    </details>
  )
}
