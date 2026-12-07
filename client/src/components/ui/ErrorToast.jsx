import { createPortal } from 'react-dom'
import { Icon } from './Icon.jsx'

export function ErrorToast({ message, onClose }) {
  if (!message) return null
  return createPortal(
    <div className="toast" role="alert">
      <Icon name="alert" className="toast__icon" />
      <p className="toast__text">{message}</p>
      <button type="button" className="icon-btn icon-btn--sm" onClick={onClose} aria-label="Dismiss">
        <Icon name="x" size={14} />
      </button>
    </div>,
    document.body,
  )
}
