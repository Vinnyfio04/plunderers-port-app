# Plunderer's Port

The AI-assisted interaction feature and latest Workspace changes are integrated into `main` as of December 5. Chat and Live voice share bounded workstation/Strategy context; Chat uses the themed compact composer, SMA strategy sits below the moving averages, Paper trading bot has its own Indicators tab, and Backtesting is under Market details. See the [AI interaction guide](docs/ai-assisted-interaction.md) for context, required modalities and the real two-way API test evidence.

The Decision API paper bot is implemented. Explicit **Start paper bot** in Indicators → Paper trading bot automatically assesses new completed candles and applies checked simulated fills to the persistent Strategy account. The open dashboard supplies chart captures; the backend owns all checks and account changes. Ordinary chart/chat assessments remain advisory. See the [paper bot guide](docs/paper-bot.md) for Start/Stop, account separation, fill rules and a deterministic offline demonstration.

The final bot source passed all 17 project check groups, including the complete offline browser SmokeTest and focused strategy/chat/comparison regressions. The bot's 21-case API checks and native SQLite browser evidence cover successful fills, skipped actions, ownership races and persistence. Earlier failures and corrections remain in [verification](docs/verification.md). These are isolated constructed market/model checks; actual regular-session Yahoo and real-model bot execution are separate evidence.

Feature 1 and the SMA preset grid are implemented on `main`, merged from `codex/decision-api` on December 4 after student approval. December 4 corrections add explicit SMA setup/readiness and consistent SQLite/browser evidence fingerprints. Authentication and real-model browser verification passed using a separate SQLite backup of recorded project history; an unsupported model proposal was correctly blocked and explained. [Decision API contract](docs/decision-api.md) documents the separate Strategy paper account and advisory-only assessment workflow.

Approved Workspace Draft A is also implemented: five horizontal icon menus and a right-side desktop panel, with grouped tools and responsive mobile behavior. During that Workspace change, all ten core/build and four browser groups passed after the recorded test correction. The later chart-scaling update restores automatic price fitting and adds Fit chart/Auto price recovery; its checks and recorded retries are documented separately. Existing functions and state/persistence rules are retained. All 15 current check groups passed after the chart-loading repair. See the [Workspace guide](docs/workspace.md) and [verification log](docs/verification.md).

Plunderer's Port is a local Vue/FastAPI market workstation for viewing AAPL candles, configuring indicators, exploring an SMA crossover strategy, practicing manual trades, testing the strategy on saved history and asking an advisory assistant about chart snapshots.

The December 4 chart-loading repair handles a clean Yahoo socket close without freezing FastAPI. The existing backend supervisor owns reconnects; cached SQLite candles remain available when the market is closed. The actual running app passed chart painting, timeframe switching, reload and SQLite/API/UI comparisons. See the dated verification entry for regression results.

## Current status

- AAPL Live/History supports 1m, 5m, 15m, 1h and 1d charts with candlesticks, nullable volume, UTC dates, source/age/completion, market-session status and independent upstream/local-socket states. Live mode can show cached data; it does not promise a fresh quote.
- Chart prices automatically fit the visible candles. Scroll/pinch zooms; Shift+scroll pans horizontally. Drag the price axis to scale manually. **Auto price** restores automatic fitting; **Fit chart** shows all loaded bars and resets price fitting, including on mobile. These controls change the view without placing a trade or changing data.
- The chart title shows red **Market Closed** or green **Market Open** using the backend exchange-session status. Full latest-candle, session/next-open and history-loading notices are in **Market details → Feed status**. The session label does not imply fresh quotes.
- Workspace uses five horizontal icon menus: **Watchlist**, **Indicators**, **Paper trading**, **Market details** and **Chat**. One right-side desktop panel opens at a time; closing it expands the chart. Indicators groups setup/selected values, SMA strategy, Decision analysis and Paper trading bot. Market details groups candle inspection, feed status and Backtesting; Chat includes the existing saved-decision voice controls. Mobile panels open below the icon row. Menus start closed on refresh; switching menus preserves drafts/results and the chart view. [Workspace guide](docs/workspace.md).
- Tool descriptions and button instructions are behind small **ⓘ** buttons beside feature headings. Click/Enter to read; Escape or an outside click closes the information. Live state, errors, source/account values and decision results stay visible. Related inputs/actions are grouped for desktop and mobile.
- Indicator setup contains a five-column grid of SMA windows 10–200 in steps of 10, followed by the SMA crossover strategy controls and preview. Click any buttons to add those averages; click a selected button again to remove it. Any number can be selected, with selections saved per chart interval. Removing an applied SMA clears the affected strategy pair and markers. Strategy has no separate tab; Decision analysis and Paper trading bot remain separate. Backtesting is under Market details. Historical assessments/backtests and legacy saved configurations remain intact. EMA, MACD and RSI are not implemented.
- The strategy preview uses two explicitly selected SMAs and private page-account cash/holdings. It suggests buy/close/hold/wait without submitting an order.
- Manual paper trading starts at **$100,000** in page memory. One Shares field and Buy/Sell buttons update cash, holdings, transactions and the chart's average-entry line. Refresh resets this account; no manual account state is persisted.
- The optional paper bot uses the separate persistent Strategy account, selected SMA pair/size, analyst/reviewer/Python checks and fresh source receipts. It displays filled/skipped/rejected/no-order outcomes and resulting account/P&L. It starts only explicitly, stops on reset/settings changes, and never resumes itself after restart.
- Backtests run independently against frozen saved data and persist their settings, trades, decisions and account performance. They survive reload/restart and can be rerun from saved inputs.
- Chat uses approved layout A in the existing pirate theme: a rounded parchment composer with microphone, **?** suggestions and Send icons. Microphone opens Live voice options before Start; **?** fills an editable draft. The compose icon in the header starts **New chat**. Backend SDK chat explains workstation facts/rules, assesses an exact chart snapshot and compares it with an earlier assessment of the same ticker/mode in the same conversation. Tools/results stay expandable. AI assessments use the separate Strategy paper account; no assistant tool places trades. See the [Workspace guide](docs/workspace.md).
- Historical published application `a7e31e4` passed local checks and the [hosted push workflow](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/44980418264). Hosted success was verified November 29; the run completed November 21, 10:26 p.m. America/New_York. No fresh test run is implied by this documentation date.

An actual regular-session Yahoo message has not yet been traced through source receipt, SQLite, backend candle, WebSocket and visible chart. The real two-way Live API test passed December 5 using synthetic spoken input, actual received audio and captions; physical microphone/speaker behavior remains unverified. These limits and the separate synthetic/cached-history/model evidence are recorded in [Part 4.1 acceptance](docs/assignment_instructions.md) and [verification](docs/verification.md). No live brokerage execution is enabled.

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

### Assistant and live speech configuration

Set `OPENAI_API_KEY` privately in the **backend** environment before startup and restart that backend after changing configuration. The plain Uvicorn command does not automatically load the ignored root `.env`; load any existing private values locally without printing them. Never use a frontend `VITE_*` variable for a provider key. Keys, `.env`, logs, databases and captured decision images remain ignored. With a current key saved privately in the ignored root `.env`, the existing Node runtime can load it for the bounded check: `node --env-file=.env scripts/smoke-test.mjs --decisions-only --live-model`. This performs one actual analyst/reviewer assessment on an isolated synthetic-data fixture; it does not trade or prove Yahoo live streaming.

Chat uses `CHAT_MODEL` (default `gpt-6-luna`) and optional `CHAT_BASE_URL`, falling back to `OPENAI_BASE_URL` or the normal provider endpoint. Image assessment uses the implemented analyst/reviewer request contract with model `gpt-6-luna` and `DECISION_TIMEOUT_SECONDS` (30 seconds per role by default). Live voice exchanges WebRTC SDP through `/api/voice-sessions`, using `VOICE_MODEL` (default `gpt-live-1`) and optional `VOICE_BASE_URL`, falling back to `OPENAI_BASE_URL` or the standard endpoint. It receives read-only workstation facts, current Strategy activity and an optional historical saved decision. Credentials stay backend-only. Chat, chart vision and two-way Live API speech are required for the AI-assisted-interaction assignment. See [AI interaction](docs/ai-assisted-interaction.md) for context, controls and verification.

## Market data, history and storage

The central production store is `backend/data/market.db`; `MARKET_DATABASE` selects a **separate fixture store** for tests. Additive migrations currently reach schema 7. Preserve the legacy recovery copy `backend/data/market-observations.sqlite3` and all existing account/decision IDs. Normal operation retains raw observations/receipts, current candles/revisions, Yahoo import metadata, indicator configurations, saved assessment records/captures, Strategy bot outcomes/performance and saved backtests. The manual paper account and chat conversation state are not persistent archives.

The backend-owned collector records messages independently of browser tabs. Current candle queries and tick updates are indexed/bounded rather than full-history rebuilds. Exact repeats retain receipt audit without changing effective candles; corrections/late observations update affected values. Completed Yahoo bars replace corresponding OHLCV, rather than adding provider volume to observed deltas. Unknown volume stays null. [Architecture](docs/design-pipeline.md) explains these boundaries.

The UI initially loads 500 bars and serially prefetches bounded local windows for the other intervals. One chart is reused; the Live cache holds at most ten recent symbol/interval entries, 500 bars each. HTTP pages cap at 2,000; the chart retains up to 5,000 intraday or 6,000 daily bars. The configured horizons are 7 calendar days (1m), 60 days (5m/15m), 730 days (1h) and maximum available daily history. Provider responses can be shorter or unavailable; cached data remains visible. See [history ranges](docs/history-windows.md).

`GET /api/history?symbol=AAPL&timeframe=5m&limit=500` returns six-field candles (`timestamp, open, high, low, close, volume`) with separate completion/coverage/source/session metadata and cursors. Optional timezone-aware `as_of`, `before` and `start` support availability/range queries. `/ws/candles` carries changed current candles and feed/socket status with matching symbol/interval and resume cursors. `/api/replay/selections` and `/ws/replay` reconstruct recorded arrivals in receipt order. Replay is read only and disconnected from live trading; it cannot mutate the archived paper ledger.

`MARKET_CANDLE_FILE` is an explicit CSV development fixture, never the normal default or live evidence. The smoke harness handles `MARKET_LIVE_FEED=0`, test providers and its own temporary database/services; normal startup should not inherit fixture flags or database overrides.

## Indicators and SMA strategy

Open **Indicators → Indicator setup** and select SMA windows from the grid. Its four rows are 10/20/30/40/50, 60/70/80/90/100, 110/120/130/140/150 and 160/170/180/190/200. A selected button adds its average to the chart and stays highlighted; selecting it again removes the average. All twenty may be active together. Choices persist per ticker/interval and work in Live/Replay. The setup tab contains no custom type/name/window forms or separate Update/Delete controls. Selected-candle average values are under **Market details → Inspect candle**; unfinished/insufficient history produces a warm-up gap. Existing custom configurations remain compatible through the backend; no stored history is silently rewritten.

In **SMA strategy**, choose a saved fast/slow SMA pair with fast shorter than slow, enter whole shares and apply the preview. A third SMA does not replace the chosen pair. Toggling off a member of the applied pair clears that preview and its markers.

**Decision Analysis** requires two SMAs with different lengths on the selected symbol/timeframe and enough completed history for previous/current values. Its readiness message explains missing setup; **Open indicator setup** opens the controls. Select a completed, fully covered candle before asking. The API returns an actionable setup error without model calls when these requirements are unmet. Equal numeric prices from SQLite/browser JSON no longer falsely invalidate saved evidence. Genuine revisions still do.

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

Open **Market details → Backtesting**. Its draft, saved runs and results stay mounted when switching menus.

Open Backtesting or its toolbar button. **Use loaded chart range** copies the loaded ticker/interval/range and applied pair into the draft; it does not silently run. Review settings, choose fixed-vintage historical bars or recorded availability (1m only), then run. Inspect cash, equity, holdings, P&L, return, trades, pending/rejected orders, curve and paginated audit rows. Saved results remain labeled independently of later chart/form changes and survive reload/restart. Backtests do not download data or call a model. Results test historical rules under stated assumptions and do not establish future profitability.

## Assistant Chat and frozen chart analysis

POST `/api/chat` runs the backend SDK conversation. POST `/api/decision-snapshots` freezes validated chart evidence, POST `/api/decisions` runs/saves the analyst/reviewer assessment, GET `/api/saved-decisions` lists saved summaries, and GET `/api/decisions/{decision_id}/capture` retrieves a saved image. These routes provide decision support and have no path to manual order execution.

When a completed chart is available, a message freezes up to 200 completed candles and captures the matching chart PNG. Without one, general rules/activity questions remain available with lightweight context; an image assessment still requires a valid completed capture. A rule question calls only the rule tool; an unclear “Should I wait?” asks whether to explain the rule or assess the chart. An explicit assessment calls the existing analyst/reviewer pipeline. Chat, expandable tool record and Decision Analysis share the returned ticker, chart time, choice and optional probability; that probability is a model output, not calibrated expected profit. Context/version guards reject stale chat replies for changed charts/indicators/conversations.

The private page account is excluded from saved assessment JSON and assistant context; its entry line is hidden during capture. New assessments capture the actual separate Strategy paper account and its version, full-quantity buying-power checks, evidence-based explanation and current validity. Its first explicit assessment creates it at $100,000; it persists through restart and has a separately confirmed reset. The SMA preview continues to use the private page account. Saved snapshots and images remain frozen even after indicators are deleted. A review/eligibility result never enables an order route.

Conversation memory is backend-process local: 64 recent conversations, six message pairs and eight ticker/mode assessment slots. Comparison receives the latest earlier full assessment result for the same ticker and Live/Replay mode; absent history is stated. New chat, page reload or backend restart starts without that conversation's prior page memory. Saved decisions are still independently persistent. Chat also exposes a bounded read-only workstation tool for source age/status, Strategy balances/recent bot activity and selected saved decision/backtest IDs. Current Live balances are excluded from Replay context. Live voice receives the same facts captured at startup; restart it to refresh. It cannot read the private manual account or execute a trade.

## Live voice verification

Open **Chat → Live voice**, optionally choose a saved decision, then **Start voice**. Allow microphone access; the audio control plays the returned speech and both speakers have captions. The context timestamp identifies facts captured at startup. **End voice**, a chart/record context change or the five-minute session limit closes the session. Closing the Workspace panel retains it and keeps the recording indicator visible. Restart voice to refresh data. General Chat can explain rules/activity even when no completed chart is selected.

Offline browser/media test: `node scripts/smoke-test.mjs --voice-only`. Opt-in real provider/audio test: `node --env-file=.env scripts/smoke-test.mjs --voice-only --live-voice`. The latter uses synthetic spoken questions and an isolated Strategy fixture, makes a billable real Live API session, and caps it at 90 seconds; it never opens a physical microphone or trades. Normal tests/CI never make real provider calls. On December 5 this test passed on its first attempt, verifying both recognized questions, grounded replies, non-silent received audio, RTP traffic/playback and graceful cleanup. [Recorded evidence](docs/evidence/voice-live-1796501468442/observed.json) and [received audio](docs/evidence/voice-live-1796501468442/received-audio.webm) are separate from offline mocks and actual device testing.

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

The complete local/CI runner has **19 groups**: pip integrity; stream lifecycle; SMA reference/batch/incremental; Decision API; paper-bot accounting/session; bot/API integration; read-only workstation context; voice-session contract; stateless paper session; page-state isolation; shared accounting; backtest/API; SDK memory; frontend strategy policy; production build; full browser; focused strategy; focused chat; focused comparison. `--core-only` selects fifteen groups and `--browser-only` four. Logs/summary and CI evidence stay under ignored `backend/data/check-runs/`; `SMOKE_EVIDENCE_DIR` redirects standalone browser artifacts. The full SmokeTest includes native WebRTC voice/audio/cleanup checks, indicator deletion, automatic paper bot cycles and Draft A menu/tab navigation, preserved drafts/voice/backtesting, close-on-refresh, keyboard/focus, chart pan/zoom and desktop/mobile checks. Run `node scripts/smoke-test.mjs --bot-only` for the deterministic automatic-trading demonstration or `--layout-only` for the focused Workspace browser check.

`node scripts/smoke-test.mjs --chart-only` verifies automatic price fitting, a cents-wide-to-$50 price move, native wheel/axis gestures, Fit chart/Auto price, all 3,000 loaded bars on desktop/mobile, and automatic/manual mode restoration after chart captures. Its price series are constructed test inputs; no market/provider or account action is implied. The same chart checks also run in the complete SmokeTest.

`node scripts/smoke-test.mjs --indicators-only` verifies the twenty SMA buttons through real Chrome and isolated native SQLite: four rows of five on desktop/mobile, all windows selected together, queued clicks, exact mean values, chart/API/storage agreement, reload, failures, duplicate-window removal, timeframe races, Replay and historical/strategy safeguards. The same checks run in the full SmokeTest's dedicated indicator browser child. Older 1/2/3-candle arithmetic cases use explicit legacy API fixtures; new user-facing creation is tested through preset buttons.

`node scripts/smoke-test.mjs --running-chart` checks the already running workstation on 5173/8000 against production SQLite using read-only chart navigation. It verifies actual candle pixels, 1m/5m switching, reload, API/SQLite/UI agreement, local socket state and absence of browser exceptions or account/decision/order writes. It starts only its own browser and leaves the services running. Cached Yahoo history is reported separately from upstream market/feed availability; this is not a live-source acceptance trace.

Focused browser options are `--layout-only`, `--paper-only`, `--backtests-only`, `--strategy-only`, `--chat-only`, `--chat-comparison-only`, `--decisions-only`, `--intervals-only` and `--history-only`. Optional `--live-model` with decisions-only is a separately authorized real model test with a privately loaded key; normal tests use doubles. Build: `npm run build` from frontend. See [verification](docs/verification.md) for the commands actually run and dated failures/passes.

[GitHub Actions](.github/workflows/smoke-test.yml) runs the same complete command on pushes, PRs and manual dispatch, retaining artifacts for seven days. [Run 44980418264](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/44980418264) for a7e31e4 passed its check and artifact-upload steps. Historical notes saying CI was unverified describe the earlier pre-push state.

## Folder map

- `backend/main.py`: FastAPI composition/routes, startup/shutdown and write coordination.
- `backend/database.py`, `market_store.py`, `candle_store.py`, `live_candles.py`: central database, audit/current candles and backend collector.
- `backend/yahoo_history.py`, `daily_history.py`, `interval_history.py`, `recorded_history.py`, `replay_session.py`: saved/provider history, bounded queries and receipt-order Replay.
- `backend/indicators.py`, `sma_engine.py`, `accounting.py`, `paper_session.py`: indicator configuration/calculation and stateless manual accounting. `paper_trading.py` retains the legacy ledger class for archives/regression checks.
- `backend/simulation_account.py`, `backtesting.py`, `backtest_store.py`: isolated historical simulation and immutable run storage.
- `backend/decisions.py`, `chat_agent.py`, `voice.py`: saved assessments, advisory SDK conversations and live voice; `workstation_context.py` shares bounded read-only grounding.
- `frontend/src/main.js`, `chartAdapter.js`, `historyCache.js`, `smaStrategy.js`, `paperSession.js`, `BacktestPanel.js`, `style.css`: UI/chart, bounded cache, page-only state and backtest workspace.
- `scripts/`: dependency-free CLI/browser checks using the installed runtimes.
- `docs/`, `handoffs/`, `prompts/`, `report.md`: [documentation index](docs/README.md), current handoff, numbered prompt history and student report.

The historical [continuous-market plan](docs/continuous-market-plan.md) and [prompt archive](prompts/README.md) retain earlier designs; current operations are described here and in the linked guides.
