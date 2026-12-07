/**
 * Runs the handler bound to the pressed key and stops the browser's default for that key.
 * Unbound keys pass through untouched. Returns whether a handler ran.
 */
export function runKeyHandler(e, handlers) {
  const handler = handlers[e.key]
  if (!handler) return false
  e.preventDefault()
  handler()
  return true
}
