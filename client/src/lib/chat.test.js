import { describe, expect, it } from 'vitest'
import { ApiError } from './api.js'
import {
  assistantMessage, chatTitle, errorCard, isGreeting, ragRequest, toHistory, userMessage, withoutErrors,
} from './chat.js'

const user = (content) => ({ role: 'user', content })
const assistant = (content) => ({ role: 'assistant', content })
const errored = { role: 'assistant', isError: true, errorCode: 'timeout', content: 'No answer in time.' }

describe('isGreeting', () => {
  it.each(['hi', 'Hello!', '  hey  ', 'good morning', 'Good   evening?', 'yo.'])('treats %j as a greeting', (text) => {
    expect(isGreeting(text)).toBe(true)
  })

  it.each(['hi, what is reflexivity?', 'hello world', 'history', ''])('treats %j as a question', (text) => {
    expect(isGreeting(text)).toBe(false)
  })
})

describe('withoutErrors and toHistory', () => {
  it('drops error cards', () => {
    expect(withoutErrors([user('q'), errored, assistant('a')])).toEqual([user('q'), assistant('a')])
  })

  it('keeps only role and content of user and assistant turns', () => {
    const thread = [
      { ...user('q'), file: { filename: 'a.csv' } },
      errored,
      { ...assistant('a'), sources: [{ question: 's', score: 0.9 }] },
      { role: 'system', content: 'ignored' },
    ]
    expect(toHistory(thread)).toEqual([user('q'), assistant('a')])
  })
})

describe('chatTitle', () => {
  it('uses the first question', () => {
    expect(chatTitle([assistant('hello'), user('What is reflexivity?'), user('later')])).toBe('What is reflexivity?')
  })

  it('cuts a long question to 60 characters', () => {
    expect(chatTitle([user('x'.repeat(60))])).toBe('x'.repeat(60))
    expect(chatTitle([user('x'.repeat(61))])).toBe(`${'x'.repeat(60)}...`)
  })

  it('falls back when there is no question', () => {
    expect(chatTitle([assistant('a')])).toBe('Untitled chat')
  })
})

describe('userMessage', () => {
  const file = { filename: 'prices.csv', rows: 10, columns: 3, text_summary: 'summary', file_id: 'f1' }

  it('is plain text without a file', () => {
    expect(userMessage('hello')).toEqual(user('hello'))
  })

  it('carries only the file details the thread shows', () => {
    expect(userMessage('look', file)).toEqual({ ...user('look'), file: { filename: 'prices.csv', rows: 10, columns: 3 } })
  })

  it('asks for an analysis when only a file is sent', () => {
    expect(userMessage('', file).content).toBe('Analyze the uploaded file: prices.csv')
    expect(userMessage('', undefined, 'earlier.xlsx').content).toBe('Analyze the uploaded file: earlier.xlsx')
  })
})

describe('ragRequest', () => {
  it('asks about the last message and sends the rest as history', () => {
    const thread = [user('q1'), assistant('a1'), errored, user('q2')]
    expect(ragRequest(thread, { context: 'file text', model: 'gemini-pro' })).toEqual({
      message: 'q2',
      file_context: 'file text',
      model: 'gemini-pro',
      history: [user('q1'), assistant('a1')],
    })
  })

  it('sends null for a missing file context or model', () => {
    expect(ragRequest([user('q')], { context: '', model: undefined })).toMatchObject({ file_context: null, model: null })
  })
})

describe('assistantMessage', () => {
  it('keeps only the optional fields that came back', () => {
    expect(assistantMessage({ reply: 'answer', skills_used: [], sources: [] })).toEqual(assistant('answer'))
  })

  it('maps skills, sources, and the local fallback', () => {
    const sources = [{ question: 'q', score: 0.8 }]
    expect(assistantMessage({
      reply: 'answer', skills_used: ['get_market_snapshot'], sources,
      answered_by: 'llama3', fallback_reason: 'rate_limited',
    })).toEqual({
      ...assistant('answer'), skills_used: ['get_market_snapshot'], sources,
      answeredBy: 'llama3', fallbackReason: 'rate_limited',
    })
  })

  it('says so when the reply is empty', () => {
    expect(assistantMessage({}).content).toBe('No answer came back. Try asking again.')
  })
})

describe('errorCard', () => {
  it('shows the error message with its code', () => {
    expect(errorCard(new ApiError('Too many requests.', { code: 'rate_limited' }))).toEqual({
      role: 'assistant', isError: true, errorCode: 'rate_limited', content: 'Too many requests.',
    })
  })

  it('marks an error without a code as unknown', () => {
    expect(errorCard(new Error('boom')).errorCode).toBe('unknown')
  })
})
