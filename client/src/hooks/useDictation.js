import { useCallback, useEffect, useRef, useState } from 'react'

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition || null
const STOP_GRACE_MS = 2000

const ERRORS = {
  'not-allowed': 'Microphone access is blocked. Allow it in your browser’s site settings, then try again.',
  'service-not-allowed': 'Microphone access is blocked. Allow it in your browser’s site settings, then try again.',
  'audio-capture': 'No microphone was found.',
  network: 'Voice input needs an internet connection.',
  'no-speech': 'Didn’t catch anything. Try again a little closer to the microphone.',
  'language-not-supported': 'Voice input doesn’t support your browser’s language yet.',
}

/**
 * Speech-to-text with the browser's SpeechRecognition (Chrome, Edge, Safari).
 * `onEnd(text)` runs once per session with everything heard, including any trailing
 * interim words; `onError(message)` gets a displayable message.
 */
export function useDictation({ onEnd, onError }) {
  const [listening, setListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const recRef = useRef(null)
  const heardRef = useRef('')
  const callbacks = useRef({ onEnd, onError })
  useEffect(() => { callbacks.current = { onEnd, onError } })

  const start = useCallback(() => {
    if (!Recognition || recRef.current) return
    const rec = new Recognition()
    rec.continuous = true
    rec.interimResults = true
    rec.lang = navigator.language || 'en-US'

    let finals = ''
    rec.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const piece = e.results[i][0].transcript
        if (e.results[i].isFinal) finals = `${finals} ${piece}`.trim()
        else interim += piece
      }
      heardRef.current = `${finals} ${interim}`.trim()
      setTranscript(heardRef.current)
    }
    rec.onerror = (e) => {
      if (e.error !== 'aborted') callbacks.current.onError?.(ERRORS[e.error] || 'Voice input stopped unexpectedly. Try again.')
    }
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      recRef.current = null
      setListening(false)
      setTranscript('')
      callbacks.current.onEnd?.(heardRef.current)
      heardRef.current = ''
    }
    rec.onend = finish
    rec.finish = finish

    recRef.current = rec
    heardRef.current = ''
    setTranscript('')
    setListening(true)
    rec.start()
  }, [])

  /** Stop listening and deliver what was heard. */
  const stop = useCallback(() => {
    const rec = recRef.current
    if (!rec) return
    rec.stop()
    // Some engines never fire 'end' after stop(); don't leave the UI stuck listening.
    setTimeout(() => {
      if (recRef.current !== rec) return
      rec.abort?.()
      rec.finish()
    }, STOP_GRACE_MS)
  }, [])

  useEffect(() => () => recRef.current?.abort(), [])

  return { supported: Boolean(Recognition), listening, transcript, start, stop }
}
