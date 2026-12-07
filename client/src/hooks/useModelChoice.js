import { useEffect, useState } from 'react'
import { apiFetch } from '../lib/api.js'

const STORAGE_KEY = 'alchemy-model'

const readStored = () => {
  try { return localStorage.getItem(STORAGE_KEY) } catch { return null }
}

/** The Gemini models the backend offers, plus the visitor's remembered pick. */
export function useModelChoice() {
  const [models, setModels] = useState([])
  const [model, setModelState] = useState(readStored)

  useEffect(() => {
    let cancelled = false
    apiFetch('/api/models', { timeout: 10_000 })
      .then((data) => {
        if (cancelled || !data?.models?.length) return
        setModels(data.models)
        setModelState((current) => (data.models.some((m) => m.id === current) ? current : data.default))
      })
      .catch(() => {}) // without the list the menu hides and the backend default answers
    return () => { cancelled = true }
  }, [])

  const setModel = (id) => {
    setModelState(id)
    try { localStorage.setItem(STORAGE_KEY, id) } catch { /* private mode: choice lasts this session */ }
  }

  return { models, model, setModel }
}
