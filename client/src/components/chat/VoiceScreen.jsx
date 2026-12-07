import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { VoiceBeam } from 'voice-glow'
import { Icon } from '../ui/Icon.jsx'
import { useTheme } from '../../lib/theme.js'
import { MONO_BAND } from '../../lib/voiceGlow.js'

/**
 * Full-screen dictation view for phones. VoiceBeam's `mobile` preset glows up from
 * the bottom of the screen with the microphone level; the transcript updates live.
 */
export function VoiceScreen({ stream, transcript, onCancel, onDone, onSend }) {
  const { theme } = useTheme()
  const doneRef = useRef(null)

  useEffect(() => {
    doneRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') onCancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  return createPortal(
    <div className="voice-screen" role="dialog" aria-modal="true" aria-label="Voice input">
      <VoiceBeam type="mobile" stream={stream} colorVariant="mono" bandColors={MONO_BAND[theme]} theme={theme} className="voice-screen__beam">
        <div className="voice-screen__inner">
          <header className="voice-screen__head">
            <span className="voice-screen__status">
              <span className="voice-screen__dot" aria-hidden="true" />
              Listening
            </span>
            <button type="button" className="icon-btn" onClick={onCancel} aria-label="Cancel voice input">
              <Icon name="x" size={18} />
            </button>
          </header>

          <p className={`voice-screen__transcript${transcript ? '' : ' voice-screen__transcript--empty'}`} aria-live="polite">
            {transcript || 'Ask about reflexivity, a ticker, or a pairs trade.'}
          </p>

          <div className="voice-screen__actions">
            <button ref={doneRef} type="button" className="btn btn--secondary" onClick={onDone}>Edit text</button>
            <button type="button" className="btn btn--primary" onClick={onSend} disabled={!transcript}>
              Send
              <Icon name="arrowUp" size={15} strokeWidth={2} />
            </button>
          </div>
        </div>
      </VoiceBeam>
    </div>,
    document.body,
  )
}
