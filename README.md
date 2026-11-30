# Plunderer's Port

Updated November 29, 2026. Current application: `paper-trading-refinement` at `a7e31e498b704fe78a75edea1e03afd2187212dc`, published to [the project repository](https://github.com/Vinnyfio04/plunderers-port-app). This documentation refresh changes no application behavior.

Plunderer's Port is a local Vue/FastAPI market workstation for viewing AAPL candles, configuring indicators, exploring an SMA crossover strategy, practicing manual trades, testing the strategy on saved history and asking an advisory assistant about chart snapshots.

## Current status

- AAPL Live/History supports 1m, 5m, 15m, 1h and 1d charts with candlesticks, nullable volume, UTC dates, source/age/completion, market-session status and independent upstream/local-socket states. Live mode can show cached data; it does not promise a fresh quote.
- All nine Workspace sections start collapsed on refresh: Watchlist, Indicators, SMA Strategy, Assistant Chat, Decision Analysis, Paper Trading, Backtesting, Inspect a candle and Feed status. Click a heading to open it. Tools remain in Workspace; the chart is last in the main column, and mobile tools precede the chart.
- Saved SMA and rolling-price-range indicators support create, update and Delete. Deleting an applied SMA clears the affected strategy pair and markers. Other indicators and historical assessments/backtests remain intact. EMA, MACD and RSI are not implemented.
- The strategy preview uses two explicitly selected SMAs and private page-account cash/holdings. It suggests buy/close/hold/wait without submitting an order.
- Manual paper trading starts at **$100,000** in page memory. One Shares field and Buy/Sell buttons update cash, holdings, transactions and the chart's average-entry line. Refresh resets this account; no manual account state is persisted.
- Backtests run independently against frozen saved data and persist their settings, trades, decisions and account performance. They survive reload/restart and can be rerun from saved inputs.
- Backend SDK chat explains rules, assesses an exact chart snapshot and compares it with an earlier assessment of the same ticker/mode in the same conversation. Tools and returned results are expandable. **New chat** starts separate memory. AI assessments use a disclosed hypothetical flat $100,000 reference, not the private paper account. No assistant tool places trades.
- Local checks and the [hosted push workflow for this commit](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/44980418264) passed. Hosted success was verified November 29; the run completed November 21, 10:26 p.m. America/New_York. No fresh test run is implied by this documentation date.

An actual regular-session Yahoo message has not yet been traced through source receipt, SQLite, backend candle, WebSocket and visible chart. Real two-way microphone/speaker operation also remains unverified. These limits and the separate synthetic/cached-history/model evidence are recorded in [Part 4.1 acceptance](docs/assignment_instructions.md) and [verification](docs/verification.md). No live brokerage execution is enabled.

## Environment and dependencies

Rechecked November 29: Windows 11 (10.0.26200), PowerShell 7.6.9, Python 3.13.17, Node 25.7.0 and npm 11.10.1. The backend interpreter is:

`C:\Users\Owner\AppData\Local\Programs\Python\Python313\python.exe`

Use that existing installation. The plain `python` alias was previously nonworking; do not rely on it without checking. Do not create a new environment or reinstall packages by default. Follow [AGENTS.md](AGENTS.md) CHECK/TAKE ACTION/VERIFY and obtain approval before an installation or manifest/lockfile change.

Backend pins in [requirements.txt](backend/requirements.txt): FastAPI 0.162.3, Uvicorn 0.54.0, yfinance 1.8.0, exchange-calendars 4.13.2, openai 3.52.0 and openai-agents 0.24.0. Installed distributions match those pins; pip check reports no broken requirements. [Frontend package.json](frontend/package.json) and [the lockfile](frontend/package-lock.json) pin Vue 3.5.45, Vite 8.3.7 and Lightweight Charts 5.2.1. Installed Chrome/Edge is used by the offline browser harness. CI uses Python 3.13 and Node 24 in its own Windows runner.

## Setup and run instructions

### Start the backend

From the project root, after checking that another backend is not already using the database/port:

```powershell
& 'C:\Users\Owner\AppData\Local\Programs\Python\Python313\python.exe' -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Run **one worker**. The backend owns collection and the database process lock; browser tabs share it. Initialization/migration happens at startup through `backend/database.py`. Do not delete or recreate the database to start the application.

### Start the frontend

In another terminal, from the project root:

```powershell
Set-Location frontend
npm run dev
```

Open http://127.0.0.1:5173/. Vite proxies `/api` and `/ws` to FastAPI on port 8000. Health: http://127.0.0.1:8000/api/health. Interactive API schema: http://127.0.0.1:8000/docs. These addresses are configured endpoints, not a claim that services are currently running. Stop each service with Ctrl+C in its owning terminal.

These startup commands passed in prior implementation checks and remain unchanged. This documentation-only refresh requires no restart and did not launch production services. No new install command is needed in the existing environment.

### Optional assistant and voice configuration

Set `OPENAI_API_KEY` privately in the **backend** environment before startup and restart that backend after changing configuration. The plain Uvicorn command does not automatically load the ignored root `.env`; load any existing private values locally without printing them. Never use a frontend `VITE_*` variable for a provider key. Keys, `.env`, logs, databases and captured decision images remain ignored.

Chat uses `CHAT_MODEL` (default `gpt-6-luna`) and optional `CHAT_BASE_URL`, falling back to `OPENAI_BASE_URL` or the normal provider endpoint. Image assessment uses the implemented analyst/reviewer request contract with model `gpt-6-luna` and `DECISION_TIMEOUT_SECONDS` (30 seconds per role by default). Optional voice exchanges WebRTC SDP through `/api/voice-sessions`, uses `gpt-live-1`, and discusses a selected saved decision/archived outcome. It cannot access private page-account state. Hardware/provider compatibility must be demonstrated before claiming working two-way voice.

## Market data, history and storage

The central production store is `backend/data/market.db`; `MARKET_DATABASE` selects a **separate fixture store** for tests. Additive migrations currently reach schema 5. Preserve the legacy recovery copy `backend/data/market-observations.sqlite3` and all existing account/decision IDs. Normal operation retains raw observations/receipts, current candles/revisions, Yahoo import metadata, indicator configurations, saved assessment records/captures and saved backtests. The manual paper account and chat conversation state are not persistent archives.

The backend-owned collector records messages independently of browser tabs. Current candle queries and tick updates are indexed/bounded rather than full-history rebuilds. Exact repeats retain receipt audit without changing effective candles; corrections/late observations update affected values. Completed Yahoo bars replace corresponding OHLCV, rather than adding provider volume to observed deltas. Unknown volume stays null. [Architecture](docs/design-pipeline.md) explains these boundaries.

The UI initially loads 500 bars and serially prefetches bounded local windows for the other intervals. One chart is reused; the Live cache holds at most ten recent symbol/interval entries, 500 bars each. HTTP pages cap at 2,000; the chart retains up to 5,000 intraday or 6,000 daily bars. The configured horizons are 7 calendar days (1m), 60 days (5m/15m), 730 days (1h) and maximum available daily history. Provider responses can be shorter or unavailable; cached data remains visible. See [history ranges](docs/history-windows.md).

`GET /api/history?symbol=AAPL&timeframe=5m&limit=500` returns six-field candles (`timestamp, open, high, low, close, volume`) with separate completion/coverage/source/session metadata and cursors. Optional timezone-aware `as_of`, `before` and `start` support availability/range queries. `/ws/candles` carries changed current candles and feed/socket status with matching symbol/interval and resume cursors. `/api/replay/selections` and `/ws/replay` reconstruct recorded arrivals in receipt order. Replay is read only and disconnected from live trading; it cannot mutate the archived paper ledger.

`MARKET_CANDLE_FILE` is an explicit CSV development fixture, never the normal default or live evidence. The smoke harness handles `MARKET_LIVE_FEED=0`, test providers and its own temporary database/services; normal startup should not inherit fixture flags or database overrides.

## Indicators and SMA strategy

Open **Indicators**, choose a type/name/window and add it. Update changes the saved window; Delete removes the configuration and its live line. Names are unique per ticker/interval without regard to case. SMA windows are 1–10,000 completed candles. In **SMA Strategy**, choose a saved fast/slow SMA pair with fast shorter than slow, enter whole shares and apply the preview. A third SMA does not replace the chosen pair.

An upward crossover is previous fast-minus-slow <= 0 followed by > 0; downward is >= 0 followed by < 0. Null/unready values break comparison. Unfinished or explicitly incomplete candles do not enter SMA windows. Shared Python calculations feed chart lines, preview, frozen assessments and backtests. Preview buys only while flat with enough private page cash, closes a holding on a downward crossover, and otherwise holds/waits. It does not reconstruct a historical account when you inspect an old candle and never executes a trade. [Strategy guide](docs/strategy-workstation.md) covers arithmetic, causal execution and limits.

## Page-only paper trading

Open **Paper Trading**, enter positive whole shares and click Buy or Sell. Immediate simulated fills use the backend's latest available 1m close for the current ticker, independent of the hovered/selected candle and chart interval. Source, UTC bar-start time and cached/stale status are displayed; a stale cached close is allowed and is not a broker bid/ask guarantee. Missing prices disable execution. Overspending, overselling and invalid quantities are rejected.

Cash available, holdings, transaction rows and the purple Avg entry line/right-axis label update from the same result. Multiple purchases combine weighted cost basis; a full sale removes the line. Refresh resets everything to $100,000 and flat holdings. Old SQL records remain an archive: GET `/api/paper-account` is read only, while stored-account order/automation/fixture write routes return 410. See [manual paper trading](docs/paper-trading.md) for cent rounding, request failures and privacy.

## Backtesting backend (step 4)

Backtesting is separate from manual trading. The UI starts a draft at $1,000; the API defaults to $10,000 only when `starting_cash` is omitted. Neither changes the manual page account's $100,000 initial cash.

```json
{
  "request_id": "example-sma-run-1",
  "symbol": "AAPL",
  "timeframe": "1m",
  "data_mode": "historical_bars",
  "start": "2026-11-09T14:30:00Z",
  "end": "2026-11-09T21:00:00Z",
  "fast_window": 5,
  "slow_window": 20,
  "quantity": 1,
  "starting_cash": 1000
}
```

POST this to `/api/backtests` only when the selected historical range is stored; dates above are a request example, not a claim that a fresh install contains that data. GET `/api/backtests` lists results; GET `/api/backtests/{run_id}` and `/dataset` return saved results/frozen inputs. POST `/api/backtests/{run_id}/rerun` with a new `request_id` reruns the saved dataset. Identical request IDs/payloads are idempotent; changed payloads/busy runners return 409, invalid data 422, missing runs 404.

### Backtesting workspace

Open Backtesting or its toolbar button. **Use loaded chart range** copies the loaded ticker/interval/range and applied pair into the draft; it does not silently run. Review settings, choose fixed-vintage historical bars or recorded availability (1m only), then run. Inspect cash, equity, holdings, P&L, return, trades, pending/rejected orders, curve and paginated audit rows. Saved results remain labeled independently of later chart/form changes and survive reload/restart. Backtests do not download data or call a model. Results test historical rules under stated assumptions and do not establish future profitability.

## Assistant Chat and frozen chart analysis

POST `/api/chat` runs the backend SDK conversation. POST `/api/decision-snapshots` freezes validated chart evidence, POST `/api/decisions` runs/saves the analyst/reviewer assessment, GET `/api/saved-decisions` lists saved summaries, and GET `/api/decisions/{decision_id}/capture` retrieves a saved image. These routes provide decision support and have no path to manual order execution.

A message freezes up to 200 completed candles and captures the matching chart PNG. A rule question calls only the rule tool; an unclear “Should I wait?” asks whether to explain the rule or assess the chart. An explicit assessment calls the existing analyst/reviewer pipeline. Chat, expandable tool record and Decision Analysis share the returned ticker, chart time, choice and optional probability; that probability is a model output, not calibrated expected profit. Context/version guards reject stale chat replies for changed charts/indicators/conversations.

The private page account is excluded from saved assessment JSON and assistant context; its entry line is hidden during capture. Assessments disclose a hypothetical flat $100,000 reference. This differs from the SMA preview's actual page account. Saved snapshots and images remain frozen even after indicators are deleted. A review/eligibility result never enables an order route.

Conversation memory is backend-process local: 64 recent conversations, six message pairs and eight ticker/mode assessment slots. Comparison receives the latest earlier full assessment result for the same ticker and Live/Replay mode; absent history is stated. New chat, page reload or backend restart starts without that conversation's prior page memory. Saved decisions are still independently persistent. Voice is an optional read-only interface to selected saved records, not a live paper-account assistant.

## Verify the connection

From the project root:

```powershell
& 'C:\Users\Owner\AppData\Local\Programs\Python\Python313\python.exe' -m pip check
node scripts/smoke-test.mjs
```

The complete offline SmokeTest starts/stops its own FastAPI, Vite, installed Chrome/Edge, test provider and disposable SQLite. It exercises real UI operations and compares results with the backend/database. Fixtures are explicitly synthetic; no production-account operation, real model key or Yahoo connection is needed.

```powershell
node scripts/check-project.mjs
```

The complete local/CI runner has **13 groups**: pip integrity; SMA reference/batch/incremental; stateless paper session; page-state isolation; shared accounting; backtest/API; SDK memory; frontend strategy policy; production build; full browser; focused strategy; focused chat; focused comparison. `--core-only` selects nine groups and `--browser-only` four. Logs/summary and CI evidence stay under ignored `backend/data/check-runs/`; `SMOKE_EVIDENCE_DIR` redirects standalone browser artifacts. The full SmokeTest includes indicator deletion and collapsed-on-refresh tests.

Focused browser options are `--layout-only`, `--paper-only`, `--backtests-only`, `--strategy-only`, `--chat-only`, `--chat-comparison-only`, `--decisions-only`, `--intervals-only` and `--history-only`. Optional `--live-model` with decisions-only is a separately authorized real model test with a privately loaded key; normal tests use doubles. Build: `npm run build` from frontend. See [verification](docs/verification.md) for the commands actually run and dated failures/passes.

[GitHub Actions](.github/workflows/smoke-test.yml) runs the same complete command on pushes, PRs and manual dispatch, retaining artifacts for seven days. [Run 44980418264](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/44980418264) for a7e31e4 passed its check and artifact-upload steps. Historical notes saying CI was unverified describe the earlier pre-push state.

## Folder map

- `backend/main.py`: FastAPI composition/routes, startup/shutdown and write coordination.
- `backend/database.py`, `market_store.py`, `candle_store.py`, `live_candles.py`: central database, audit/current candles and backend collector.
- `backend/yahoo_history.py`, `daily_history.py`, `interval_history.py`, `recorded_history.py`, `replay_session.py`: saved/provider history, bounded queries and receipt-order Replay.
- `backend/indicators.py`, `sma_engine.py`, `accounting.py`, `paper_session.py`: indicator configuration/calculation and stateless manual accounting. `paper_trading.py` retains the legacy ledger class for archives/regression checks.
- `backend/simulation_account.py`, `backtesting.py`, `backtest_store.py`: isolated historical simulation and immutable run storage.
- `backend/decisions.py`, `chat_agent.py`, `voice.py`: saved assessments, advisory SDK conversations and optional saved-record voice.
- `frontend/src/main.js`, `chartAdapter.js`, `historyCache.js`, `smaStrategy.js`, `paperSession.js`, `BacktestPanel.js`, `style.css`: UI/chart, bounded cache, page-only state and backtest workspace.
- `scripts/`: dependency-free CLI/browser checks using the installed runtimes.
- `docs/`, `handoffs/`, `prompts/`, `report.md`: [documentation index](docs/README.md), current handoff, numbered prompt history and student report.

The historical [continuous-market plan](docs/continuous-market-plan.md) and [prompt archive](prompts/README.md) retain earlier designs; current operations are described here and in the linked guides.
