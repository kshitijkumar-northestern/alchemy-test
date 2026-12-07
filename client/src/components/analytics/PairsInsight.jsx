import ReactMarkdown from 'react-markdown'

/** Gemini's markdown interpretation of the backtest, labeled as AI generated. */
export function PairsInsight({ text }) {
  return (
    <section className="panel note-panel" aria-labelledby="pairs-note">
      <header className="panel__head">
        <h3 id="pairs-note" className="panel__title">Interpretation</h3>
        <span className="badge">AI generated</span>
      </header>
      <div className="prose">
        <ReactMarkdown>{text}</ReactMarkdown>
      </div>
      <p className="fine-print fine-print--left">Written by Gemini using Soros&apos;s reflexivity framework. Educational only.</p>
    </section>
  )
}
