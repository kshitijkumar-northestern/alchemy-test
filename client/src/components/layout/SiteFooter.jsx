import { Link } from 'react-router-dom'
import { BrandMark } from '../ui/BrandMark.jsx'

const COLUMNS = [
  {
    heading: 'Navigate',
    links: [
      { to: '/', label: 'Chat' },
      { to: '/analytics', label: 'Analytics' },
      { to: '/history', label: 'History' },
      { to: '/about', label: 'About' },
    ],
  },
  {
    heading: 'Tools',
    links: [
      { to: '/pairs', label: 'Pairs trading' },
      { to: '/financials', label: 'Financials' },
    ],
  },
]

/** Site footer in canvasui.dev's dark panel style, without its animated background. */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__top">
          <div className="site-footer__about">
            <Link to="/" className="brand site-footer__brand" aria-label="Alchemy home">
              <BrandMark size={20} />
              <span className="brand__name">Alchemy</span>
            </Link>
            <p className="site-footer__tagline">
              George Soros&apos;s reflexivity, applied to today&apos;s markets. Every answer shows its sources.
            </p>
          </div>

          <nav className="site-footer__columns" aria-label="Footer">
            {COLUMNS.map((col) => (
              <div key={col.heading} className="site-footer__column">
                <h2 className="site-footer__heading">{col.heading}</h2>
                <ul>
                  {col.links.map((link) => (
                    <li key={link.to}>
                      <Link to={link.to} className="site-footer__link">{link.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="site-footer__bottom">
          <p>© {new Date().getFullYear()} Alchemy.</p>
          <p>Educational only. Not investment advice.</p>
        </div>
      </div>
    </footer>
  )
}
