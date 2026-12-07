import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_BASE, ApiError, apiFetch, errorMessage, postJson } from './api.js'

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
const text = (status, body, headers = {}) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/html', ...headers } })

// Headers arrive but the body never finishes, like a server that stalls mid-response.
const stalledBody = (status) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers({ 'Content-Type': 'application/json' }),
  json: () => new Promise(() => {}),
})

// fetch that only settles when its signal aborts, like a request to a hung server
const hang = (_url, { signal }) => new Promise((_resolve, reject) => {
  const abort = () => reject(new DOMException('The operation was aborted.', 'AbortError'))
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort)
})

const TIMEOUT_MESSAGE = 'The server took too long to respond. Try again.'

/** Resolve with the ApiError a request rejects with (fails the test if it resolves). */
async function rejection(promise) {
  try {
    await promise
  } catch (err) {
    return err
  }
  throw new Error('expected the request to reject')
}

let fetchMock

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('API_BASE', () => {
  it('is empty without API_BASE_URL, so requests stay on the page origin', () => {
    expect(API_BASE).toBe('')
  })
})

describe('apiFetch', () => {
  it('requests the path as given and resolves with parsed JSON', async () => {
    fetchMock.mockResolvedValue(json(200, { default: 'm1', models: [{ id: 'm1' }] }))
    await expect(apiFetch('/api/models')).resolves.toEqual({ default: 'm1', models: [{ id: 'm1' }] })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/models')
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('passes init through without leaking the timeout option', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    await apiFetch('/api/history/abc', { method: 'DELETE', timeout: 5_000 })
    const [, init] = fetchMock.mock.calls[0]
    expect(init.method).toBe('DELETE')
    expect(init).not.toHaveProperty('timeout')
  })

  it('resolves 204 No Content to null', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    await expect(apiFetch('/api/history/abc', { method: 'DELETE' })).resolves.toBeNull()
  })

  it.each([
    ['an HTML page (a static host answering /api with index.html)', '<!doctype html><html></html>'],
    ['an empty body', ''],
  ])('maps a 200 with %s to code "bad_response"', async (_label, body) => {
    fetchMock.mockResolvedValue(text(200, body))
    const err = await rejection(apiFetch('/api/models'))
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({
      message: 'The server sent a reply the app couldn’t read. Check that API requests reach the Alchemy backend.',
      code: 'bad_response',
      status: 200,
    })
  })

  it('clears its timer once the response arrives', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValue(json(200, []))
    await apiFetch('/api/history')
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('apiFetch error mapping', () => {
  it('maps {detail: {code, message, retryAfter}} to an ApiError carrying all three', async () => {
    fetchMock.mockResolvedValue(json(429, {
      detail: {
        code: 'rate_limited',
        message: 'Alchemy has reached its Gemini usage limit. Try again in about 4 hours.',
        retryAfter: 3600,
      },
    }))
    const err = await rejection(apiFetch('/api/rag'))
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toBeInstanceOf(Error)
    expect(err.name).toBe('ApiError')
    expect(err.message).toBe('Alchemy has reached its Gemini usage limit. Try again in about 4 hours.')
    expect(err.code).toBe('rate_limited')
    expect(err.status).toBe(429)
    expect(err.retryAfter).toBe(3600)
  })

  it('defaults retryAfter to null when the detail has none', async () => {
    fetchMock.mockResolvedValue(json(503, { detail: { code: 'model_busy', message: 'Gemini is busy.' } }))
    const err = await rejection(apiFetch('/api/rag'))
    expect(err).toMatchObject({ message: 'Gemini is busy.', code: 'model_busy', status: 503, retryAfter: null })
  })

  it('ignores a detail object without a message', async () => {
    fetchMock.mockResolvedValue(json(500, { detail: { code: 'oops' } }))
    const err = await rejection(apiFetch('/api/rag'))
    expect(err).toMatchObject({ message: 'Something went wrong on the server. Try again.', code: 'http', status: 500 })
  })

  it('maps the Arcis security middleware response to code "blocked"', async () => {
    fetchMock.mockResolvedValue(json(403, { error: 'Request blocked: suspicious input', code: 'SECURITY_THREAT' }))
    const err = await rejection(apiFetch('/api/rag'))
    expect(err).toMatchObject({
      message: 'The server’s security filter blocked this request.',
      code: 'blocked',
      status: 403,
      retryAfter: null,
    })
  })

  it('passes a short string detail through as the message', async () => {
    fetchMock.mockResolvedValue(json(404, { detail: 'No price data for one or both symbols.' }))
    const err = await rejection(apiFetch('/api/pairs'))
    expect(err).toMatchObject({ message: 'No price data for one or both symbols.', code: 'http', status: 404 })
  })

  it('accepts a string detail of exactly 160 characters', async () => {
    const detail = 'x'.repeat(160)
    fetchMock.mockResolvedValue(json(400, { detail }))
    const err = await rejection(apiFetch('/api/pairs'))
    expect(err.message).toBe(detail)
  })

  it('falls back to the status message for a string detail over 160 characters', async () => {
    fetchMock.mockResolvedValue(json(400, { detail: 'x'.repeat(161) }))
    const err = await rejection(apiFetch('/api/pairs'))
    expect(err).toMatchObject({ message: 'That request wasn’t valid.', code: 'http', status: 400 })
  })

  it('falls back to the status message for FastAPI validation arrays', async () => {
    fetchMock.mockResolvedValue(json(422, { detail: [{ loc: ['body', 'stock1'], msg: 'field required' }] }))
    const err = await rejection(apiFetch('/api/pairs'))
    expect(err).toMatchObject({ message: 'Some of the input wasn’t valid.', code: 'http', status: 422 })
  })

  it.each([
    [400, 'That request wasn’t valid.', 'http'],
    [403, 'The server blocked this request.', 'http'],
    [404, 'That wasn’t found.', 'http'],
    [413, 'That file is too large.', 'http'],
    [422, 'Some of the input wasn’t valid.', 'http'],
    [429, 'Too many requests. Try again shortly.', 'rate_limited'],
    [503, 'The server is unavailable right now. Try again in a minute.', 'http'],
    [504, 'The server took too long to respond. Try again.', 'http'],
    [500, 'Something went wrong on the server. Try again.', 'http'],
    [502, 'Something went wrong on the server. Try again.', 'http'],
    [418, 'The request failed.', 'http'],
    [499, 'The request failed.', 'http'],
  ])('maps a non-JSON %i body to "%s" with code %s', async (status, message, code) => {
    fetchMock.mockResolvedValue(text(status, '<html><body>Bad gateway</body></html>'))
    const err = await rejection(apiFetch('/api/rag'))
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ message, code, status, retryAfter: null })
  })

  it('maps a network failure to code "offline"', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const err = await rejection(apiFetch('/api/models'))
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({
      message: 'Can’t reach the Alchemy server. Make sure the backend is running.',
      code: 'offline',
      status: 0,
    })
  })

  describe('timeouts', () => {
    it('aborts after the given timeout and maps the AbortError to code "timeout"', async () => {
      vi.useFakeTimers()
      fetchMock.mockImplementation(hang)
      let settled = false
      const pending = rejection(apiFetch('/api/rag', { timeout: 5_000 })).finally(() => { settled = true })

      await vi.advanceTimersByTimeAsync(4_999)
      expect(settled).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      const err = await pending
      expect(err).toBeInstanceOf(ApiError)
      expect(err).toMatchObject({ message: TIMEOUT_MESSAGE, code: 'timeout', status: 0 })
    })

    it('waits 90 seconds by default', async () => {
      vi.useFakeTimers()
      fetchMock.mockImplementation(hang)
      let settled = false
      const pending = rejection(apiFetch('/api/rag')).finally(() => { settled = true })

      await vi.advanceTimersByTimeAsync(89_999)
      expect(settled).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect((await pending).code).toBe('timeout')
    })

    it.each([
      ['a successful response', 200],
      ['an error response', 500],
    ])('keeps the deadline while the body of %s is still arriving', async (_label, status) => {
      vi.useFakeTimers()
      fetchMock.mockResolvedValue(stalledBody(status))
      let settled = false
      const pending = rejection(apiFetch('/api/rag', { timeout: 5_000 })).finally(() => { settled = true })

      await vi.advanceTimersByTimeAsync(4_999)
      expect(settled).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(settled).toBe(true)
      expect(await pending).toMatchObject({ message: TIMEOUT_MESSAGE, code: 'timeout', status: 0 })
      expect(vi.getTimerCount()).toBe(0)
    })
  })

  describe('caller abort signals', () => {
    it('combines a caller signal with its own deadline instead of replacing it', async () => {
      fetchMock.mockResolvedValue(json(200, {}))
      const caller = new AbortController()
      await apiFetch('/api/history', { signal: caller.signal })
      const { signal } = fetchMock.mock.calls[0][1]
      expect(signal).toBeInstanceOf(AbortSignal)
      expect(signal).not.toBe(caller.signal)
      expect(signal.aborted).toBe(false)
      caller.abort()
      expect(signal.aborted).toBe(true)
    })

    it('maps a caller abort to code "aborted", not "timeout"', async () => {
      vi.useFakeTimers()
      fetchMock.mockImplementation(hang)
      const caller = new AbortController()
      let settled = false
      const pending = rejection(apiFetch('/api/history', { signal: caller.signal, timeout: 5_000 }))
        .finally(() => { settled = true })

      await vi.advanceTimersByTimeAsync(1_000)
      expect(settled).toBe(false)
      caller.abort()
      await vi.advanceTimersByTimeAsync(0)
      expect(settled).toBe(true)
      const err = await pending
      expect(err).toBeInstanceOf(ApiError)
      expect(err).toMatchObject({ message: 'The request was cancelled.', code: 'aborted', status: 0 })
      expect(vi.getTimerCount()).toBe(0)
    })

    it('maps a caller abort with a custom reason to code "aborted"', async () => {
      fetchMock.mockImplementation(hang)
      const caller = new AbortController()
      const pending = rejection(apiFetch('/api/history', { signal: caller.signal }))
      caller.abort('navigated away')
      expect((await pending).code).toBe('aborted')
    })

    it('rejects with code "aborted" when the caller signal is already aborted', async () => {
      fetchMock.mockImplementation(hang)
      const err = await rejection(apiFetch('/api/history', { signal: AbortSignal.abort() }))
      expect(err).toMatchObject({ code: 'aborted' })
    })

    it('maps a caller abort while the body is still arriving to code "aborted"', async () => {
      fetchMock.mockResolvedValue(stalledBody(200))
      const caller = new AbortController()
      const pending = rejection(apiFetch('/api/history', { signal: caller.signal }))
      await Promise.resolve()
      caller.abort()
      expect((await pending).code).toBe('aborted')
    })

    it('still times out with code "timeout" when a caller signal is given', async () => {
      vi.useFakeTimers()
      fetchMock.mockImplementation(hang)
      const caller = new AbortController()
      const pending = rejection(apiFetch('/api/history', { signal: caller.signal, timeout: 5_000 }))
      await vi.advanceTimersByTimeAsync(5_000)
      expect(await pending).toMatchObject({ message: TIMEOUT_MESSAGE, code: 'timeout' })
      expect(caller.signal.aborted).toBe(false)
    })
  })

  describe('rate limits and Retry-After', () => {
    it('maps the Arcis rate limiter 429 ({error, retry_after} plus a header) to code "rate_limited"', async () => {
      fetchMock.mockResolvedValue(json(429,
        { error: 'Too many requests, please try again later.', retry_after: 42 },
        { 'Retry-After': '42' }))
      const err = await rejection(apiFetch('/api/rag'))
      expect(err).toMatchObject({
        message: 'Too many requests. Try again shortly.',
        code: 'rate_limited',
        status: 429,
        retryAfter: 42,
      })
    })

    it('reads retry_after from an Arcis body without a header (cross-origin, header not exposed)', async () => {
      fetchMock.mockResolvedValue(json(429, { error: 'Too many requests, please try again later.', retry_after: 30 }))
      expect(await rejection(apiFetch('/api/rag'))).toMatchObject({ code: 'rate_limited', retryAfter: 30 })
    })

    it('reads a delta-seconds Retry-After header when the body has none', async () => {
      fetchMock.mockResolvedValue(text(429, 'Too Many Requests', { 'Retry-After': '120' }))
      expect(await rejection(apiFetch('/api/rag'))).toMatchObject({ code: 'rate_limited', retryAfter: 120 })
    })

    it('reads an HTTP-date Retry-After header as whole seconds from now', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-10-23T12:00:00Z'))
      fetchMock.mockResolvedValue(text(503, 'Unavailable', { 'Retry-After': 'Fri, 23 Oct 2026 12:02:00 GMT' }))
      expect(await rejection(apiFetch('/api/rag'))).toMatchObject({ code: 'http', status: 503, retryAfter: 120 })
    })

    it('treats an HTTP-date Retry-After in the past as 0', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-10-23T12:00:00Z'))
      fetchMock.mockResolvedValue(text(429, '', { 'Retry-After': 'Fri, 23 Oct 2026 11:59:00 GMT' }))
      expect(await rejection(apiFetch('/api/rag'))).toMatchObject({ retryAfter: 0 })
    })

    it.each(['soon', '-5', '1.5', ''])('ignores an unusable Retry-After header %j', async (header) => {
      fetchMock.mockResolvedValue(text(429, '', { 'Retry-After': header }))
      expect(await rejection(apiFetch('/api/rag'))).toMatchObject({ code: 'rate_limited', retryAfter: null })
    })

    it('prefers detail.retryAfter over body retry_after and the header', async () => {
      fetchMock.mockResolvedValue(json(429,
        { detail: { code: 'rate_limited', message: 'Gemini limit.', retryAfter: 3600 }, retry_after: 42 },
        { 'Retry-After': '5' }))
      expect(await rejection(apiFetch('/api/rag'))).toMatchObject({ retryAfter: 3600 })
    })

    it('prefers body retry_after over the header', async () => {
      fetchMock.mockResolvedValue(json(429, { error: 'Too many requests.', retry_after: 42 }, { 'Retry-After': '7' }))
      expect(await rejection(apiFetch('/api/rag'))).toMatchObject({ retryAfter: 42 })
    })

    it('falls back to the header when detail has no retryAfter', async () => {
      fetchMock.mockResolvedValue(json(503, { detail: { code: 'model_busy', message: 'Gemini is busy.' } }, { 'Retry-After': '60' }))
      expect(await rejection(apiFetch('/api/rag'))).toMatchObject({ code: 'model_busy', retryAfter: 60 })
    })

    it.each([
      ['a short string detail', { detail: 'Slow down.' }, 'Slow down.'],
      ['a detail object without a code', { detail: { message: 'Slow down.' } }, 'Slow down.'],
    ])('maps a 429 with %s to code "rate_limited"', async (_label, body, message) => {
      fetchMock.mockResolvedValue(json(429, body))
      expect(await rejection(apiFetch('/api/rag'))).toMatchObject({ message, code: 'rate_limited', status: 429 })
    })

    it('keeps a backend code on a 429', async () => {
      fetchMock.mockResolvedValue(json(429, { detail: { code: 'quota_exceeded', message: 'Quota used up.' } }))
      expect(await rejection(apiFetch('/api/rag'))).toMatchObject({ code: 'quota_exceeded' })
    })
  })
})

describe('postJson', () => {
  it('POSTs the body as JSON with a JSON content type', async () => {
    fetchMock.mockResolvedValue(json(200, { ok: true }))
    await expect(postJson('/api/pairs', { stock1: 'SPY', z_threshold: 1 })).resolves.toEqual({ ok: true })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/pairs')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(init.body).toBe('{"stock1":"SPY","z_threshold":1}')
  })

  it('forwards options such as a longer timeout', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation(hang)
    let settled = false
    const pending = rejection(postJson('/api/pairs', {}, { timeout: 120_000 })).finally(() => { settled = true })

    await vi.advanceTimersByTimeAsync(90_000)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(30_000)
    expect((await pending).code).toBe('timeout')
    expect(fetchMock.mock.calls[0][1]).not.toHaveProperty('timeout')
  })

  it('rejects with the mapped ApiError on failure', async () => {
    fetchMock.mockResolvedValue(json(422, { detail: 'Both symbols required.' }))
    const err = await rejection(postJson('/api/pairs', {}))
    expect(err).toMatchObject({ message: 'Both symbols required.', code: 'http', status: 422 })
  })
})

describe('ApiError', () => {
  it('defaults to status 0, code "unknown", and no retryAfter', () => {
    const err = new ApiError('Nope')
    expect(err).toMatchObject({ name: 'ApiError', message: 'Nope', status: 0, code: 'unknown', retryAfter: null })
  })
})

describe('errorMessage', () => {
  it('returns the message of an ApiError', () => {
    expect(errorMessage(new ApiError('That wasn’t found.', { status: 404, code: 'http' }))).toBe('That wasn’t found.')
  })

  it.each([
    ['a plain Error', new Error('TypeError: x is undefined')],
    ['a string', 'boom'],
    ['undefined', undefined],
    ['null', null],
  ])('hides %s behind a generic message', (_label, err) => {
    expect(errorMessage(err)).toBe('Something went wrong. Try again.')
  })
})
