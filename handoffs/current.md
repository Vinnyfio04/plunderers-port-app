# Plunderer's Port — current handoff

Updated November 29, 2026 (America/New_York), including this chat's handoff request (prompt 66). This is the current resume document; [the November 19 snapshot](2026-11-19-before-final-handoff.md), [numbered prompts](../prompts/README.md), Git history and [verification log](../docs/verification.md) retain prior states. [Documentation index](../docs/README.md) maps the current guides.

## Checkout and review boundary

Project root: `C:\Users\Owner\Desktop\School Work\5 Fall 2026\IST 402 - Vibe Coding\live-market-workplace`.

Current branch and remote branch are `paper-trading-refinement`, application commit `a7e31e498b704fe78a75edea1e03afd2187212dc` (Refine paper trading and workspace controls). Origin is https://github.com/Vinnyfio04/plunderers-port-app. The GitHub branch was checked against local HEAD on November 29 and matches. Local main remains the earlier df90678 merge; actual remote main was checked at 3c02eb9. This feature is published on its feature branch, not merged/pushed to main by this task.

At the start of the November 29 documentation refresh, report.md already contained student edits. Those edits, personal design goals and the supplied video link were preserved while correcting facts. Prompt 65's document refresh is complete; prompt 66 updates this handoff only, with the required prompt/verification records. Current documentation edits are uncommitted for student review. The previous commit/push authorization was already completed and does not authorize publishing this new documentation package. No application/source/dependency/database change or service restart is part of either documentation task.

## Important decisions and work from this chat

- The seven-stage SMA/accounting/backtesting implementation was completed with verification between stages. Later requests refined the manual account and Workspace. Those stages and the subsequent automatic-progression plan are finished; there is no remaining numbered implementation step awaiting a prior "Proceed" approval.
- The backend reuses the existing Python environment with openai 3.52.0 and openai-agents 0.24.0. Do not recreate an environment or change dependency files without the standing CHECK/TAKE ACTION/VERIFY approval procedure.
- Assistant chat must distinguish rule explanations from chart assessments. "Should I wait?" is ambiguous and asks for clarification rather than silently assessing. Assessments freeze the chart at message time; responses, tool records, probability/image/markers share one result and stale chart/conversation replies are rejected. Comparison uses an earlier assessment of the same ticker and data mode, includes both chart times, and states when none exists. New chat separates conversations.
- The latest manual-account requirement supersedes the old persistent paper/automation feature: $100,000 per page, no account storage, refresh reset, one Shares field, Buy/Sell and a transaction list. The average-entry chart line uses the same cent-accounting result. Do not restore automatic paper execution or the old Close/Hold/Wait buttons to the manual panel. Hold/Wait remain advisory strategy terms.
- The student requested a simple, uncluttered workstation: indicators are their own Workspace dropdown, no tools go below the chart, the main-header OHLC/volume strip is removed, saved indicators can be deleted, and all nine Workspace sections close on refresh. Manual expansion must continue working. The pirate-themed visual direction and clearer indicator explanations are student goals, not new implementation authorization.
- `workplace-chatbot` was published and merged into local main earlier. The later indicator-refinement branch was renamed paper-trading-refinement. Commit a7e31e4 publishes the manual-account/deletion/collapsed-Workspace work on that feature branch; this chat did not publish or merge it to remote main.
- The student asked beginner explanations of SMA crossover and the purpose of backtesting. Those were answered as conceptual explanations, with no new feature request or performance guarantee.
- The documentation refresh reconciled current features, architecture, storage, setup, acceptance gaps, branch state and actual hosted CI. Original numbered prompts, historical verification results, assignment requirements and archived handoff/plan bodies remain historical records; do not overwrite them to match later behavior.
- Prompt 67 begins the requested Part 4.1 acceptance closure. A dependency-free real-source capture and read-only SQLite verifier were added. The Sunday closed-market run passed the stale/source-separation half with cached history visible, `market_closed` upstream and a connected FastAPI socket. The live run correctly refused to manufacture evidence outside an open XNYS session; the next qualifying window begins Monday, November 30 at 9:30 a.m. America/New_York.
- Prompt 68 authorizes the previously aspirational pirate-map visual direction. The frontend now uses original optimized parchment and boat-free blue nautical textures, map typography/borders/controls, and a high-contrast water chart with distributed subdued islands. Green/red candles and all UI/data behavior remain intact; focused and complete real-browser checks pass.

## Uncommitted documentation package

The published application commit remains a7e31e4. The working tree now contains the earlier uncommitted documentation/evidence package, the Part 4.1 capture tooling/evidence, and the uncommitted prompt-68 frontend theme for student review.

- Existing files updated: README.md, report.md; docs/assignment_instructions.md, continuous-market-plan.md, design-pipeline.md, history-windows.md, paper-trading.md, strategy-workstation.md and verification.md; handoffs/current.md, create-handoff.md and the archive notice on 2026-11-19-before-final-handoff.md.
- New files: docs/README.md, prompts/README.md, prompts/65-refresh-current-project-documents.md, prompts/66-refresh-current-handoff.md, and the CI/document-check JSON records in docs/evidence/documentation-refresh-2026-11-29/.
- Prompt-68 frontend files: `frontend/src/style.css`, `frontend/src/chartAdapter.js`, and original optimized assets `frontend/src/assets/parchment-map-texture.jpg` and `chart-ocean-texture.jpg`. The supplied Downloads reference images are not copied into the project.
- The report retains the student's first-person design goals and latest video link. Review the working-tree report, not just its older committed version, before making another edit. The original acceptance requirements, AGENTS.md policy, application source, manifests and lockfiles are unchanged by this package.
- No commit, push, merge or deployment has been performed for these documentation changes. Obtain the student's review/authorization before publication; do not assume the earlier completed feature-push request applies again.

## Current product behavior

- AAPL Live/History supports 1m, 5m, 15m, 1h and 1d, using recorded/provider bars and backend-owned collection. UTC time, source/age, source failure, socket status, completion/coverage and market/next-open information remain distinct. A connected socket or Live mode does not prove a fresh price.
- All nine Workspace sections start collapsed on load/refresh and open by summary/toolbar controls. Tools are in the sidebar (before the chart on mobile), and the main chart is last. The OHLC/volume header strip was removed; raw values remain in Inspect a candle.
- The visual shell, header, Workspace, forms and panels use an antique parchment-map treatment with an outer chart-room border. The chart uses a dark blue nautical-map texture with subdued islands distributed behind the data; green/red candles, source/status labels and indicator contrast remain readable on desktop and mobile.
- SMA and rolling-price-range indicators support create/update/Delete. Deletion persists, removes the plotted series/cache and resets an applied pair/markers using that ID. Frozen assessments/backtests retain their historical contents.
- Shared Python batch/incremental SMA/crossover definitions feed chart lines, explicit pair preview, frozen assessment and backtests. The preview uses current private page-account cash/holdings, even when inspecting older candles; it never submits an order.
- Manual paper trading initializes $100,000 in page RAM. One Shares field and Buy/Sell update cash, positions, transactions and a purple average-entry line from a stateless backend calculation. Latest available 1m close is independent of hovered/timeframe-selected history; cached/stale time/source are labeled. Refresh resets all manual state. Replay is read only.
- Old SQL account/automation IDs/rows are preserved as an archive. Startup does not create a new paper account row, collector/Replay hooks are detached, old write routes return 410, and GET /api/paper-account is archival. No live brokerage execution or automatic manual-account execution exists.
- Assistant SDK chat explains rules or explicitly assesses a frozen chart, retains one earlier full tool result per ticker/mode/conversation for comparison, exposes tool records, rejects stale replies and supports New chat. Conversation memory is backend-process local and bounded. Saved assessment records/captures persist independently.
- Saved AI assessments disclose a hypothetical flat $100,000 reference; private page cash/holdings/transactions are excluded, and the entry line is hidden during PNG capture. The assistant cannot trade. Optional voice reads a selected saved decision/archived outcome, not the private account.
- Backtests freeze saved datasets, use independent accounts/shared cent accounting and persist settings, trades, decisions and equity. Historical bars fill at a subsequent open; recorded 1m mode uses later eligible delivered receipts. Saved inputs/hashes support reruns; no live account, provider/model request or forced final liquidation is involved.

## Source map

- `backend/main.py`: routes, app composition, startup/reconciliation and write coordination.
- `database.py`, `market_store.py`, `candle_store.py`, `write_coordinator.py`, `live_candles.py`: central store/owner, audit/current candles, short writes and backend-lifetime collector.
- `yahoo_history.py`, `daily_history.py`, `interval_history.py`, `recorded_history.py`, `timeframe_history.py`, `replay_session.py`: availability-aware source history, bounded queries and Replay.
- `indicators.py`, `sma_engine.py`, `accounting.py`, `paper_session.py`: saved configurations/shared calculations/stateless manual fills. `paper_trading.py` retains the archived legacy ledger and regression adapter.
- `simulation_account.py`, `backtesting.py`, `backtest_store.py`: causal historical runner, immutable inputs/results and separate account state.
- `decisions.py`, `chat_agent.py`, `voice.py`: frozen image analyst/reviewer, advisory SDK memory/tools and saved-record voice.
- `frontend/src/main.js`, `chartAdapter.js`, `historyCache.js`, `smaStrategy.js`, `paperSession.js`, `BacktestPanel.js`, `style.css`: workstation, chart, cache, page state and backtest UI.
- `scripts/check-project.mjs`, `smoke-test.mjs`, `workspace-layout-checks.mjs`, `indicator-delete-browser-checks.mjs`, `paper-session-browser-checks.mjs`, `backtest-browser-checks.mjs`: current core/browser gates. `.github/workflows/smoke-test.yml` invokes the same complete runner.

Backend entries above are relative to backend/. [Architecture](../docs/design-pipeline.md) describes ownership and storage families.

## Environment and safe startup

Production store: `backend/data/market.db`, central additive schema 5. Preserve `backend/data/market-observations.sqlite3` and all account/decision identities. Use a different MARKET_DATABASE for fixtures, one Uvicorn worker and the backend-owned collector. No full-history scan belongs in tick/chart-update paths. Do not delete a live WAL/DB/lock file or reset an archive to make startup succeed.

Rechecked November 29: Windows 11 / PowerShell 7.6.9; Python 3.13.17 at `C:\Users\Owner\AppData\Local\Programs\Python\Python313\python.exe`; Node 25.7.0 / npm 11.10.1. Installed backend packages match requirements.txt, including openai 3.52.0 and openai-agents 0.24.0; pip check passes. Frontend uses Vue 3.5.45, Vite 8.3.7 and Lightweight Charts 5.2.1. No installation/environment or manifest change is needed.

Check existing listeners before starting duplicates. Use [the README startup commands](../README.md#setup-and-run-instructions), unchanged from prior successful starts. Uvicorn does not load root .env automatically. Keys must be loaded privately in the backend process, never frontend/source/prompts/logs/screenshots/Git. Clear fixture flags/DB overrides for normal startup. Configured dashboard/backend ports are 5173/8000; no current listener/process/PID is asserted by this handoff. Documentation-only edits need no service restart.

## Verification and publication

The published application's [GitHub Actions run 44980418264](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/44980418264) is **completed/success**, verified November 29 through the GitHub connector. It ran on push for a7e31e4 and completed November 21 at 10:26 p.m. America/New_York. Its full-check and artifact-upload steps both succeeded. Earlier notes saying hosted CI awaited a reviewed push are historical, not current status.

`node scripts/check-project.mjs` has 13 groups: nine package/reference/accounting/API/memory/policy/build groups and four browser commands (full, strategy, chat, comparison). Hosted Python 3.13/Node 24 successfully ran the pinned setup. Local 13-group and final November 21 full-browser passes are recorded in verification.md; the last full browser run also checks all-collapsed reload, indicator deletion, backtest restart/retry, manual account no-storage/privacy and continuous-feed stress. These use synthetic source/model boundaries, not actual live acceptance evidence.

Retained local evidence:

- [13-group local report](../docs/evidence/paper-session-1795209458074/full-checks.json).
- [Manual fills/reset/privacy observations](../docs/evidence/paper-session-1795209458074/observed.json).
- [Indicator deletion/failure/history preservation](../docs/evidence/indicator-delete-1795216692726/observed.json).
- [Collapsed Workspace/refresh observations](../docs/evidence/workspace-sidebar-1795219164886/full-smoke-layout.json).
- [Prior cached Yahoo-origin backtest comparison](../docs/evidence/backtest-workspace-1795104683196/observed.json), which is historical fixed-vintage evidence.

The November 29 documentation refresh reuses those application/CI results. Its targeted checks passed for 80 Markdown files, 110 local links, 23 API references, installed dependency/lockfile versions, 13 runner groups and preserved historical bodies/prompt/assignment/policy content. [Document checks](../docs/evidence/documentation-refresh-2026-11-29/document-checks.json) and [observed CI metadata](../docs/evidence/documentation-refresh-2026-11-29/ci-status.json) retain the results. An external-URL API-scanner false positive and Windows Git-output decoding mismatch were corrected in the transient checker; no application behavior or historical content was altered to satisfy it.

This handoff request rechecks Git status and validates its local links/content/scope and whitespace. It does not rerun the application suite, inspect current service liveness, call a live model or observe fresh Yahoo data. See the latest verification entry for the actual checks and unrun work. Old service PIDs and dated fixture timings are not current runtime assertions.

## Next steps and remaining gaps

1. **Immediate next task:** have the student review the uncommitted documentation/report/handoff package. If they explicitly request publication, inspect the complete diff and secret/file scope, then commit and push to the requested branch. Keep main merge/deployment separate unless requested. There is no pending dependency approval or active implementation step.
2. **Active Part 4.1 task:** during an open XNYS session, run `node scripts/capture-part-4-1.mjs --mode=live --reuse-existing`. The verified existing Uvicorn/Vite services own the production database and have the real Yahoo feed enabled; do not stop them merely to run the capture. Review the resulting JSON and screenshots, update the acceptance/verification/handoff records, and close the gate only if every exact source-chain assertion passes.
3. **Separate demonstrations:** verify authenticated SDK chat and two-way microphone/speaker behavior with an available key/human hardware, if requested. Neither the stubbed SDK tests nor the prior synthetic-candle image-model call proves them.
4. **Future product work:** ask for a concrete scope before implementing the student's pirate-UI/indicator usability ideas or additional indicators, cost models or multi-ticker features. Brokerage execution requires an explicit separately reviewed requirement.

The source trace must match an actual regular-session Yahoo message -> observation/receipt IDs -> SQLite effective candle/revision -> backend/WebSocket update -> visible chart, with actual source age, completion and volume or explicit unknown volume. Real closed-market/stale separation is retained in `docs/evidence/part-4-1-stale-1795995529588/`: cached SQLite candles remained visible while upstream was `market_closed` and the FastAPI socket was connected. The Part 4.1 gate remains open only for the regular-session trace; a historical download or a connected socket does not close it.

Authenticated SDK conversation behavior and two-way microphone/speaker release remain separate demonstrations; a prior real image-model request used synthetic candles. EMA/MACD/RSI, cost/corporate-action/market-depth models, multi-ticker live selection and brokerage execution are new scope. No out-of-sample profitability or calibrated probability claim follows from existing simulations. Student review is required before committing this documentation refresh; no commit/push/main merge is requested now.
