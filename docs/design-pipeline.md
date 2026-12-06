# Architecture and data flow

Reviewed November 29, 2026 against published application commit `a7e31e4`. [README](../README.md) is the operating guide; [verification](verification.md) preserves implementation history and dated checks. The former stored-paper execution/automation design is retired from the running app.

## Runtime ownership and boundaries

Vue/Vite serves the workstation and proxies HTTP/WebSocket requests to FastAPI. `backend/main.py` composes one `CandleHub`, shared stores, a serialized `WriteCoordinator`, Replay engine, assessment pipeline and backtest service. One Uvicorn worker owns the central database lock and backend-lifetime collector. Browser tabs subscribe; closing the last tab does not stop collection. Blocking provider waits and backtest CPU/dataset work run outside the short market-write transaction.

The production path comes from `backend/database.py`: `backend/data/market.db`, or an explicit `MARKET_DATABASE` override for fixtures. Startup performs additive migrations through version 7, checks integrity/foreign keys, recovers unprocessed receipts and refuses incompatible/newer or conflicting stores. A missing new store can be populated with SQLite's backup API from the retained legacy recovery copy. Do not delete, merge arbitrarily or regenerate account/decision identities. WAL, foreign keys and short bounded writes are retained. There is no production multi-worker or distributed-account design.

## Market ingestion and audit

`backend/yahoo_stream.py` uses the installed yfinance WebSocket client. `live_candles.py` owns source connection/session scheduling, receipt recording and broadcast. XNYS sessions determine open/close, holidays and early closes; UTC remains the chart/API time convention. Source time, backend arrival time and broadcast/visibility time are separate facts.

The pinned yfinance 1.8.0 listener can spin without yielding after normal socket exhaustion. The project receives one subscription lifetime through an isolated socket/decoder adapter, then closes and awaits heartbeat cleanup. Normal close returns to the existing supervisor's delayed reconnect path, keeping HTTP/history/WebSocket service responsive. This compatibility workaround uses private client attributes; review it with any dependency upgrade. Constructed lifecycle tests cover normal/abnormal close, cancellation, decoding and supervisor responsiveness; the running-chart browser mode separately checks actual cached SQLite history.

`MarketRecorder` canonicalizes messages and hashes their payloads. `observations` retains raw JSON, source time/units, ticker, price/volume, observation ID and optional explicit supersession. `receipts` audits every arrival, including exact repeats, with receipt IDs/time and instrument indexes. An exact repeat reuses an observation without inventing a candle change; distinct same-source-time values and explicit corrections remain distinguishable. Receipt order drives Replay, while source-time rules drive effective candle ordering.

`candle_store.py` updates the affected minute and dependent volume baseline rather than rebuilding all retained history. `candles_1m` contains the current typed OHLCV plus session/source/completion/revision metadata. Changed values append `candle_revisions` and `candle_provenance`; `ingestion_state` tracks progress. Nullable volume is unknown, distinct from known zero. Timers can close a candle without another tick; later corrections can still revise an ended candle.

## Yahoo reconciliation and history

`yahoo_history.py` imports recent regular-session minute bars into `yahoo_bar_versions`/`yahoo_minute_values` and fetch-audit metadata. Completed provider bars replace the matching minute's OHLCV. Provisional bars supply known ranges; eligible later source-time observations extend them, with uncertain volume left unknown. Provider volume is never added to a cumulative-volume delta for the same minute.

`daily_history.py` and `interval_history.py` keep native provider intervals and their versions/fetch status. `recorded_history.py`, `timeframe_history.py` and the indexed stores merge completed minute aggregation with matching native bars; provider bars do not manufacture minute observations. Failures retain cached history. [History ranges](history-windows.md) lists configured horizons, paging, prefetch and hourly fallback.

The startup view requests 500 bars. Background local-only serial prefetch warms the other intervals. HTTP current-history pages cap at 2,000, with range/older cursors and source/completion flags outside the six candle fields. Commit/revision cursors plus a backend instance ID bridge HTTP history and `/ws/candles`; invalid/old cursors fall back to a bounded resnapshot. Client generations reject obsolete chart loads and reconnects use bounded backoff. Upstream feed, browser socket, market session, source age and history-fetch status are independent UI states.

## Storage families

- Market audit/current state: `observations`, `receipts`, `instruments`, `candles_1m`, `candle_revisions`, `candle_provenance`, `ingestion_state` and Yahoo minute-version/fetch tables.
- Native intervals: `daily_candles`, `daily_revisions`, `daily_history_fetches`, `interval_candles`, `interval_revisions`, `interval_history_fetches`.
- Indicator configuration: `indicator_instances`, unique by symbol/timeframe/case-folded name. Calculated line values are derived, not a separate permanent indicator ledger.
- Assessment records: `decision_snapshots` and `decision_records` hold frozen evidence, IDs, questions, analyst/reviewer outputs, review facts and capture references. PNGs are in an ignored capture directory.
- Strategy bot: `strategy_bot_cycles` reserves one account/symbol/timeframe/cutoff and saves its outcome; `strategy_performance` retains realized P&L. Shared Strategy account/position tables hold actual state. Active owner/session settings remain process-local and stopped after restart.
- Archived paper tables: accounts, positions, market events, orders, fills, P&L and automation settings/events retain historical IDs. They are not the new manual account and are not driven by the collector or Replay.
- Backtests: `backtest_datasets`, `backtest_runs`, `backtest_orders`, `backtest_decisions`, `backtest_equity` persist immutable run-scoped data. They do not reference the manual/archived paper account.

Schema definitions live in their owning modules and are initialized through the central path/migration pipeline. Full-history scans and append-only result audits are outside normal tick/chart-update paths.

## Chart, Replay and Workspace

`frontend/src/chartAdapter.js` owns one Lightweight Charts instance with candle, volume and indicator series. SMA lines share the candle price axis; the manual position is a distinct purple price line. Native automatic price fitting is the default; manual axis scaling persists until Auto price, Fit chart or an intentional dataset/timeframe replacement. Shift+wheel pans without changing time zoom. Fit chart can reduce minimum candle spacing to include every loaded bar on narrow screens. Older-history paging arms on user chart navigation; initial/programmatic/explicit fitting uses loaded bars without unsolicited paging. Workspace resizing and frozen captures restore the previous automatic/manual mode, avoiding an accidental permanent price lock. Chart metadata updates coalesce per animation frame and add no history scan to tick paths.

Stable keyed panels preserve chart identity during normal mode transitions. Five horizontal Workspace buttons open one right-side desktop dock; closing it expands the chart and restores its time view and price mode/manual range. Indicators has three tabs: Indicator setup contains the SMA preset grid followed by the existing SMA crossover strategy form/preview; Decision analysis and Paper trading bot remain separate. The existing bot controls/status/outcomes have one mounted panel. Market details contains candle inspection with indicator values, feed diagnostics and the single mounted BacktestPanel; Chat retains its existing voice/audio controls. Panel content stays mounted while hidden, preserving drafts, backtest results and voice state; BacktestPanel loads its saved list on first activation. Mobile places the dock above the chart. Refresh closes all menus. [Workspace guide](workspace.md) documents keyboard navigation and function locations.

`RecordedSessionReader`/`ReplayEngine` replay stored receipts into causal prefixes, including repeat/revision relationships and original times. `/ws/replay` is read only; the live source is disconnected for that view. Replay does not submit trades, fill archived orders or update a manual account. It is an observation playback feature, distinct from a backtest.

## Indicators and strategy preview

`IndicatorStore` validates names/settings and supports create, update and DELETE by ID. Deletion expires matching live SMA-cache contexts, removes the row and returns metadata; missing IDs return 404. Historical snapshot/run JSON is not rewritten. Vue exposes twenty SMA preset toggles (10–200 by 10, five columns). Any number can be selected. It queues writes while accepting other window clicks, reconciles saved state before applying chart lines, and removes all matching duplicate instances when a window is switched off. Removing a member clears the applied strategy pair and markers. Mutation/context generations prevent older loads or another timeframe response from restoring/relabeling instances. Legacy custom configurations remain stored and API-compatible; the old custom creation/edit UI is removed.

`backend/sma_engine.py` supplies independent batch summation, incremental rolling SMA and one crossover function. `indicators.py` maintains a locked cache of at most 32 window contexts. Unchanged inputs calculate no new point; revisions rebuild the bounded changed suffix. Validation/comparison/serialization still visit retained context, so whole-request work is not claimed O(1). Calculations use Decimal precision 50; pandas rolling means are the tested independent reference.

`POST /api/strategy-signals` validates the saved pair, explicit completion/coverage flags and displayed Live candles against authoritative history, including warm-up. Replay uses its supplied prefix. The Vue request is debounced, abortable and generation-guarded. `smaStrategy.js` only applies the cash/position/action display policy to returned Python signals. It uses the private current page account and never executes an order or reconstructs past holdings. [Strategy guide](strategy-workstation.md) defines the exact crossover and signal/account rules.

## Page-only manual trading

`frontend/src/paperSession.js` initializes 10,000,000 cents and ticker-scoped positions; Vue holds transaction history. There is no localStorage, sessionStorage, IndexedDB, cookie, SQL account write or backend session-account cache. Refresh creates a fresh account.

GET `/api/paper-session/quote` reads the latest current 1m close through a bounded query. POST `/api/paper-session/trade` accepts current page cash/positions, ticker, side and quantity; the backend fetches its own latest quote and calls the shared pure cent-accounting function in `paper_session.py`/`accounting.py`. It returns a new state/fill, which updates page cash, holdings, transaction rows and the current ticker's average-entry line together. The page permits one request at a time. A failed/lost response applies no local trade; there is no durable server order to recover.

Prices may be cached/stale, come from a forming candle's latest close, and are rounded to cents. This is a user-controlled simulator/calculator, not an authenticated authoritative broker ledger. GET `/api/paper-account` is archival; old paper order/automation/fixture writes and automation controls return 410. Legacy `PaperAccount` remains for archive access and isolated accounting checks, initialized without creating a fresh account in the running app. See [paper trading](paper-trading.md).

## Frozen assessment and SDK conversation

A message/capture freezes symbol, interval, cutoff, at most 200 completed candles and saved indicator evidence. Applied pair IDs select the assessment's SMAs; otherwise shortest/longest is the fallback. New snapshots include the actual separate **Strategy paper account**, account version, configured entry quantity, source/completion evidence and expiry. Schema 6 adds Strategy state/reset audit and idempotent decision requests; see [Decision API](decision-api.md). Private page cash, holdings and transactions are not included, and the manual entry line/preview arrows are hidden during PNG capture and restored afterward.

`decisions.py` builds the named-question analyst request, then an independent reviewer request on the same snapshot/image. Python checks evidence, comparable crossover, full-quantity affordability/share limits against the Strategy account and action/position consistency. An analyst probability is returned evidence, not a calibrated success probability. Saves retain both models/answers/errors, final checks, image hash/path and snapshot ID. The compatibility field `eligible_for_automation` is historical schema/API terminology: it does not activate automatic execution, and the old write routes are disabled.

`chat_agent.py` exposes rule explanation and explicit chart-assessment tools through the backend Agents SDK at POST `/api/chat`. Rule questions cannot trigger assessment; unclear requests ask for clarification. Tool arguments/results are displayed. Comparison supplies the latest earlier full assessment for the same conversation/ticker/mode with both chart times; absent history is stated. Memory is process-local and bounded (64 conversations, six pairs, eight assessment slots); New chat/reload uses a new conversation and a backend restart loses in-memory conversations. Saved decision records remain independent.

Chat generation, snapshot/candle/indicator versions and context checks prevent stale replies updating a different chart. Decision Analysis/captured preview/choice/probability come from the same accepted assessment tool result. The shared `workstation_context.py` provides bounded read-only Strategy/market/saved-record facts to the Chat inspection tool and `voice.py`. New bot execution summaries use the saved Strategy outcome, with legacy archive fallback; historical account state stays distinct from the current account. Voice exchanges WebRTC SDP through the backend and discusses facts captured at session start, optionally with a saved decision. It has no private page-account state or trade tool. Actual two-way provider/audio verification passed with a synthetic browser microphone; physical device testing remains separate. See [AI interaction](ai-assisted-interaction.md).

## Automated Strategy paper trading

The [paper bot](paper-bot.md) is a separate current-data path. `paper_bot.py` handles one expiring owner session and immediate shared-accounting fills. Vue reuses its existing frozen PNG capture for new completed candles; new bot routes share assessment orchestration with advisory callers but alone supply trusted execution context. Provider waits remain outside the writer. Finalization rechecks receipt/quote provenance, source age, market, cutoff, evidence/account versions and active session, then commits decision/request, outcome and account together on one connection. Stop/reset are serialized against finalization. Duplicate/interrupted cycles are never replayed. No archived account writes or headless rendering service are restored.

## Isolated backtesting

`backtest_store.load_dataset` uses one read-only SQLite snapshot and indexed bounded history queries. It freezes source/availability metadata and warm-up before CPU work; no Yahoo/model request is made. `backtesting.run_backtest` drives a new `SimulationAccount` with chronological events and shared SMA/accounting. Historical bars fill at a later bar open; recorded 1m mode fills at a later eligible delivered receipt. Contributing events cannot fill their own signal; no future close/high/low authorizes an earlier fill. End-of-run liquidation is not invented.

A completed dataset/result/audit is saved atomically through the writer. Request IDs make retries idempotent; altered reuse or concurrent run conflicts return 409. At most one run is in flight. Immutable dataset/result hashes support reproducible saved-input reruns. Input limits are 10,000 trading bars, 50,000 events and validated SMA lengths/quantity; source vintage and original-session knowledge remain different concepts. In-flight jobs are not restart-resumable. [The strategy/backtest guide](strategy-workstation.md) documents accounting and inference limits.

## Verification and remaining evidence

The historical published application commit passed [hosted run 44980418264](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/44980418264), including the complete check and artifact upload. [check-project.mjs](../scripts/check-project.mjs) now runs 19 core/build/browser groups with existing packages and disposable fixtures. Browser checks compare UI/API/SQLite, automatic bot outcomes, failed operations, stale results, reload/restart, deletion, Workspace navigation/state preservation and manual account privacy. Current local observations are recorded separately in verification.md.

Hosted/local fixture success establishes tested behavior, not a regular-session Yahoo source chain, executable broker prices, future returns or working voice hardware. Preserve [Part 4.1 acceptance gaps](assignment_instructions.md). Credentials stay backend-only and no live brokerage execution is implemented.
