import { errorMessage } from './api.js'

// Builders for the chat thread: the messages shown, the /api/rag request, and the saved title.

const GREETING_RE = /^(hi|hello|hey|howdy|yo|sup|greetings|good\s*(morning|afternoon|evening))[\s!.,?]*$/i
export const GREETING_REPLY =
  "Welcome. Ask me about George Soros's investment philosophy, risk thinking, and macro views. You can also upload files for analysis. Answers are educational only and not financial advice."

const TITLE_MAX = 60

/** A bare hello, answered locally instead of asking Gemini. */
export const isGreeting = (text) => GREETING_RE.test(text.trim())

// Error cards stay visible in the thread but are never sent to Gemini or saved.
export const withoutErrors = (msgs) => msgs.filter((m) => !m.isError)

/** Prior turns as Gemini history: user and assistant text only. */
export const toHistory = (msgs) =>
  withoutErrors(msgs)
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map(({ role, content }) => ({ role, content }))

/** A saved chat's title: its first question, cut to 60 characters. */
export function chatTitle(msgs) {
  const firstUser = msgs.find((m) => m.role === 'user')
  if (!firstUser) return 'Untitled chat'
  const { content } = firstUser
  return content.length > TITLE_MAX ? `${content.slice(0, TITLE_MAX)}...` : content
}

/** The user's turn. Sending a file with no text asks for an analysis of that file. */
export function userMessage(text, file, fallbackFilename) {
  return {
    role: 'user',
    content: text || `Analyze the uploaded file: ${file?.filename || fallbackFilename}`,
    ...(file && { file: { filename: file.filename, rows: file.rows, columns: file.columns } }),
  }
}

/** POST /api/rag body asking for an answer to the last message in `thread`. */
export function ragRequest(thread, { context, model }) {
  return {
    message: thread[thread.length - 1].content,
    file_context: context || null,
    model: model || null,
    history: toHistory(thread.slice(0, -1)),
  }
}

/** The assistant's turn from an /api/rag reply. Optional fields appear only when present. */
export function assistantMessage(data) {
  return {
    role: 'assistant',
    content: data.reply || 'No answer came back. Try asking again.',
    ...(data.skills_used?.length ? { skills_used: data.skills_used } : {}),
    ...(data.sources?.length ? { sources: data.sources } : {}),
    ...(data.answered_by ? { answeredBy: data.answered_by, fallbackReason: data.fallback_reason } : {}),
  }
}

/** The error card shown in place of a reply that failed. */
export function errorCard(err) {
  return { role: 'assistant', isError: true, errorCode: err.code ?? 'unknown', content: errorMessage(err) }
}
