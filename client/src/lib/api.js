/* global process -- webpack's DefinePlugin replaces process.env.API_BASE_URL at build time */

// Empty (the default) means same origin: in development the dev server proxies /api to the
// backend. Set API_BASE_URL when building to call an API served from another origin.
export const API_BASE = (process.env.API_BASE_URL || '').replace(/\/+$/, '')

const DEFAULT_TIMEOUT_MS = 90_000

/** An error that is always safe to show: a short message plus a code to branch on. */
export class ApiError extends Error {
  constructor(message, { status = 0, code = 'unknown', retryAfter = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

const STATUS_MESSAGES = {
  400: 'That request wasn’t valid.',
  403: 'The server blocked this request.',
  404: 'That wasn’t found.',
  413: 'That file is too large.',
  422: 'Some of the input wasn’t valid.',
  429: 'Too many requests. Try again shortly.',
  503: 'The server is unavailable right now. Try again in a minute.',
  504: 'The server took too long to respond. Try again.',
}

// Backend errors arrive as {detail: {code, message, retryAfter}} (Gemini failures),
// {detail: "..."} or a FastAPI validation array, {error, code} from the Arcis security
// middleware, or {error, retry_after} from its rate limiter. Anything long or unrecognized
// falls back to a plain message for the status, so raw provider dumps never reach the UI.
function toApiError(res, body) {
  const { status } = res
  const retryAfter = body?.detail?.retryAfter ?? body?.retry_after ?? parseRetryAfter(res.headers.get('Retry-After'))
  const { message, code } = describeFailure(status, body)
  return new ApiError(message, { status, code, retryAfter })
}

/** The displayable message and error code for a failed response's status and body. */
function describeFailure(status, body) {
  const detail = body?.detail
  const code = status === 429 ? 'rate_limited' : 'http'
  if (isStructuredDetail(detail)) return { message: detail.message, code: detail.code || code }
  if (body?.code === 'SECURITY_THREAT') return { message: 'The server’s security filter blocked this request.', code: 'blocked' }
  if (typeof detail === 'string' && detail.length <= 160) return { message: detail, code }
  return { message: statusMessage(status), code }
}

const isStructuredDetail = (detail) =>
  Boolean(detail) && typeof detail === 'object' && !Array.isArray(detail) && Boolean(detail.message)

const statusMessage = (status) =>
  STATUS_MESSAGES[status] || (status >= 500 ? 'Something went wrong on the server. Try again.' : 'The request failed.')

/** Retry-After as whole seconds from now: delta-seconds ("120") or an HTTP date. */
function parseRetryAfter(value) {
  const text = value?.trim()
  if (!text) return null
  if (/^\d+$/.test(text)) return Number(text)
  // HTTP dates all start with the day name ("Fri, 23 Oct 2026 12:00:00 GMT"). Checking that
  // first stops Date.parse from reading values like "-5" or "1.5" as dates.
  const at = /^[a-z]{3}/i.test(text) ? Date.parse(text) : NaN
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - Date.now()) / 1000))
}

// JSON.parse never yields undefined, so it marks a body that isn't JSON.
const NOT_JSON = undefined

/**
 * The parsed body, or NOT_JSON when it isn't JSON. Rejects as soon as `signal` aborts, so a
 * body that stalls after the headers still runs into the deadline.
 */
function readJson(res, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason)
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    res.json()
      .then(resolve, () => resolve(NOT_JSON))
      .finally(() => signal.removeEventListener('abort', onAbort))
  })
}

/**
 * fetch() against the API; resolves to parsed JSON (null for 204) or throws ApiError.
 * `timeout` covers the whole exchange, body included. A caller `signal` is honored alongside
 * it, and aborting it rejects with code 'aborted' rather than 'timeout'.
 */
export async function apiFetch(path, { timeout = DEFAULT_TIMEOUT_MS, signal, ...init } = {}) {
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(), timeout)
  const combined = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal
  try {
    const res = await fetch(`${API_BASE}${path}`, { ...init, signal: combined }).catch(() => {
      throw new ApiError('Can’t reach the Alchemy server. Make sure the backend is running.', { code: 'offline' })
    })
    if (res.status === 204) return null
    const body = await readJson(res, combined)
    if (!res.ok) throw toApiError(res, body)
    if (body === NOT_JSON) {
      // Usually a static host or proxy answering /api with its own page, such as index.html.
      const message = 'The server sent a reply the app couldn’t read. Check that API requests reach the Alchemy backend.'
      throw new ApiError(message, { status: res.status, code: 'bad_response' })
    }
    return body
  } catch (err) {
    // Whatever failed, an abort explains it: the caller's first, then the deadline.
    if (signal?.aborted) throw new ApiError('The request was cancelled.', { code: 'aborted' })
    if (deadline.signal.aborted) throw new ApiError('The server took too long to respond. Try again.', { code: 'timeout' })
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export function postJson(path, body, options) {
  return apiFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    ...options,
  })
}

/** Normalize anything thrown into a displayable message. */
export function errorMessage(err) {
  return err instanceof ApiError ? err.message : 'Something went wrong. Try again.'
}
