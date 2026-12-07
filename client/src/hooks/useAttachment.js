import { useRef, useState } from 'react'
import { apiFetch, errorMessage } from '../lib/api.js'

/**
 * The composer's file attachment. A hidden file input uploads the file; the composer shows it
 * until the next reply, and its text summary goes with every later question until removed.
 */
export function useAttachment(onError) {
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [context, setContext] = useState(null)
  const [isUploading, setIsUploading] = useState(false)

  const onInputChange = async (e) => {
    const picked = e.target.files?.[0]
    if (!picked) return
    e.target.value = ''
    setIsUploading(true)
    onError(null)
    try {
      const formData = new FormData()
      formData.append('file', picked)
      const data = await apiFetch('/api/upload', { method: 'POST', body: formData })
      setFile({
        filename: data.filename, rows: data.rows, columns: data.columns,
        column_names: data.column_names, text_summary: data.text_summary, file_id: data.file_id,
      })
      setContext(data.text_summary)
    } catch (err) {
      onError(`Couldn’t attach ${picked.name}. ${errorMessage(err)}`)
    } finally {
      setIsUploading(false)
    }
  }

  /** The file context for a send. Sending a file makes its summary the context from then on. */
  const contextFor = (sent) => {
    if (!sent) return context
    setContext(sent.text_summary)
    return sent.text_summary
  }

  return {
    inputRef,
    file,
    context,
    isUploading,
    onInputChange,
    contextFor,
    pick: () => inputRef.current?.click(),
    clearFile: () => setFile(null),
    remove: () => { setFile(null); setContext(null) },
  }
}
