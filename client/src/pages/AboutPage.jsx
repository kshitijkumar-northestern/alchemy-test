import { BrandMark } from '../components/ui/BrandMark.jsx'
import { Icon } from '../components/ui/Icon.jsx'

const STEPS = [
  {
    title: 'Retrieve',
    text: 'Your question is embedded with all-MiniLM-L6-v2 and matched against a curated Soros Q&A corpus by cosine similarity. The closest answers become context.',
  },
  {
    title: 'Use tools',
    text: 'When a question involves a ticker, Gemini can call live tools: market snapshot, financial ratios, a pairs backtest, position sizing, and a reflexivity score.',
  },
  {
    title: 'Answer',
    text: 'Gemini writes an educational answer from that context. The reply lists the tools it ran and the corpus entries it drew on, so you can check its work.',
  },
]

const FEATURES = [
  ['Chat', 'Retrieval over the Soros corpus with agentic tool calls'],
  ['Pairs trading', 'Engle–Granger cointegration test, OLS spread, and a mean-reversion backtest'],
  ['Financials', 'Live ratios scored against Soros-style checks, with full statements'],
  ['Model', 'Google Gemini with tool calls for live market data. If Gemini is out of quota or down, Gemma 3 answers locally through Ollama'],
]

const STACK = [
  ['Frontend', 'React 19, React Router, Recharts, webpack 5'],
  ['Backend', 'FastAPI, sentence-transformers, Gemini, yfinance, statsmodels'],
]

export function AboutPage() {
  return (
    <div className="page page--prose">
      <header className="about__head">
        <BrandMark size={32} className="about__mark" />
        <h2 className="page__title">About Alchemy</h2>
        <p className="page__lede">
          An educational assistant for George Soros&apos;s way of thinking about markets: reflexivity,
          boom and bust, and asymmetric risk. Named after <cite>The Alchemy of Finance</cite>.
        </p>
      </header>

      <section className="about__section" aria-labelledby="how">
        <h3 id="how" className="section-title">How it works</h3>
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="steps__item">
              <span className="steps__num">{String(i + 1).padStart(2, '0')}</span>
              <div>
                <h4 className="steps__title">{s.title}</h4>
                <p className="steps__text">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="about__section" aria-labelledby="inside">
        <h3 id="inside" className="section-title">What&apos;s inside</h3>
        <dl className="spec-list">
          {FEATURES.map(([term, desc]) => (
            <div key={term} className="spec-list__row">
              <dt>{term}</dt>
              <dd>{desc}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="about__section" aria-labelledby="stack">
        <h3 id="stack" className="section-title">Stack</h3>
        <dl className="spec-list spec-list--mono">
          {STACK.map(([term, desc]) => (
            <div key={term} className="spec-list__row">
              <dt>{term}</dt>
              <dd>{desc}</dd>
            </div>
          ))}
        </dl>
      </section>

      <aside className="note" aria-label="Disclaimer">
        <Icon name="info" size={16} className="note__icon" />
        <p>
          Nothing Alchemy produces is investment advice. It is not affiliated with or endorsed by
          George Soros. Do your own research and consult a qualified professional before investing.
        </p>
      </aside>
    </div>
  )
}
