import { ButtonOrb } from '../ui/Stat.jsx'

/** Ticker lookup. The page owns the symbol; input is uppercased as typed. */
export function FinancialsForm({ symbol, onSymbolChange, onSubmit, isLoading }) {
  const handleSubmit = (e) => {
    e.preventDefault()
    onSubmit()
  }

  return (
    <form className="panel form-panel" onSubmit={handleSubmit} aria-label="Ticker lookup">
      <div className="form-grid form-grid--lookup">
        <div className="field">
          <label htmlFor="symbol">Ticker</label>
          <input
            id="symbol" className="input input--ticker" value={symbol}
            onChange={(e) => onSymbolChange(e.target.value.toUpperCase())}
            placeholder="AAPL, MSFT, NVDA" autoComplete="off" spellCheck={false} maxLength={12} required
          />
        </div>
        <button type="submit" className="btn btn--primary form-grid__submit" disabled={isLoading}>
          {isLoading ? <><ButtonOrb state="searching" /> Loading</> : 'Get financials'}
        </button>
      </div>
    </form>
  )
}
