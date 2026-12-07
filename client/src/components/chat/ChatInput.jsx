import { useId, useRef, useState } from 'react'
import { BorderBeam } from 'border-beam'
import { VoiceBeam, useMicrophone } from 'voice-glow'
import { CustomSelect } from '../ui/CustomSelect.jsx'
import { Icon } from '../ui/Icon.jsx'
import { VoiceScreen } from './VoiceScreen.jsx'
import { useDictation } from '../../hooks/useDictation.js'
import { MONO_BAND } from '../../lib/voiceGlow.js'
import { MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery.js'
import { usePrefersReducedMotion, useTheme } from '../../lib/theme.js'

const MAX_TEXTAREA_PX = 200
const COMPOSER_RADIUS_PX = 18 // --radius-xl; VoiceBeam can't see it through the BorderBeam wrapper
const BEAM_LAP_S = 6 // the line preset's default 3.1 s lap feels hurried for an idle invitation

const MIC_STATES = {
  on: { modifier: ' composer__mic--on', icon: 'stop', label: 'Stop voice input', title: 'Stop voice input' },
  off: { modifier: '', icon: 'mic', label: 'Start voice input', title: 'Voice input' },
}

const joinText = (a, b) => [a.trim(), b.trim()].filter(Boolean).join(' ')
const toModelOption = (m) => ({ value: m.id, label: m.label, short: m.label.replace(/^Gemini /, '') })
const isSubmitKey = (e) => e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing
const submitOnEnter = (submit) => (e) => { if (isSubmitKey(e)) submit(e) }

/** Grow the textarea with its text, up to MAX_TEXTAREA_PX. */
function fitHeight(textarea) {
  if (!textarea) return
  textarea.style.height = 'auto'
  textarea.style.height = `${Math.min(textarea.scrollHeight, MAX_TEXTAREA_PX)}px`
}

function placeholderFor(listening, hasFile) {
  if (listening) return 'Listening…'
  return hasFile ? 'Ask about your uploaded file' : 'Ask about reflexivity, a ticker, or a pairs trade'
}

/**
 * Dictation for the composer. Ending it with end('keep') or end('send') hands the transcript
 * to onKeep or onSend; end('discard') and silence drop it.
 */
function useVoiceInput({ onKeep, onSend, onError }) {
  const mic = useMicrophone()
  const afterRef = useRef('keep') // what to do with the transcript when dictation ends
  const dictation = useDictation({
    onError,
    onEnd: (heard) => {
      mic.stop()
      const deliver = { keep: onKeep, send: onSend }[afterRef.current]
      afterRef.current = 'keep'
      if (deliver && heard) deliver(heard)
    },
  })

  return {
    supported: dictation.supported,
    listening: dictation.listening,
    transcript: dictation.transcript,
    stream: mic.stream,
    // Both calls run inside the click, which browsers require for microphone access.
    start: () => {
      afterRef.current = 'keep'
      mic.start().catch(() => {}) // the glow is optional; recognition reports permission problems itself
      dictation.start()
    },
    end: (action) => {
      afterRef.current = action
      dictation.stop()
    },
  }
}

/** The draft, its auto-growing textarea, and dictation into it. */
function useDraft({ onSend, attachedFile, disabled, onVoiceError }) {
  const [value, setValue] = useState('')
  const textareaRef = useRef(null)
  const resize = () => fitHeight(textareaRef.current)

  const send = (text) => {
    onSend(text, attachedFile)
    setValue('')
    requestAnimationFrame(resize)
  }
  const voice = useVoiceInput({
    onError: onVoiceError,
    onSend: (heard) => send(joinText(value, heard)),
    onKeep: (heard) => {
      setValue(joinText(value, heard))
      requestAnimationFrame(() => { resize(); textareaRef.current?.focus() })
    },
  })
  const canSend = !disabled && !voice.listening && Boolean(value.trim() || attachedFile)

  return {
    value,
    textareaRef,
    voice,
    canSend,
    shownValue: voice.listening ? joinText(value, voice.transcript) : value,
    change: (text) => { setValue(text); resize() },
    submit: (e) => {
      e.preventDefault()
      if (canSend) send(value.trim())
    },
  }
}

export function ChatInput({
  onSend, disabled, beam = false, attachedFile, onRemoveFile, onAttachClick,
  models, model, onModelChange, onVoiceError,
}) {
  const inputId = useId()
  const isMobile = useMediaQuery(MOBILE_QUERY)
  const { value, textareaRef, voice, canSend, shownValue, change, submit } = useDraft({
    onSend, attachedFile, disabled, onVoiceError,
  })
  const { listening } = voice
  const locked = disabled || listening
  const hasDraft = value.length > 0 || Boolean(attachedFile)
  const formClass = listening ? 'composer composer--listening' : 'composer'

  return (
    <>
      <ComposerGlow stream={voice.stream} voice={listening && !isMobile} invite={beam && !hasDraft && !listening}>
        <form className={formClass} onSubmit={submit}>
          <FileChip file={attachedFile} onRemove={onRemoveFile} />

          <label htmlFor={inputId} className="sr-only">Message Alchemy</label>
          <textarea
            id={inputId}
            ref={textareaRef}
            className="composer__input"
            placeholder={placeholderFor(listening, Boolean(attachedFile))}
            value={shownValue}
            readOnly={listening}
            onChange={(e) => change(e.target.value)}
            onKeyDown={submitOnEnter(submit)}
            rows={1}
          />

          <div className="composer__bar">
            <button type="button" className="ghost-btn composer__attach" onClick={onAttachClick} disabled={locked} title="Attach a CSV or Excel file" aria-label="Attach a CSV or Excel file">
              <Icon name="paperclip" size={15} />
              <span className="composer__attach-label">Attach</span>
            </button>

            <div className="composer__right">
              <ModelPicker models={models} model={model} onChange={onModelChange} disabled={locked} />
              <MicButton voice={voice} disabled={disabled} />
              <button className="send-btn" type="submit" disabled={!canSend} aria-label="Send message" title="Send">
                <Icon name="arrowUp" size={16} strokeWidth={2} />
              </button>
            </div>
          </div>
        </form>
      </ComposerGlow>

      {isMobile && <VoiceOverlay voice={voice} />}
    </>
  )
}

// VoiceBeam glows with the mic while dictating (desktop). BorderBeam's line loops while
// `invite` is set (the empty home screen, inviting a first question, until the user starts a
// draft) and steps aside for the voice glow. It never tracks a reply: a looping lap can't
// match a wait of unknown length. Both use mono ink reversed against the page theme.
function ComposerGlow({ stream, voice, invite, children }) {
  const { theme } = useTheme()
  const reducedMotion = usePrefersReducedMotion()
  return (
    <VoiceBeam
      className="composer-voice"
      stream={stream}
      active={voice}
      colorVariant="mono"
      bandColors={MONO_BAND[theme]}
      theme={theme}
      borderRadius={COMPOSER_RADIUS_PX}
    >
      <BorderBeam
        className="composer-beam"
        size="line"
        colorVariant="mono"
        theme={theme}
        duration={BEAM_LAP_S}
        active={invite && !reducedMotion}
      >
        {children}
      </BorderBeam>
    </VoiceBeam>
  )
}

function FileChip({ file, onRemove }) {
  if (!file) return null
  return (
    <div className="composer__file">
      <Icon name="file" size={15} />
      <span className="composer__file-name">{file.filename}</span>
      <span className="composer__file-meta">{file.rows} rows · {file.columns} cols</span>
      <button type="button" className="icon-btn icon-btn--sm" onClick={onRemove} aria-label={`Remove ${file.filename}`}>
        <Icon name="x" size={14} />
      </button>
    </div>
  )
}

// Hidden until there is a choice to make.
function ModelPicker({ models, model, onChange, disabled }) {
  if (!models || models.length < 2) return null
  return <CustomSelect label="Model" options={models.map(toModelOption)} value={model} onChange={onChange} disabled={disabled} />
}

function MicButton({ voice, disabled }) {
  if (!voice.supported) return null
  const state = voice.listening ? MIC_STATES.on : MIC_STATES.off
  return (
    <button
      type="button"
      className={`icon-btn composer__mic${state.modifier}`}
      onClick={voice.listening ? () => voice.end('keep') : voice.start}
      disabled={disabled}
      aria-pressed={voice.listening}
      aria-label={state.label}
      title={state.title}
    >
      <Icon name={state.icon} size={16} />
    </button>
  )
}

// Phones dictate in a full-screen view instead of the composer's glow.
function VoiceOverlay({ voice }) {
  if (!voice.listening) return null
  return (
    <VoiceScreen
      stream={voice.stream}
      transcript={voice.transcript}
      onCancel={() => voice.end('discard')}
      onDone={() => voice.end('keep')}
      onSend={() => voice.end('send')}
    />
  )
}
