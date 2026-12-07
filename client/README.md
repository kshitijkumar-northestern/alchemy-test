# Alchemy frontend

React 19 single-page app built with webpack 5 and Babel. Needs Node.js 22.18+, 24.11+, or
26+ (not 25), as the locked Babel 8, webpack-dev-server, and Vitest versions require; `.nvmrc`
pins 22.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on http://localhost:5173 with React Fast Refresh; proxies the API |
| `npm run build` | Production build to `dist/` (hashed assets, extracted CSS, no source maps) |
| `npm run preview` | Serves an optimized build on http://localhost:4173 (also proxies the API) |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (Vitest) for the formatting, API client, and analytics helpers |

## Talking to the API

The app calls the API with same-origin paths (`/api/...`). In development the dev server
forwards `/api` and `/health` to the backend, so the browser only ever talks to
http://localhost:5173 and no CORS setup is needed. If the backend is down, the app shows
its "server unreachable" state.

Two optional environment variables, read from the shell (webpack doesn't load `.env`
files; see `.env.example`):

| Variable | When | Default | Purpose |
|---|---|---|---|
| `BACKEND_URL` | `npm run dev` / `preview` | `http://localhost:8000` | Where the dev server proxies `/api` and `/health` |
| `API_BASE_URL` | `npm run build` | empty (same origin) | Origin baked into the bundle for API calls, e.g. `API_BASE_URL=https://api.example.com npm run build`. That backend must allow the site's origin in its CORS settings. |

In production, either serve the app and the API from the same origin (a reverse proxy
routing `/api` to the backend) or build with `API_BASE_URL`. If `/api` is misrouted and the
host answers with its own page (often `index.html`), the app reports a reply it couldn't
read rather than a generic error.

## Structure

- `src/styles/`: `theme.css` (design tokens for light and dark), `base.css` (reset, type, focus), and `app.css`, which imports the component partials in cascade order: `shared`, `layout`, `chat`, `composer`, `thread`, `page`, `analytics`, `history`, `about`, `command-palette`, then `responsive` (last, so its overrides win). Every rule uses tokens only.
- `src/components/layout/`: app shell, command palette, theme toggle
- `src/components/chat/`: message box, messages, thread, phone voice screen
- `src/components/analytics/`: the Pairs trading and Financials views (forms, summaries, charts, ratio groups, statement tables, loading skeleton)
- `src/components/charts/`: `ChartCard`, with a table view for every chart
- `src/components/ui/`: icons, brand mark, select, toast, stats
- `src/hooks/`: dictation, media queries, model choice, chart theme
- `src/lib/`: API client, formatting, pure data helpers for the analytics views (`pairs.js`, `financials.js`), theme store (`D` hotkey, reduced motion; `index.html` applies the saved theme before first paint)
- `src/pages/`: Chat, Analytics (lazy-loaded with Recharts; its Pairs and Financials pages own state and fetching), History, About

Tests sit next to the code they cover (`src/lib/*.test.js`). `vitest.config.js` pins the
locale and time zone so date and number formatting assert the same everywhere.
