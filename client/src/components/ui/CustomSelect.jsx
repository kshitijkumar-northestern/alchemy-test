import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon.jsx'
import { runKeyHandler } from '../../lib/keys.js'

const MENU_GAP_PX = 6

const NO_OPTION = { label: '' }

// The trigger shows an option's short label when it has one; screen readers hear the full one.
const triggerText = (option) => option.short ?? option.label
const triggerAriaLabel = (label, option) => (label ? `${label}: ${option.label}` : undefined)

// Fixed position beside the trigger: above it for placement 'top', otherwise below.
function menuPosition(anchor, placement) {
  const vertical = placement === 'top'
    ? { bottom: window.innerHeight - anchor.top + MENU_GAP_PX }
    : { top: anchor.bottom + MENU_GAP_PX }
  return { right: window.innerWidth - anchor.right, ...vertical }
}

// While open, a press outside the select and its menu closes it, and so does any resize or
// scroll: a fixed menu would drift from its trigger.
function useDismiss(open, setOpen, rootRef, menuRef) {
  useEffect(() => {
    if (!open) return undefined
    const close = () => setOpen(false)
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) close()
    }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [open, setOpen, rootRef, menuRef])
}

/**
 * Compact listbox select. Opens upward by default (it lives in the composer).
 * Options may carry a `short` label for the trigger; the menu shows the full `label`.
 * The menu renders in a portal with fixed positioning so the composer's glow wrappers
 * (which clip their overflow) can't cut it off.
 */
export function CustomSelect({ options, value, onChange, disabled, label, placement = 'top' }) {
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [anchor, setAnchor] = useState(null)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const listId = useId()
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value))
  const selected = options[selectedIndex] ?? NO_OPTION
  useDismiss(open, setOpen, rootRef, menuRef)

  const openMenu = () => {
    const r = triggerRef.current.getBoundingClientRect()
    setAnchor({ top: r.top, bottom: r.bottom, right: r.right })
    setCursor(selectedIndex)
    setOpen(true)
  }
  const choose = (i) => {
    onChange(options[i].value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const closedKeys = { ArrowDown: openMenu, ArrowUp: openMenu, Enter: openMenu, ' ': openMenu }
  const openKeys = {
    Escape: () => setOpen(false),
    ArrowDown: () => setCursor((c) => Math.min(c + 1, options.length - 1)),
    ArrowUp: () => setCursor((c) => Math.max(c - 1, 0)),
    Enter: () => choose(cursor),
    ' ': () => choose(cursor),
  }
  const onKeyDown = (e) => {
    if (disabled) return
    if (!open) runKeyHandler(e, closedKeys)
    else if (e.key === 'Tab') setOpen(false) // focus moves on as usual
    else runKeyHandler(e, openKeys)
  }

  return (
    <div className={`select${open ? ' select--open' : ''}`} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="select__trigger"
        onClick={open ? () => setOpen(false) : openMenu}
        onKeyDown={onKeyDown}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={triggerAriaLabel(label, selected)}
        aria-activedescendant={open ? `${listId}-${cursor}` : undefined}
        title={label}
      >
        <span>{triggerText(selected)}</span>
        <Icon name="chevronDown" size={14} className="select__chevron" />
      </button>
      {open && anchor && createPortal(
        <SelectMenu
          menuRef={menuRef}
          id={listId}
          label={label}
          style={menuPosition(anchor, placement)}
          options={options}
          value={value}
          cursor={cursor}
          onHover={setCursor}
          onChoose={choose}
        />,
        document.body,
      )}
    </div>
  )
}

function SelectMenu({ menuRef, id, label, style, options, value, cursor, onHover, onChoose }) {
  return (
    <ul ref={menuRef} className="select__menu" id={id} role="listbox" aria-label={label} style={style}>
      {options.map((o, i) => (
        <li
          key={o.value}
          id={`${id}-${i}`}
          role="option"
          aria-selected={o.value === value}
          className={`select__option${i === cursor ? ' select__option--active' : ''}`}
          onPointerMove={() => onHover(i)}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => onChoose(i)}
        >
          <span>{o.label}</span>
          {o.value === value && <Icon name="check" size={14} />}
        </li>
      ))}
    </ul>
  )
}
