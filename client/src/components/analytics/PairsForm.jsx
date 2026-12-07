import { useState } from 'react'
import { Icon } from '../ui/Icon.jsx'
import { ButtonOrb } from '../ui/Stat.jsx'

/** Backtest inputs. The page owns the values; onChange(key, value) updates one of them. */
export function PairsForm({ params, onChange, onSubmit, isLoading }) {
  const [showAdvanced, setShowAdvanced] = useState(false)

  const handleSubmit = (e) => {
    e.preventDefault()
    onSubmit()
  }

  return (
    <form className="panel form-panel" onSubmit={handleSubmit} aria-label="Backtest inputs">
      <div className="form-grid">
        <div className="field">
          <label htmlFor="stock1">Stock A</label>
          <input id="stock1" className="input input--ticker" value={params.stock1} onChange={(e) => onChange('stock1', e.target.value.toUpperCase())} autoComplete="off" spellCheck={false} maxLength={12} required />
        </div>
        <div className="field">
          <label htmlFor="stock2">Stock B</label>
          <input id="stock2" className="input input--ticker" value={params.stock2} onChange={(e) => onChange('stock2', e.target.value.toUpperCase())} autoComplete="off" spellCheck={false} maxLength={12} required />
        </div>
        <div className="field">
          <label htmlFor="start-date">Start date <span className="field__opt">optional</span></label>
          <input id="start-date" className="input" type="date" value={params.startDate} onChange={(e) => onChange('startDate', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="end-date">End date <span className="field__opt">optional</span></label>
          <input id="end-date" className="input" type="date" value={params.endDate} onChange={(e) => onChange('endDate', e.target.value)} />
        </div>
        <button type="submit" className="btn btn--primary form-grid__submit" disabled={isLoading}>
          {isLoading ? <><ButtonOrb state="solving" /> Running</> : 'Run backtest'}
        </button>
      </div>

      <button
        type="button"
        className="disclosure"
        onClick={() => setShowAdvanced((v) => !v)}
        aria-expanded={showAdvanced}
        aria-controls="pairs-advanced"
      >
        <Icon name="chevronRight" size={14} className="disclosure__chevron" />
        Advanced parameters
      </button>

      {showAdvanced && (
        <div id="pairs-advanced" className="form-grid form-grid--advanced">
          <div className="field">
            <label htmlFor="z-threshold">Entry z</label>
            <input id="z-threshold" className="input input--num" type="number" step="0.1" min="0.5" max="3.0" value={params.zThreshold} onChange={(e) => onChange('zThreshold', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="exit-z">Exit z</label>
            <input id="exit-z" className="input input--num" type="number" step="0.05" min="0" max="2.0" value={params.exitZ} onChange={(e) => onChange('exitZ', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="rolling-window">Rolling window <span className="field__opt">days</span></label>
            <input id="rolling-window" className="input input--num" type="number" step="5" min="10" max="252" value={params.rollingWindow} onChange={(e) => onChange('rollingWindow', e.target.value)} />
          </div>
        </div>
      )}
    </form>
  )
}
