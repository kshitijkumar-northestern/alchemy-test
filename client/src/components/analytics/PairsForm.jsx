import { ButtonOrb } from '../ui/Stat.jsx'

/** Backtest inputs. The page owns the values; onChange(key, value) updates one of them. */
export function PairsForm({ params, onChange, onSubmit, isLoading }) {
  const handleSubmit = (e) => {
    e.preventDefault()
    onSubmit()
  }

  return (
    <form className="panel form-panel" onSubmit={handleSubmit} aria-label="Backtest inputs">
      <div className="form-grid">
        <div className="field">
          <label htmlFor="stock1">Stock A <span className="field__opt">y</span></label>
          <input id="stock1" className="input input--ticker" value={params.stock1} onChange={(e) => onChange('stock1', e.target.value.toUpperCase())} autoComplete="off" spellCheck={false} maxLength={12} required />
        </div>
        <div className="field">
          <label htmlFor="stock2">Stock B <span className="field__opt">X, the hedge</span></label>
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

      <label className="check">
        <input type="checkbox" checked={params.runCointegration} onChange={(e) => onChange('runCointegration', e.target.checked)} />
        Run the Engle–Granger cointegration test
      </label>
    </form>
  )
}
