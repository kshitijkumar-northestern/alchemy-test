# Alchemy

An educational RAG-powered chatbot for exploring George Soros's investment philosophy, macro strategy, and risk management principles.

Named after *The Alchemy of Finance*, Soros's 1987 book on reflexivity and markets.

## Project Structure

```
server/
├── app/
│   ├── main.py            # FastAPI app factory: middleware, routers, startup
│   ├── config.py          # all environment settings
│   ├── errors.py          # user-facing error codes and messages
│   ├── schemas.py         # request/response models
│   ├── security.py        # Arcis security middleware, adapted to this API
│   ├── api/               # routers: chat, pairs, financials, uploads, history, health
│   ├── services/          # gemini, local_llm (Ollama), prompts, knowledge_base, chat,
│   │                      # pairs, financials, uploads, history
│   ├── rag/               # retrieval over the Q&A corpus, ticker detection
│   ├── skills/            # tools Gemini can call: declarations, handlers, registry
│   ├── market/            # yfinance prices, statements, snapshot, pairs statistics and model
│   └── utils/             # JSON-safe numeric conversion
├── data/
│   ├── corpus/soros_qa.xlsx   # Q&A knowledge base
│   ├── history/           # saved chats (runtime, git-ignored)
│   └── uploads/           # uploaded files (runtime, git-ignored)
├── evals/
│   ├── retrieval/         # retrieval quality on golden questions (no LLM calls)
│   └── reference/         # end-to-end answer quality, RAG vs. plain Gemini
├── tests/                 # pytest suite; snapshots/ pins analysis outputs, fixtures/ holds recorded prices
├── pyproject.toml         # pytest and ruff configuration
├── requirements.txt
├── requirements-dev.txt   # + pytest, ruff
└── .env.example
client/
├── src/
│   ├── components/        # layout/, chat/, analytics/, charts/, ui/
│   ├── pages/             # Chat, Analytics (Pairs, Financials), History, About
│   ├── hooks/             # useDictation, useMediaQuery, useModelChoice, useChartTheme
│   ├── lib/               # api client, formatting, analytics helpers, theme store (+ *.test.js)
│   └── styles/            # theme.css (design tokens), base.css, app.css + partials
├── public/                # favicon, brand mark
├── webpack.config.js      # dev server proxies /api and /health to the backend
├── vitest.config.js
└── .env.example           # API_BASE_URL, BACKEND_URL
scripts/
├── start.sh               # start backend + frontend in the background
└── stop.sh                # stop both
```

## Quick Start

### Prerequisites

- Python 3.11+
- Node.js 22.18+, 24.11+, or 26+ (not 25); `client/.nvmrc` pins 22
- A Google Gemini API key

### Backend

```bash
cd server
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # then set GOOGLE_API_KEY (or GEMINI_API_KEY)
```

Start the server:

```bash
cd server
uvicorn app.main:app --reload
```

The API runs at `http://localhost:8000`. Verify with `GET /health`.

### Frontend

```bash
cd client
npm install
npm run dev
```

Opens at `http://localhost:5173` with hot reload. The dev server proxies `/api` and `/health` to the backend (`BACKEND_URL`, default `http://localhost:8000`), so the app calls the API on its own origin. For production, serve both from one origin or build with `API_BASE_URL`; see `client/README.md`. For a production build, run `npm run build` (output in `client/dist/`) or `npm run preview` to serve an optimized build on port 4173.

The UI follows the system light/dark setting; the sun/moon button in the top bar (or the `D` key) switches themes. Theme tokens live in `client/src/styles/theme.css`.

**Chat input extras**

- **Model menu.** Pick which Gemini model answers (list served by `GET /api/models`). Each model has its own free-tier quota, so switching is the quickest way past a "usage limit reached" error. The choice is remembered per browser.
- **Voice input.** The mic button dictates into the message box using the browser's speech recognition (Chrome, Edge, Safari; the button is hidden where it isn't supported, such as Firefox). The browser asks for microphone permission the first time. On phones, dictation opens a full-screen voice view.

### Start and stop both servers

Once the backend and frontend are set up, one command starts both in the background and waits until they respond:

```bash
scripts/start.sh   # backend on :8000, app on http://localhost:5173
scripts/stop.sh    # stops both
```

The scripts use a virtualenv at `server/.venv` or `.venv` if one exists. Logs and PID files go to `.run/` (git-ignored). `BACKEND_PORT` and `FRONTEND_PORT` change the ports; set the same values for `stop.sh`.

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `GOOGLE_API_KEY` / `GEMINI_API_KEY` | Yes | — | Gemini API key for LLM generation |
| `SOROS_QA_PATH` | No | `server/data/corpus/soros_qa.xlsx` | Path to Q&A corpus |
| `GEMINI_MODEL_NAME` | No | `models/gemini-3.8-flash` | Default Gemini model (also added to the model menu) |
| `GEMINI_TIMEOUT_S` | No | `60` | Overall deadline for Gemini's answer: every tool round, tool run, and retry of transient 503/500 errors |
| `FALLBACK_MODEL` | No | `gemma3:4b` | Local Ollama model that answers when Gemini can't; set to an empty string to disable |
| `OLLAMA_URL` | No | `http://localhost:11434` | Where Ollama is running |
| `FALLBACK_TIMEOUT_S` | No | `90` | Deadline for one local fallback answer. With the Gemini deadline it keeps a chat reply under the browser's 180 s limit |

## RAG Pipeline

The retrieval-augmented generation pipeline works in three stages:

1. **Retrieval** — User query is embedded with `all-MiniLM-L6-v2` and matched against the Q&A corpus via cosine similarity (top-5, threshold 0.40)
2. **Augmentation** — If a stock ticker is mentioned, real-time market data (price, moving averages, volatility) is fetched and appended as context
3. **Generation** — Retrieved context + user query is sent to Gemini for response generation (temp 0.4, max 4096 output tokens)

### Updating the Knowledge Base

The Q&A corpus lives at `server/data/corpus/soros_qa.xlsx` with columns (plural or lowercase headers such as `Questions` also work):

| Column | Required | Description |
|---|---|---|
| `Question` | Yes | The question text |
| `Answer` | Yes | The answer text |
| `Label` | No | Optional category label |

To add new knowledge:

1. Open `server/data/corpus/soros_qa.xlsx`
2. Add new rows with question-answer pairs
3. Restart the backend — embeddings regenerate automatically on startup

### File Upload (Runtime)

Users can upload CSV/XLSX files (max 10MB) through the chat UI. These files are used as conversation context for analysis — they are **not** added to the RAG corpus.

## Pairs Trading Model

The Pairs page and the chat's `run_pairs_backtest` tool run the professor's model from the assignment notebook, step for step (`server/app/market/pairs_model.py`), so they report the same numbers for the same window. Stock A (`ticker1` in chat) is y and stock B (`ticker2`) is X.

1. **Cointegration (optional).** Engle–Granger test, `statsmodels` `coint(y, X)` on raw closing prices; p < 0.05 reads as cointegrated. The checkbox on the form skips it.
2. **Spread.** One OLS of `y ~ const + X` over the whole window. The hedge ratio is its slope and the spread is its residual.
3. **Positions.** Short the spread (short y, long X) above mean + 1.2σ, long it below mean − 1.2σ, flat once it is within 0.1σ of the mean, otherwise hold. A position can flip straight from short to long.
4. **P&L.** `strategy_return = position.shift(1) * (ret_y − beta * ret_X)`: each day's return goes to the position held at the previous close. Cumulative P&L is `(1 + strategy_return).cumprod()`.

The reference result, GC=F (X) against BTC-USD (y) from 2025-01-01 to 2025-12-31, is a hedge ratio of 3.525853845458681 and a final return of −6.84%. `tests/test_pairs.py` pins it, along with rows of the notebook's daily table and its Gold vs Bitcoin cointegration test, on recorded Yahoo Finance prices (`tests/fixtures/gold_bitcoin_2025.csv`); `tests/test_skills.py` checks that the chat tool and the Pairs page agree on them.

Two properties of the model are worth knowing when reading results. The hedge ratio is fitted on price levels but applied to returns, so a large ratio levers the X leg: pairs with very different prices (BTC-USD against a stock, gold against silver) can show very large gains or losses, and a single day can lose more than the whole portfolio. The mean, σ, and hedge ratio are fitted on the whole window, so the backtest is in-sample.

## API Endpoints

### Chat & RAG

| Endpoint | Method | Description |
|---|---|---|
| `POST /api/rag` | POST | Query the RAG pipeline. Body: `{ "message": "...", "file_context": "...", "mode": "charts\|research\|analytics", "model": "models/..." }`. `model` must be one of `/api/models`; otherwise the default is used |
| `GET /api/models` | GET | Gemini models offered in the chat's model menu, plus the default |
| `POST /api/upload` | POST | Upload CSV/XLSX file for analysis (multipart/form-data) |

### Financial Analysis

| Endpoint | Method | Description |
|---|---|---|
| `GET /api/financials/{symbol}` | GET | Financial statements, risk ratios, and diagnostics |
| `POST /api/pairs` | POST | Pairs trading backtest (see [Pairs Trading Model](#pairs-trading-model)). Body: `{ "stock1": "BTC-USD", "stock2": "GC=F", "start_date": "2025-01-01", "end_date": "2025-12-31", "run_cointegration": true }`. `stock1` is y and `stock2` is X. Either date is optional: the end defaults to today (and never passes it), the start to 365 days before the end |

### Chat History

| Endpoint | Method | Description |
|---|---|---|
| `GET /api/history` | GET | List all saved conversations |
| `GET /api/history/{id}` | GET | Retrieve a specific conversation |
| `POST /api/history` | POST | Save/update a conversation |
| `DELETE /api/history/{id}` | DELETE | Delete a conversation |

### Local fallback (Gemma via Ollama)

If Gemini can't answer a chat message (quota used up, overloaded, timed out, or not configured), the backend asks a local model through [Ollama](https://ollama.com) instead, using the same retrieved Soros Q&A context and conversation history. The reply carries `answered_by` and `fallback_reason`, and the UI notes that the local model answered. The local model has no tool calling, so live market tools are off for those replies. If Ollama isn't running, the original Gemini error is returned.

```bash
ollama pull gemma3:4b   # once, ~3.3 GB
ollama serve            # if it isn't already running
```

### Errors

Gemini failures return a short, user-facing message with a stable code instead of the raw provider error (details go to the server log):

```json
{ "detail": { "code": "rate_limited", "message": "Alchemy has reached its Gemini usage limit. Try again in about 4 hours.", "retryAfter": 12714 } }
```

| Code | Status | When |
|---|---|---|
| `rate_limited` | 429 | Free-tier quota for the model is used up (`Retry-After` header set) |
| `model_busy` | 503 | Gemini is overloaded; transient errors were already retried until `GEMINI_TIMEOUT_S` |
| `timeout` | 504 | No answer within `GEMINI_TIMEOUT_S` |
| `not_configured` | 503 | Missing or rejected API key, or an unavailable model |
| `generation_failed` | 500 | Anything else |

### Health

| Endpoint | Method | Description |
|---|---|---|
| `GET /health` | GET | Server status and RAG availability |

## Skill System (Agentic Tool Calling)

The chatbot runs an agentic tool-calling loop: Gemini decides which skills to invoke based on the user's question, executes them, and synthesizes the results into its response. Invoked skills appear as badges above the reply in the UI.

| Skill | Trigger | Description |
|---|---|---|
| `get_market_snapshot` | Questions about price / technicals | Live price, 20/50-day MA, volatility via yfinance |
| `analyze_financials` | Questions about fundamentals | Gross margin, net margin, D/E ratio evaluated against Soros criteria |
| `run_pairs_backtest` | Questions about two stocks together | The Pairs page's model (see [Pairs Trading Model](#pairs-trading-model)): cointegration, hedge ratio, z-score, current position, and backtest return; optional `start_date`/`end_date` |
| `calculate_position_size` | Questions about how much to invest | Kelly criterion sizing with Soros-style asymmetric risk management |
| `assess_reflexivity` | Questions about over/undervaluation | Reflexivity score (0–100) based on momentum vs. earnings divergence |

Skills live in `server/app/skills/`: `declarations.py` is what Gemini sees (JSON Schema parameters), `analysis.py` holds the handlers, and `registry.py` maps one to the other. Handlers never raise; failures come back as `{"error": ...}` so the model can explain them. The loop runs up to 3 rounds of tool calls; the request after the last round disables tool calling, so Gemini has to answer in text. Only skills that ran without an error are reported as used.

## Query Modes

The `/api/rag` endpoint supports optional `mode` parameter:

- **`charts`** — Focuses on technical analysis, price action, moving averages
- **`research`** — Deep multi-angle analysis with historical parallels
- **`analytics`** — Quantitative metrics, ratios, statistical patterns

## Tech Stack

**Backend:** FastAPI, Uvicorn, Gemini API (`google-genai` SDK), sentence-transformers, yfinance, pandas, statsmodels, Arcis

**Frontend:** React 19, webpack 5 + Babel, React Router, react-markdown, Recharts, Geist

## Data Directories

| Directory | Purpose |
|---|---|
| `server/data/corpus/` | Q&A corpus |
| `server/data/history/` | Saved chat conversations (JSON) |
| `server/data/uploads/` | User-uploaded files |

## Security

`app/security.py` wraps the [Arcis](https://pypi.org/project/arcis/) middleware (input sanitization, rate limiting, bot detection, mass-assignment blocking, security headers) with three adjustments this API needs:

- **`role` is allowed.** Chat history messages carry `role: "user" | "assistant"`, which Arcis would otherwise block as a mass-assignment field. Pydantic schemas validate it instead (`HistoryMessage` for chat requests, `SavedMessage` for saved chats).
- **Multipart uploads bypass body parsing.** Arcis reads multipart bodies with `request.form()`, which consumes the stream before FastAPI sees the file. The content type is hidden from Arcis and restored before routing; uploads are validated by type and size in `api/uploads.py`.
- **Every JSON content type is screened.** Arcis only scans bodies whose content type contains the exact text `application/json`, while FastAPI parses any `application/json` (in any case) or `application/*+json` body. Those content types are rewritten to `application/json`, so a header variant can't skip the scan.

Arcis's bot detection rejects headless-browser user agents, so scripted clients (tests, Puppeteer) must send a normal browser `User-Agent`.

## Development

Run from `server/`:

```bash
pip install -r requirements-dev.txt
pytest                      # full suite (the first run downloads the embedding model)
pytest -m "not slow"        # skip the tests that load the embedding model
ruff check . && ruff format --check .
```

Tests never call Gemini, Ollama, or Yahoo Finance: they use a fake Gemini client built from real `google-genai` response types, and deterministic stand-ins for `yfinance` (synthetic prices, plus real 2025 GC=F and BTC-USD prices recorded in `tests/fixtures/`). Analysis outputs (pairs backtest, financial ratios, every skill) are pinned as JSON in `tests/snapshots/`; after an intended change, refresh them with `UPDATE_SNAPSHOTS=1 pytest` and review the diff.

From `client/`: `npm run lint`, `npm test` (Vitest), and `npm run build`. CI (`.github/workflows/ci.yml`) runs all of these on pushes to `main` and on pull requests.

## Evaluation

Run from `server/`:

```bash
python -m evals.retrieval.evaluate          # retrieval quality, no API calls
python -m evals.reference.evaluate --n 30   # answer quality vs. plain Gemini (uses the API)
```

See `server/evals/README.md` for the metrics.

## Disclaimer

This is an educational tool. Nothing produced by this system is investment advice. Always do your own research and consult qualified financial professionals before making investment decisions.
