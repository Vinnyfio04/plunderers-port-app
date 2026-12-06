# Archived handoff before the December 5 documentation refresh

Historical snapshot. Current operation/publication status is in [current.md](current.md). The original entries below retain their status at that time.

# Plunderer's Port — current handoff

## December 5 — Feature published and integrated into main (prompt 100)

Committed the reviewed AI interaction/Workspace work and safe verification evidence as bdc3611 (Add grounded AI interaction and refine workstation panels). Normal push created origin/codex/ai-assisted-interaction and set its upstream; fetched remote ref exactly matches. After refreshing remote state, main/origin/main were still 9918adc. Switched the clean checkout to main and fast-forwarded it to bdc3611 without conflicts. Post-merge main and feature trees matched exactly, with no pending files. Current checkout is main; the feature branch is retained.

This integration record changes documentation only. Application code is identical to the previously verified feature, including prompt 99's complete passing SmokeTest. Staged whitespace/runtime/secret/JSON and seven Python syntax checks pass after removing one extra EOF blank line. No dependencies, schema, source-data acceptance status, credentials or production databases changed. Final main push and remote synchronization are checked after committing this record; consult Git and the completion report for the final main commit/ref.

## December 5 — Publication approved (prompt 100)

Student explicitly authorizes committing/pushing codex/ai-assisted-interaction, then switching to main, merging the feature and pushing main. This supersedes the historical uncommitted/no-publication status below. Preflight fetch confirms main/origin/main and the feature base at 9918adc; no remote feature branch exists yet. Reviewed scope: bounded Chat/voice context and real two-way API evidence, themed Chat composer/suggestions, combined SMA setup and relocated Backtesting/paper bot, documentation/prompts and safe verification artifacts. No application change for publication. Secret/runtime-file scan and all 85 pending JSON artifacts pass; existing build/focused/canonical results remain applicable. Final integration outcome will be recorded after the merge.

## December 5 — Backtesting and paper bot tab locations (prompt 99)

Moved the existing single BacktestPanel into Market details → Backtesting with its activation condition updated. Replaced Indicators' former Backtesting tab with Paper trading bot, extracting the existing bot controls/help/status/cycles from Decision analysis and adding a read-only Strategy balance label. Account/reset/assessment controls remain in Decision analysis. Both tablists have three buttons; original pirate styling and all trading/backtest logic preserved. No backend/data/dependency/service changes or commit/push; prior work preserved.

Build and enhanced navigation/keyboard/desktop/mobile/disclosure/draft/component-retention checks PASS (workspace-draft-a-1796514351147, workspace-help-1796514359220). Canonical full SmokeTest PASS, exit 0, on frozen final runtime source, including saved/reloaded/rerun backtests and a running bot's navigation to Backtesting and back with no extra model call/session loss. Paper bot buy/close/skip/balances/restart and native offline voice cleanup pass. Evidence backtest-step6-1796514511202, paper-bot-1796514859652 and voice-offline-1796514911342. Tab-row screenshots and bot outcome/current-balance screenshot reviewed. No failed checks for this move. See verification.md; no real provider/trading action or staged files.

## December 5 — SMA strategy combined with Indicator setup (prompt 98)

Moved the existing SMA strategy form/help/preview directly below the moving-average grid inside Indicator setup; removed its separate tab. Indicator setup, Decision analysis and Backtesting now share a three-tab row. Existing form/state/calculation/theme/bot/account behavior preserved; no backend/data/dependency/service changes or commit/push. Workflow docs and only affected browser routes updated.

Build, enhanced desktop/mobile/keyboard/draft/placement checks and focused shared-Python/chart/frozen-assessment strategy regression PASS. Evidence workspace-draft-a-1796513015548, workspace-help-1796513041649 and sma-strategy-step2-1796513106810; screenshots reviewed. Canonical full SmokeTest PASS, exit 0, on the frozen final runtime source: combined setup/navigation, SMA grid, backtest/manual/Replay/Decision API/native SQLite, restart/stream, paper bot and native offline voice all pass. Evidence includes paper-bot-1796513593406 and voice-offline-1796513638952. No failed checks/correction cycles for this move; see verification.md. Prior uncommitted AI/Chat work preserved; no staged files or commit/push.

## December 5 — Approved Chat layout A with pirate theme (prompt 97)

Student approved draft A with the app's existing theme. Implemented rounded parchment composer with 44px microphone/question/Send icons, header New chat icon, cleaner conversation bubbles/scrolling, existing info/tool evidence and a microphone-controlled voice drawer. Uses current serif/texture/brass/gold/teal, no dependencies/backend/schema/data changes. Existing voice remains mounted and requires explicit Start after opening options; active microphone also ends the call. No commit/push.

Production build, final native menu/disclosure/desktop/mobile checks and actual read-only dashboard PASS. Corrected composer initially below viewport and later crowded by the voice drawer; direct visibility assertions now pass both idle and Connected. Final layout evidence workspace-help-1796510202378; native voice/microphone End/audio/cleanup voice-offline-1796509923647; Chat chat-grounding-1796510060638; comparison/New chat chat-comparison-1796510095411. Actual themed screenshot docs/evidence/running-chart-1796509207712/actual-chat-clean.png. Canonical full SmokeTest and focused strategy passed in check-1796509241739-2296 before the final drawer-spacing change; that runner stopped at a missing Chat-navigation step in the updated test. Fixed the step without weakening assertions and verified final Chat/comparison separately. A transient empty actual history response and one empty-output fixture startup timeout passed unchanged retries; see verification.md for failures and precise scope. No claim that the original four-group runner entirely passed. No repeat real provider/physical speech call for this presentation change; normal services/data preserved.

## December 5 — Chat redesign drafts, awaiting approval (prompt 96)

Student requested two modern Chat drafts and explicitly prohibited implementation until approval. Review docs/designs/chat-redesign-drafts.html and its default/expanded/mobile screenshots: A is a rounded composer with microphone, question mark and Send; B has labeled toolbar controls and a distinct header/voice drawer. Isolated illustrative preview only, no application/API/microphone action. Native Chrome preview rendering/control/mobile checks PASS. Dashboard source/services/data remain unchanged; no commit/push. Implement neither option until student approval.

## December 5 — Chat question suggestions (prompt 95)

Added a compact native Question Suggestion dropdown above Message, with six examples covering rules, source status, Strategy activity, bot skips, chart assessment and comparison. Selecting fills/focuses the editable draft and resets the placeholder; Send remains manual. Existing theme, busy-state guards and mobile field sizing reused. No backend/dependency/data change, commit or push; prior uncommitted work preserved.

Build, desktop/mobile native selection/no-auto-send checks, actual read-only dashboard and focused Chat PASS. Focused Chat now waits for chart/indicator readiness after switching timeframe, retaining all original assessment assertions. The first concurrent canonical run timed out restarting its isolated backend; the unchanged full command rerun sequentially PASSed, including that restart, paper bot and offline voice. Details/failures in docs/verification.md; dropdown evidence docs/evidence/workspace-help-1796505639601 and docs/evidence/running-chart-1796504950766. No repeat paid provider or physical microphone test for this UI change.

## December 5 — compact Chat and voice information (prompt 94)

On codex/ai-assisted-interaction, Chat now starts/reset empty instead of showing a descriptive assistant card; available questions stay in its existing info control. Live voice's existing info also contains the selected saved decision's analyst/reviewer/outcome/fill details. Shorter record labels preserve actual option IDs, and the empty idle player/playback text is hidden while the audio element remains mounted. Genuine replies/captions, Start/End, errors, microphone status and active context timestamps stay visible. Prior uncommitted AI work is preserved; no backend/dependency/data changes or commit/push.

Build, focused Workspace/info desktop/mobile/keyboard and actual read-only dashboard checks PASS. Actual clean/open-audit evidence: docs/evidence/running-chart-1796503889290; mobile: docs/evidence/workspace-help-1796503908975/chat-mobile-clean.png. Existing message-count assertions now count only genuine assistant replies. All four complete/focused browser groups PASS in check-1796503969966-35300, none unrun, including the canonical SmokeTest/native audio, strategy, Chat and comparison/New chat isolation. No source changes during the run; zero failed checks for this presentation task. Normal services remain backend 40252 and Vite 22864. No repeat paid voice/provider call for this presentation change.

## December 5 — AI-assisted interaction implementation (prompt 93)

Student approved prompt 92's plan. On codex/ai-assisted-interaction, implemented shared bounded read-only context, corrected Strategy-versus-legacy saved outcomes, one SDK inspection tool and no-chart general Chat fallback, and current-workstation Live voice with optional saved decision, captions/media/finalization/error/cleanup controls. No package, schema or worker changes. Private manual state remains excluded; Chat/voice cannot trade. Changes are uncommitted for student review.

Focused shared-context/Chat/native-WebRTC voice checks PASS after recorded corrections. Actual real two-way Live API speech test PASS on first attempt; no second paid attempt: docs/evidence/voice-live-1796501468442 contains real returned audio, recognized questions/answers and measured RTP/playback. Fixture facts were $99,520 cash after four $120 shares, then a stale-source skip. Physical microphones/speakers remain untested. All 19 groups PASS in check-1796501953494-8184, including the full canonical browser run. Final bounded saved-SMA/readout additions also PASS all 15 core/build groups (check-1796502627922-37876) and focused Chat/native voice browser checks. Earlier full failures from empty base-URL fallback and a concurrent Vite reload are corrected and logged. See docs/ai-assisted-interaction.md and verification.md. Normal backend has been restarted as PID 40252 on port 8000 with the private configuration, one worker and production schema 7; Vite 22864 remains on 5173. All existing account/decision records are unchanged and the bot is stopped. Read-only actual-dashboard check PASS after adding the proper saved-SMA readiness wait; evidence docs/evidence/running-chart-1796503014297. No source changes remain unverified.

## December 5 — AI-assisted interaction planning only (prompt 92)

Current branch is codex/ai-assisted-interaction, from main 9918adc. The student requests a requirements-checked plan and expressly prohibits implementation before approval. Read docs/ai-assisted-interaction-plan.md for source-grounded chat/vision/voice status, corrected Strategy outcome grounding, minimal shared context/SDK/WebRTC changes and automated real-provider speech verification using synthetic microphone input. Existing vision has real-model evidence; voice has transport/UI and historical mocks/cancellation only, not a verified audio conversation. Physical microphone/speaker behavior cannot be asserted without testing. No runtime source, packages, services, data or Git refs changed during planning; no provider/audio test was run. Await student approval before starting implementation or paid verification.

## December 5 — feature published and integrated into main (prompt 91)

The student explicitly approved committing/pushing codex/decision-api-bot and merging/pushing main, superseding earlier no-commit/no-push restrictions. Commit b0287d09c045e5148824a28a2c41e01b48d14bef contains the reviewed Decision API paper bot, information controls, chart market-status layout, documentation/prompts and evidence. Feature push succeeded, main fast-forwarded from f331cb4 without conflicts, and main push succeeded. Both remote heads were independently verified at b0287d0 before this documentation-only completion record. The feature branch is retained; the current checkout is main. Consult Git/completion report for the final documentation commit and remote main head.

All 13 core/build groups PASS again in check-1796448451225-38716. The complete final browser SmokeTest and actual running-app checks already passed on this application source (prompt 90); focused strategy/chat/comparison passed in prompt 89. The staged audit covered 152 files and found no forbidden local-data paths or local-secret matches; largest file 1.52 MiB. No dependency install or application-source change was needed for publication. Local secrets, production/recovery databases and running services were preserved. Hosted checks are triggered by pushes; no hosted pass is claimed by this publication record.

## December 5 — chart market status and details (prompt 90)

History freshness, regular-session/next-open details and saved-candle loading notices now appear in Market details → Feed status. Beside AAPL Chart, the existing backend exchange status renders red Market Closed or green Market Open. Unknown status/Replay do not imply an open or closed live session. Main-chart errors and empty-chart feedback remain available. Only frontend presentation/browser checks/docs changed; prior student work is preserved.

Production build, focused layout/mobile/status-color checks, actual read-only running-app checks and full canonical `node scripts/smoke-test.mjs` PASS. Full regression retains backtest, private paper account, Replay, Decision API, stream/reconnect, twenty SMA presets, native SQLite and automated-paper-bot guards. Constructed stream visible p95 144ms. New fixture evidence: docs/evidence/market-notices-1796447366598; actual cached-history evidence: docs/evidence/running-chart-1796447231406. No fresh Yahoo/live-model claim. No commit or push.

## December 4 — compact Workspace information controls (prompt 89)

Current frontend work on codex/decision-api-bot adds shared FeatureHelp.js and moves static descriptions into small info buttons throughout setup/strategy/assessment/bot/backtests/manual trading/candle/feed/chat/voice. In-flow information supports click/Enter, Escape-first dismissal/focus return and outside dismissal. Controls are grouped to fit desktop/mobile. Dynamic readiness/errors, market/account values and factual decision results remain visible; backend/data/trading contracts are unchanged. Existing bot/restart work is preserved and remains uncommitted.

Build, focused Workspace/help/keyboard/mobile/draft-preservation checks and actual read-only running-app checks PASS. All four browser groups PASS in check-1796446098944-37396, including the complete canonical SmokeTest and focused strategy/chat/comparison. The new info checks cover ten sections, pointer/Enter/Escape/outside dismissal, in-flow sizing, desktop/mobile, preserved drafts/chart and zero model/trade actions. Earlier test-setup/obsolete-selector failures and corrections are retained in verification.md. Actual evidence: docs/evidence/running-chart-1796446047109, including clean/open Decision analysis. Existing normal backend/frontend remain running; no production assessment, account operation or provider call was made. No commit or push is authorized.

## December 4 — normal services restarted (prompt 88)

The student requested restarting the frontend/backend. Current normal services are backend PID 10508 on 127.0.0.1:8000 (one Uvicorn worker, production market.db and backend collector) and Vite PID 22864 on 127.0.0.1:5173. Private configuration was loaded without printing values. Schema 7 startup, direct/proxied health, frontend HTTP 200 and bot stopped status passed. The ignored consistent pre-restart backup passed integrity; all existing account/decision/snapshot IDs were preserved. Actual read-only Chrome/SQLite chart checks passed, including interval switching, reload, pixels/values and local socket, without account or model operations. Evidence: docs/evidence/running-chart-1796441873513. These PIDs supersede older service entries below. All code remains uncommitted; the bot requires explicit Start.

## December 4 — Strategy paper bot implementation (prompt 87)

Current branch is `codex/decision-api-bot`, based on main f331cb4. Student authorizes implementing prompt 86's plan with sequential checks and AutoLoop, without commit/push. Existing plan/prompt records are preserved. The implementation adds migration 7, persistent Strategy cycle/performance audit, single owner session, existing PNG/analyst/reviewer/Python reuse, fresh-source immediate fills through shared accounting and Start/Stop/results in Decision analysis. Manual paper trading, ordinary assessments/chat, Replay, backtests and archive write retirement remain separate. Restart never resumes the bot. See [paper bot guide](../docs/paper-bot.md).

All 17 core/build/browser groups PASS on the final application source in check-1796432923305-6536, including the canonical complete SmokeTest, four accounting/session cases, 21 bot/API cases and focused strategy/chat/comparison browser groups. The deterministic bot check proves the delayed-status ownership fix, buy/close/wait/provider and stale-source skips, exact SQLite balances, duplicates, SMA200 readiness and restart/manual isolation. Evidence and the two earlier full-run failures/corrections are recorded in verification.md. Production services/database, recovery copy and credentials have not been changed; no real provider or live-source acceptance claim is made. Keep all changes uncommitted for student review and preserve all IDs.

## December 4 — feature integrated into main (prompt 85)

The student explicitly requested switching to main, merging the feature branch and pushing main. Clean preflight/fetch confirmed main and origin/main at 02a2e61, with codex/decision-api and its remote at ec3266e. Main was an ancestor of the feature branch. `git switch main` and `git merge --ff-only codex/decision-api` passed without conflicts, integrating both reviewed feature commits e0db5cc and ec3266e. Current checkout is main; the feature branch is retained.

Application code is identical to the verified feature tip. The fifteen passing core/build/browser groups and actual SQLite-backed app checks below remain applicable; tests are not repeated for Git integration and documentation alone. README, this handoff, verification and prompt records identify the main integration. Consult Git and the completion report for the final documentation commit and remote synchronization. Local secrets, production/recovery databases and running services were not changed by the integration. Historical branch/no-main-merge restrictions below are superseded by prompt 85.

## December 4 — SMA grid publication approved (prompt 84)

The student explicitly authorizes committing and pushing prompt 83's completed indicator grid on codex/decision-api. This supersedes that entry's pending-review/no-commit status. Preflight fetch confirmed local/remote feature branch agreement at e0db5cc; pending file/credential scans and evidence JSON validation passed. All fifteen recorded core/build/browser check groups and the actual running-app check passed on this application source. Publication adds only prompt/handoff/verification documentation; no application or dependency change and no repeat of the already passing suite. Consult Git and the completion report for the resulting commit/upstream state. No merge into main is requested.

## December 4 — SMA preset grid (prompt 83)

New uncommitted work on codex/decision-api after published e0db5cc replaces Indicator setup's type/name/window/create/update/delete forms and cards with twenty SMA toggle buttons. Four rows of five cover 10–200 in increments of 10. Clicking adds/removes the saved average, with no selection-count limit. The grid is the complete setup control surface; errors and accessible state remain visible. Indicator values now appear in Market details / Inspect candle. SMA strategy, Decision analysis, Backtesting and other menus remain intact.

The existing backend APIs/storage/calculation contract is unchanged. Queued independent clicks and context/mutation guards protect Live/Replay and interval changes; toggle-off removes duplicate windows and clears any affected applied strategy pair. Legacy saved custom configurations and historical IDs/JSON remain compatible and are not silently migrated/deleted. No production data or dependency change, commit or push for this task.

Focused `node scripts/smoke-test.mjs --indicators-only` passed through real Chrome and native isolated SQLite, including all twenty means/series/selections, 4x5 desktop/mobile layout, queued clicks, keyboard, errors, duplicates, reload, timeframe race, Replay/warm-up, frozen history and zero orders/fills/model calls. Evidence: docs/evidence/sma-grid-1796424103112. Two initial harness corrections (Enter event text and 200-bar capture limit) are retained in docs/verification.md. Full runner core/build groups passed; browser completion and actual running-app results are recorded in the final prompt-83 verification entry. Old 1/2/3-candle math cases use explicit API fixtures; native SQLite Decision verification selects actual grid buttons 10 and 20.

Final status: all fifteen check groups passed across check-1796424700164-37412 (eleven core/build) and check-1796425248384-16396 (four browser). The expanded grid needed its own bounded child instead of sharing the older SQLite Decision child's 120-second budget; that failed orchestration run and correction remain logged. Full grid evidence in the final run: evidence/sma-grid-1796425386789. Native SQLite Decision/paper/backtest/Replay/feed/reconnect, strategy, chat and comparison/New chat all passed; constructed visible p95 229 ms. Actual running-app read-only --running-chart also passed, including the served twenty-button grid/state and live app's cached SQLite chart. Evidence: docs/evidence/running-chart-1796425429553/actual-sma-grid.png. Existing normal services on 5173/8000 remain running, no restart required. Production indicator/account/decision/order/fill counts were unchanged. Syntax/JSON/whitespace checks passed; nothing staged, committed or pushed. The previous commit authorization (prompt 82) concerned the already published package; this new prompt-83 change remains uncommitted for review.

## December 4 — publication authorized (prompt 82)

The student has reviewed the completed changes and explicitly requested committing and pushing the current codex/decision-api branch. This supersedes the pending-review/no-commit state in the historical entries below. Scope includes Feature 1, readiness/numeric evidence fixes, Workspace Draft A, adaptive chart scaling, the stream lifecycle repair, tests, docs/prompts and retained safe verification evidence. No merge to main is requested. Existing 15-group passing checks and actual SQLite-backed browser results remain the application validation; publication changes only documentation. GitHub fetch succeeded; remote main is 02a2e61 and the feature branch did not yet exist remotely at preflight. Consult Git for the final publication commit and upstream state. Local secrets, market databases, recovery copies, backups and runtime check directories remain ignored.

## December 4 — chart-loading repair (prompt 81)

The actual chart failure was backend starvation: frontend 5173 returned 200, but all FastAPI routes timed out and PID 11248 consumed a full CPU core. Pinned yfinance 1.8.0 repeats a cleanly exhausted socket iterator without yielding. A bounded reproduction confirmed 1,000 iterations without the scheduled loop callback running. backend/yahoo_stream.py now receives one subscription lifetime and returns normal close to the existing supervisor's delayed reconnect; cancellation closes the client and awaits heartbeat cleanup. Private socket/decoder access is confined to this compatibility adapter and must be reviewed with dependency upgrades. No dependency installation or version change.

Normal backend is now PID 31856, one worker, production backend/data/market.db and normal backend-owned collection; frontend PID 38672 remains on 5173. The ignored pre-repair consistent backup passed integrity_check. Read-only baseline comparison found zero missing account/Strategy-account/decision/snapshot IDs and unchanged observation/receipt/candle counts. Health returned 200 and CPU dropped from 2.03 to 0.078 CPU seconds per two-second sample. Credentials stayed private. Previous service PIDs below are historical.

Actual-app `node scripts/smoke-test.mjs --running-chart` passed against saved production SQLite through Chrome: painted candles, 1m/5m switching, reload, exact API/UI/SQLite values, connected local socket and no browser exceptions or account/decision/order writes. Evidence: docs/evidence/running-chart-1796421128398. Upstream market_closed and cached December 4 Yahoo history are explicitly distinguished from fresh live-source acceptance. Eleven core/build groups passed including the four new lifecycle tests; browser regression completion is recorded in the final prompt-81 verification entry. The first full run exposed a backtest test wait accepting the pre-reload document; a document marker fixes only that synchronization race. Preserve the recorded failures and all earlier uncommitted work; nothing has been staged, committed or pushed.

Final regression status: all 15 groups passed across check-1796421241945-34720 (eleven core/build) and check-1796421457597-40080 (four browser groups after the test-wait correction). Canonical full SmokeTest, strategy, chat and comparison/New chat all passed; constructed stream visible p95 119 ms. The native SQLite Decision check is included. Actual-app evidence remains separately labeled above. Node syntax/evidence JSON/whitespace checks passed; branch/HEAD remain codex/decision-api / 02a2e61. No real model or voice test, dependency change, commit or push for this repair.

## December 4 — adaptive chart scaling (prompt 80)

The student explicitly accepted restoring the original automatic fitting behavior for readability, superseding prompt 73's permanent y-axis lock. Chart prices now fit visible candles automatically, including zoom/pan/live updates. Manual axis scaling remains native; Auto price restores automatic prices without changing time, and Fit chart fits all loaded bars on desktop/mobile. Default minimum candle spacing is 0.5 instead of 5; explicit Fit can reduce it further for a complete loaded-data overview. Workspace resizes and frozen captures preserve automatic/manual mode and manual ranges.

Initial/programmatic/explicit fitting no longer triggers older-history paging. Actual chart wheel/drag/touch navigation arms the existing bounded older-page path. This preserves the recent-window startup behavior and avoids extra work when fitting. No backend/model/account/database/dependency behavior was changed; all earlier uncommitted work remains intact on codex/decision-api.

Build, chart-only, Workspace/indicator, native SQLite Decision and the complete canonical browser SmokeTest all passed. New chart evidence: docs/evidence/chart-scaling-1796418478419; full-run chart evidence: docs/evidence/chart-scaling-1796418769839; final SQLite evidence: docs/evidence/decision-sqlite-offline-1796419040652. These cover cents-wide-to-$50 price expansion, 3,000-bar desktop/mobile fitting, actual native gestures, manual/automatic reset/capture modes and explicit-versus-navigation paging. The final complete run also passed backtests/restart, Replay, manual trading/capture privacy, Decision reset/recovery, continuous feed/reconnect and constructed stream stress (visible p95 302 ms), with seven stub model calls. Earlier failed preflight/restart/child runs and correction cycles remain in the prompt-80 verification entry; none of their timeouts/assertions was weakened. Normal frontend/backend health and adaptive module serving passed on 5173/8000 without a restart. No backend/dependency/production data change, paid model call, commit or push.

## December 4 — Workspace Draft A implemented and verified

Prompt 79 approves the reviewed/generated Draft A and requires all current functions to remain intact. The app now has five horizontal plain SVG icon menus: Watchlist, Indicators, Paper trading, Market details and Chat. One right-side desktop dock opens at a time; closing expands the same chart. Indicators groups setup/selected values, SMA strategy, Decision analysis and Backtesting; Market details groups candle inspection and feed diagnostics. Chat contains the existing conversation/tools and saved-decision voice/audio controls. Mobile places the full-width tool panel below the icon row and above the chart. Escape/close/icon toggling, keyboard tabs/focus, preserved drafts/results/audio, refresh-to-closed and chart pan/price zoom were verified. Existing chart/Replay/history, accounts, model/API and backend contracts were preserved. See docs/workspace.md.

Verification: all ten core/build groups passed in check-1796412959981-22744. After correcting one feed-test crosshair/inspector assumption, all four browser groups passed in check-1796415261576-38152: canonical full SmokeTest, strategy, chat and comparison/New chat isolation. The native SQLite Decision regression remains inside the full SmokeTest. Full constructed feed visible p95 was 196 ms; independent focused feed rerun was 132 ms. Initial build cwd failure and failed browser/correction results remain in docs/verification.md. Actual desktop/mobile/menu evidence: docs/evidence/workspace-draft-a-1796412911805; focused indicator CRUD/deletion/SQLite/Replay checks also passed. Voice controls/state were retained; hardware/provider two-way voice and the separate Yahoo acceptance trace remain unverified.

Frontend 5173, frontend-proxied/backend 8000 health and the new served navigation module returned HTTP 200. Existing services required no restart for this frontend-only change. Branch remains codex/decision-api, HEAD 02a2e61, with previous Decision API work preserved and all work uncommitted/unstaged for student review. No dependency installation, manifest/lockfile change, production database/account mutation, paid model call, commit or push occurred for this Workspace change.

## December 4 — Decision setup and SQLite evidence fixes

Prompt 78 authorizes both diagnosed corrections, regression tests and actual SQLite-backed verification, with no commit before student review. Backend snapshots/analysis reject missing/invalid SMA pairs or insufficient completed history with typed 422 decision_setup_required and both roles not_run. The UI explains readiness, opens the existing indicator controls and blocks premature model requests. General chat context remains available without ready SMAs. Failed/unrun roles no longer appear as empty Missing answers. New evidence hash format 2 canonicalizes integral floats/integers without rounding real revisions; verified legacy archives remain immutable.

All ten core groups passed, including 13 API tests, four new readiness tests and the frontend build. The complete offline SmokeTest passed after the recorded correction cycles, including the new native SQLite/Chrome regression with CSV disabled; constructed visible stream p95 was 93 ms. The focused browser chat regression also passed. Real gpt-6-luna analyst/reviewer verification against an isolated read-only backup of recorded project history passed: dec_4e5a6abd76e94262986767df404f81e9, wait/upward/sufficient, reviewer reject_unsupported_signal. Python correctly blocked the inconsistent wait proposal; current evidence remained valid, UI/SQLite/PNG matched, and account/orders/fills were unchanged. Evidence: docs/evidence/decision-sqlite-live-1796410285116. Full correction-cycle details are recorded in the prompt-78 verification entry; earlier passes below are historical.

Normal backend restarted as PID 11248, one worker on 8000, production SQLite and normal backend-owned feed; frontend PID 38672 remains on 5173. Backend/frontend/proxy health returned 200. The normal database still has no 1m SMA pair: a nonpersisting setup request returned the intended 422 guidance with analyst/reviewer not_run. The student must configure two different SMAs and choose a completed candle; tests did not add indicators or decisions to production. All work remains uncommitted on codex/decision-api. No dependencies, manifests or lockfiles were changed by these fixes.

## December 3 — authentication diagnosis follow-up

Prompt 77 identified the exact upstream HTTP-401 code as `expired_secret_key` using read-only requests and sanitized diagnostics. Local key formatting/loading and the official provider URL are correct. The student replaced only OPENAI_API_KEY privately in the ignored root .env and replied Ready; no key was supplied through chat. Read-only authentication returned HTTP 200. Safe fixed error guidance and credential-redaction checks passed, as did all 11 isolated Decision API tests. The normal backend was restarted as PID 36024 with the new key privately loaded; frontend 5173 and backend/proxy health are healthy. Bounded real-model browser verification then passed: gpt-6-luna analyst wait/downward/sufficient and reviewer accept, matching UI/SQLite answers and decoded PNG hash, with zero orders/fills. Evidence: docs/evidence/decision-api-live-auth-20261203/observed.json. This resolves the authentication/live-image-model blocker mentioned in the earlier historical sections below; it does not close Yahoo streaming, authenticated SDK-chat or voice acceptance. All work remains uncommitted.

## December 3 — Decision API implementation

The student authorized Feature 1 of the reviewed plan. Current branch is `codex/decision-api`, created from fully pushed main `02a2e61`. The earlier chart-navigation package was committed and fast-forward merged into main, then main was pushed and its GitHub hash verified. The historical publication-preparation sections below are superseded.

Feature 1 adds a separate backend-owned Strategy paper account, schema-6 migration, actual account/version evidence, full-quantity and share-limit checks, fact-based explanation, current validity/expiry, request idempotency/recovery and Decision Analysis controls. The manual page account remains private and resets on refresh. Saved new assessments intentionally include the **separate Strategy account**, superseding only the former hypothetical-reference assessment design. Archived ledgers and old write routes remain untouched. All new responses explicitly disable execution; Features 2 and 3 are not implemented by this task. See `docs/decision-api.md`, prompt 76 and the latest verification entry for authoritative scope and observed checks. Work remains uncommitted for student review. Final local verification: all ten core groups and the complete offline browser SmokeTest passed (11 Decision API tests; constructed stress visible p95 182 ms). The bounded real-provider attempt returned HTTP 401; live model acceptance needs a valid private backend credential. Backend PID 1864 serves schema 6 on port 8000; frontend remains on 5173. A verified ignored pre-migration backup exists, and read-only comparison found zero missing old observation/receipt/decision/snapshot/account IDs. No Strategy account is created by startup or GET. Final evidence and failed correction cycles are in the prompt-76 verification entry.

## December 3 publication preparation

This note supersedes the earlier pending-publication objective below. The student has now requested committing the chart-navigation package on `paper-trading-refinement`, switching to `main` and merging the feature branch locally. At preparation of this commit, `git fetch origin --prune` succeeded, the feature branch matched its remote, and both local and remote main were ancestors of the feature branch. No push was requested. Consult Git for the resulting commit/branch state; the December 2 inventory below is a historical pre-publication snapshot.

The complete offline browser SmokeTest passed again during prompt 74 on December 3, with isolated fixture databases and model doubles (visible stress p95 29 ms). Prompt 75 repeated syntax, build, whitespace, evidence-JSON and pending-file credential/category checks. Current service restart details are in the prompt-74 verification entry; the December 2 PIDs below are superseded. The Decision API / automated paper bot / AI-interaction proposal has been reviewed in chat only: implementation approval is still pending, and no part of that proposal is implemented by this commit. All existing account/privacy boundaries and real-source/voice acceptance gaps remain in force.

Updated December 2, 2026 (America/New_York). This document was rebuilt from the checked-out repository, Git/remote state, retained evidence and read-only service checks. It is intended for an agent with no access to the preceding conversation.

## Current objective

Protect and hand off the uncommitted prompts 70–73 chart-map/navigation package on `paper-trading-refinement`. The latest requested behavior is:

- the chart uses a seamless light-blue nautical map tile with subdued islands and no boats;
- horizontal Shift+wheel navigation moves the chart/map without changing candle width, visible logical span or the right-price-axis range;
- candles may leave the vertical viewport instead of triggering an automatic fit;
- deliberate time-axis or price-axis scaling remains available, and a manually selected price range remains stable during later horizontal navigation; and
- all existing market, indicator, strategy, manual-account, backtest, chat, capture and responsive behavior remains intact.

The package is implemented and locally verified but is **not committed or pushed**. Student review is required before publication. A separate earlier request to close the Part 4.1 acceptance gate is still incomplete: the real regular-session Yahoo source-message chain has not been captured.

## Important user decisions and product boundaries

- Keep the UI simple and pirate-map themed. The supplied tan/blue images were references only and are not project assets. Generated artwork must contain no boats; the chart retains bright-green bullish and red bearish candles.
- Workspace tools remain in the sidebar (before the chart on mobile), nothing goes below the chart, the header OHLC strip stays removed, and all nine Workspace sections start collapsed but remain manually expandable.
- Saved indicators can be created, updated and deleted. Deleting an applied SMA resets that pair/markers but does not rewrite frozen assessments or backtests.
- Manual paper trading is a page-only `$100,000` account with one Shares field, Buy/Sell, transactions and an average-entry line. Refresh resets it. Do not restore persistent manual-account writes or automatic paper execution. Archived SQL account/automation records and IDs must remain intact.
- Assistant output is advisory. Rule questions, explicit chart assessments and ambiguous questions are distinct; “Should I wait?” requires clarification. The assistant has no trade tool. Saved assessments use a disclosed hypothetical flat `$100,000` reference and exclude private page-account state.
- Replay is read only. Backtests use isolated accounts and frozen datasets. No result is a future-profit or calibrated-probability claim.
- Never enable live brokerage execution without a separately reviewed requirement and safeguards.
- Reuse the installed Python environment. Do not install packages or change manifests/lockfiles without the `AGENTS.md` CHECK/TAKE ACTION/VERIFY approval procedure.
- Production data is `backend/data/market.db`; preserve the legacy recovery copy, IDs and schema history. Fixtures must use a separate `MARKET_DATABASE`, one Uvicorn worker and the backend-owned collector. Keep full-history scans out of normal tick/chart paths.

## Architecture and important-file map

### Runtime and data ownership

Vue/Vite serves the workstation and proxies HTTP/WebSocket traffic to FastAPI. One Uvicorn worker owns the central SQLite lock, backend-lifetime collector and shared services. Browser tabs subscribe; they do not own collection.

- `backend/main.py`: FastAPI composition, routes, startup/shutdown and write coordination.
- `backend/database.py`, `market_store.py`, `candle_store.py`, `write_coordinator.py`, `live_candles.py`: central database path/migrations, observation/receipt audit, current candles/revisions, short serialized writes and collection.
- `backend/yahoo_stream.py`, `yahoo_history.py`, `daily_history.py`, `interval_history.py`, `recorded_history.py`, `timeframe_history.py`, `replay_session.py`: live source, provider reconciliation, bounded history and read-only receipt-order Replay.
- `backend/indicators.py`, `sma_engine.py`: saved indicator configuration plus shared batch/incremental SMA/crossover rules.
- `backend/accounting.py`, `paper_session.py`, `frontend/src/paperSession.js`: pure cent accounting and page-only manual state. `backend/paper_trading.py` is retained for archived-ledger access/regression compatibility.
- `backend/simulation_account.py`, `backtesting.py`, `backtest_store.py`: causal isolated simulations and immutable run-scoped storage.
- `backend/decisions.py`, `chat_agent.py`, `voice.py`: frozen analyst/reviewer records, bounded process-local SDK conversations and optional read-only saved-record voice.

SQLite schema 5 separates market audit/current state, native interval history, indicator configuration, saved assessments, archived paper tables and isolated backtest tables. Nullable volume means unknown, not zero. Completed Yahoo bars replace corresponding OHLCV; they do not manufacture observations or get added to source-volume deltas.

### Frontend and current chart work

- `frontend/src/main.js`: workstation state, history/WebSocket flow, Workspace, indicators, strategy, manual account, assessment/chat integration.
- `frontend/src/chartAdapter.js`: one Lightweight Charts instance; candles, volume, indicators, markers, capture, position line, map synchronization and prompts 70–73 navigation behavior.
- `frontend/src/style.css`: parchment shell and light nautical chart presentation.
- `frontend/src/assets/parchment-map-texture.jpg`: committed generated parchment texture.
- `frontend/src/assets/chart-ocean-texture-seamless.png`: **untracked** 1024×1024 exact-edge PNG replacing the tracked/deleted `chart-ocean-texture.jpg`.
- `frontend/src/historyCache.js`, `smaStrategy.js`, `paperSession.js`, `BacktestPanel.js`: bounded cache, preview policy, page-only account and backtest UI.

The current chart implementation uses `timeScale.fixRightEdge`, position-only `scrollToPosition`, one visible-logical-range subscription and CSS variables `--chart-map-size`/`--chart-map-x`. It locks the right price scale after an intentional fit, temporarily autoscaling frozen captures and intentional dataset/timeframe replacements before restoring/relocking the user's range.

### Verification and acceptance tooling

- `scripts/smoke-test.mjs`: canonical offline real-browser SmokeTest; starts/stops isolated FastAPI, Vite, Chrome and disposable SQLite.
- `scripts/workspace-layout-checks.mjs`: exact prompts 72–73 regression for horizontal movement, logical span, y-axis range and manual price zoom.
- `scripts/check-project.mjs`: 13-group package/reference/accounting/API/memory/policy/build/browser runner.
- `scripts/indicator-delete-browser-checks.mjs`, `paper-session-browser-checks.mjs`, `backtest-browser-checks.mjs`: focused retained workflows.
- `scripts/capture-part-4-1.mjs`, `scripts/part-4-1-db-evidence.py`: committed real-source/stale acceptance capture and read-only SQLite trace verifier.
- `docs/verification.md`: append-only dated commands, passes, failures and corrections.
- `docs/assignment_instructions.md`: authoritative Part 4.1 acceptance wording and remaining gate.
- `prompts/README.md`, `prompts/61-73*.md`: decision/scope history; later prompts supersede earlier behavior where they conflict.

Read first: `AGENTS.md`, this handoff, `README.md`, `docs/design-pipeline.md`, the tail of `docs/verification.md`, `prompts/70-73*.md`, `frontend/src/chartAdapter.js` and `scripts/workspace-layout-checks.mjs`.

## Git, branches and review boundary

Read-only checks on December 2 observed:

- Current branch: `paper-trading-refinement`.
- HEAD: `d8f69b8cb52011a203813f8020f977e8edb80106` — `Refresh docs and redesign pirate map workstation`.
- Upstream: `origin/paper-trading-refinement`; local and actual remote both equal `d8f69b8` (`git ls-remote` verified, and `HEAD...@{upstream}` is `0 0`).
- Configured remote: `origin` → `https://github.com/Vinnyfio04/plunderers-port-app.git` for fetch/push.
- Actual remote branches: `main` at `3c02eb9`, `paper-trading-refinement` at `d8f69b8`, `ui-rework` at `3866209`, `workplace-chatbot` at `b18bb1c`.
- Local `main` is `df90678`, tracks `origin/main`, and is 7 commits ahead/0 behind. Do not accidentally publish it. The current feature is 2 commits ahead/0 behind local `main`, and 9 ahead/0 behind actual remote `main`.
- `ui-rework` and `workplace-chatbot` match their upstream branches.
- No staged changes.
- Working tree is **dirty**: 7 tracked paths differ and 62 files are untracked after this handoff refresh.

Tracked working-tree differences:

- modified: `docs/verification.md`, `frontend/src/chartAdapter.js`, `frontend/src/style.css`, `handoffs/current.md`, `prompts/README.md`, `scripts/workspace-layout-checks.mjs`;
- deleted: `frontend/src/assets/chart-ocean-texture.jpg` (recoverable from Git).

Untracked scope:

- `frontend/src/assets/chart-ocean-texture-seamless.png`;
- `prompts/70-scroll-and-zoom-map-background.md` through `73-lock-price-axis-during-horizontal-scroll.md`;
- retained prompt-70–73 browser evidence under timestamped `docs/evidence/workspace-sidebar-*`, `indicator-delete-*`, `backtest-step6-*` and `paper-session-*` directories (62 untracked files total including the asset/prompts).

Do not clean, reset, discard, commit or push this package without student review. Review duplicate/partial evidence directories deliberately before staging; failed/earlier runs are documented and must not be silently relabeled as final evidence.

Relevant recent commits:

- `d8f69b8` — documentation refresh, Part 4.1 tooling/evidence and pirate-map redesign (prompt 69 publication).
- `a7e31e4` — page-only paper trading, indicator deletion and collapsed Workspace refinements.
- `df90678` — local merge of `workplace-chatbot` into local `main`; local main was not pushed by that task.
- `b18bb1c` — SDK chat, shared SMA/accounting, isolated backtesting and Workspace improvements.
- `3866209` — Plunderer's Port branding/header image.

## Completed work

### Published through `d8f69b8`

- Continuous recorded market storage/history/Replay with bounded queries, source/status disclosure and schema 5 safeguards.
- Indicators, explicit SMA strategy preview, shared SMA/crossover/accounting, persistent isolated backtests and browser/CI harnesses.
- Backend SDK rule/assessment/comparison chat with frozen evidence and no trade route; optional saved-record voice endpoint.
- Page-only `$100,000` manual account, Buy/Sell transactions, average-entry line, persistence/privacy guards and archived legacy write retirement.
- Indicator deletion; all nine Workspace sections collapsed on refresh; chart last; header OHLC strip removed.
- Pirate-map shell/chart redesign using original optimized assets, light readable ocean palette and bright-green bullish candles.
- Part 4.1 capture/verifier tooling plus actual closed-market/stale-source evidence. This tooling is published; the live half of the gate is not complete.

### Implemented locally after `d8f69b8` (uncommitted)

- Prompt 70: replaced the static JPEG with one exact-edge seamless PNG; map position follows horizontal navigation and map scale follows explicit time zoom.
- Prompt 71: added the newest-candle right-edge constraint. Student testing showed this alone did not fix Shift+wheel zoom.
- Prompt 72: replaced `setVisibleLogicalRange` wheel panning with position-only `scrollToPosition`, preserving visible logical span/candle width.
- Prompt 73: locked the right-price range during horizontal navigation, allowed candles to leave the viewport, retained deliberate price-axis scaling, refit/relocked intentional dataset changes and preserved capture behavior.
- Added a real Chrome regression that verifies both axes before/after horizontal movement and verifies manual price-axis scaling remains available and stable.

This handoff request changed only `handoffs/current.md`; it did not change application code, dependencies, Git refs/history/remotes or running services.

## Verification already run and observed

### Latest prompts 72–73 source/build checks

- `node --check frontend/src/chartAdapter.js` — PASS.
- `node --check scripts/workspace-layout-checks.mjs` — PASS.
- `npm --prefix frontend run build` — PASS on the prompt-73 source: Vite 8.3.7, 22 modules, 696 ms; CSS 33.82 kB (7.74 kB gzip), JS 318.30 kB (106.29 kB gzip), seamless PNG 2,311.96 kB.
- `git diff --check` — PASS; Git prints only the existing LF→CRLF notice for `prompts/README.md`.

### Exact prompts 72–73 browser regression

- `node scripts/smoke-test.mjs --layout-only` — PASS against isolated FastAPI/Vite/real Chrome.
- Real Shift-modified wheel events moved map x `1555.05px → 140.52px → 1555.05px` while visible logical span stayed exactly `1.360802`, y-axis range stayed exactly `8–13`, and map size stayed `1804px`.
- A deliberate price-axis drag changed the range to `6.861588084621952–14.138411915378047`; a later horizontal scroll preserved that range exactly.
- Final focused evidence: `docs/evidence/workspace-sidebar-1796148887929/observed.json` and `docs/evidence/indicator-delete-1796148888893/observed.json`.

### Latest complete application SmokeTest

- `node scripts/smoke-test.mjs` — PASS, exit 0, after prompt 73.
- It repeated the exact two-axis/manual-zoom regression and passed migration/owner-lock/million-candle indexed checks, provider failure/catch-up, Workspace, indicator deletion, backtest save/restart/rerun, Replay SMA, manual chart capture, visible provider 503, page-only account/privacy/reset, 1,950-candle cached history, backend restart/reconnect and zero-order safeguards.
- Browser stress processed 100 observations at 100/s with visible p95 86 ms (fixture result, not a production performance guarantee).
- Evidence: `docs/evidence/workspace-sidebar-1796148971176/`, `indicator-delete-1796148971954/`, `backtest-step6-1796149012046/`, `paper-session-1796149017233/`.
- These checks use constructed offline fixtures and provider/model doubles; they do not prove actual Yahoo live streaming or an authenticated model call.

### Earlier retained checks

- `node scripts/check-project.mjs` — all 13 groups passed in one local run on November 20 before the pirate-map work; reviewable report: `docs/evidence/paper-session-1795209458074/full-checks.json`. This runner was **not rerun after prompts 70–73**.
- Hosted GitHub Actions run `44980418264` completed successfully for `a7e31e4`, including full-check and artifact-upload steps. This does **not** verify `d8f69b8` or the current uncommitted package; no newer hosted result is recorded in the repository.
- Prompt 68 ran `node scripts/smoke-test.mjs` successfully after the main pirate-map redesign. Prompt 70 also ran the complete SmokeTest successfully after the seamless tile/map synchronization.

### Part 4.1 acceptance tooling

- `node --check scripts/capture-part-4-1.mjs` — PASS.
- `python -m py_compile scripts/part-4-1-db-evidence.py` — PASS (later read-only runs use `-B`).
- `python -B scripts/part-4-1-db-evidence.py --database backend/data/market.db summary` — PASS in read-only URI mode.
- `node scripts/capture-part-4-1.mjs --mode=stale --reuse-existing --timeout-seconds=30` — PASS on November 29. The browser showed the November 27 cached candle/volume, upstream `market_closed`, source age 193,191 seconds and local FastAPI socket `connected`; production row counts/IDs were unchanged. Evidence: `docs/evidence/part-4-1-stale-1795995529588/`.
- `node scripts/capture-part-4-1.mjs --mode=live --reuse-existing --timeout-seconds=30` — expected refusal while XNYS was closed; no qualifying message was accepted. Evidence: `docs/evidence/part-4-1-live-1795995570020/`.

No application test was rerun for this handoff-only request. The commands/results above come from `docs/verification.md` and retained evidence, which were inspected rather than rewritten.

## Active services observed December 2

The handoff inspection did not start, stop or restart services.

- Frontend: PID 1688, listening on `127.0.0.1:5173`, started November 29 at 7:00:28 p.m. EST. Observed command is the project-local Vite binary with `--host 127.0.0.1 --port 5173 --strictPort` (the command line contains duplicated host/port flags but is healthy).
- Backend: PID 19892, listening on `127.0.0.1:8000`, started November 29 at 7:00:23 p.m. EST. Observed command: `C:\Users\Owner\AppData\Local\Programs\Python\Python313\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --workers 1`.
- Read-only health checks: direct backend `/api/health` returned `status=ok`; frontend `/` returned HTTP 200; frontend-proxied `/api/health` returned `status=ok`.
- The active PIDs/ports are point-in-time facts. Reinspect before acting. Do not start duplicates, expose private environment values or stop the backend merely to run the Part 4.1 capture with `--reuse-existing`.

README startup commands remain the supported fallback: one Python Uvicorn process from the project root, and `npm run dev` from `frontend/`. The plain Uvicorn command does not automatically load a root `.env`; keep any provider credentials private and backend-only.

## Incomplete/requested work

1. **Student review/publication:** prompts 70–73 are uncommitted. If the student explicitly approves publication, inspect the complete diff and every untracked candidate, run a secret/category/size scan, stage only the reviewed package, inspect the staged file list/diff, commit to `paper-trading-refinement`, push only that branch and compare the actual remote hash. Do not merge/push `main` or deploy unless separately requested.
2. **Part 4.1 live acceptance:** during a verified open XNYS regular session, run `node scripts/capture-part-4-1.mjs --mode=live --reuse-existing`, inspect the JSON/screenshots and close the gate only if one new Yahoo message matches source timestamp/age, observation/receipt IDs, provenance/revision, SQLite candle, backend HTTP, WebSocket and visible browser close/volume/completion. The stale half is already complete.
3. **Separate demonstrations:** authenticated SDK chat routing and real two-way microphone/speaker behavior remain unverified. Do not conflate deterministic model doubles or the earlier synthetic-candle image-model call with those demonstrations.
4. EMA/MACD/RSI, cost/corporate-action/market-depth models, multi-ticker live selection and brokerage execution are new scope requiring explicit direction.

## Known failures, risks, assumptions and documentation drift

- Prompt 71's right-edge-only correction did not solve the user's Shift+wheel problem. Prompt 72 corrected the time-span mechanism; prompt 73 corrected the remaining y-axis autoscale. Use prompt-73 evidence, not the earlier drag-only claim, as the current result.
- Prompt 70 had recorded AutoLoop failures: restricted-sandbox localhost binding, an initial empty inline map variable, two reload-race screenshots and wheel/pointer experiments that could not reliably navigate a fully fitted three-candle fixture. Product/test corrections were made and later focused/full commands passed.
- Prompt 72's first map-size-only assertion was insufficient because visual map size can clamp; the final test reads the logical span directly. Prompt 73 additionally reads the library price range and tests manual price scaling.
- The exact prompts 72–73 regression is constructed fixture evidence. The running production-data dashboard was health-checked but no post-prompt-73 500-candle gesture screenshot is retained. Student visual review is still appropriate.
- The regular-session live-source gate is open. A historical Yahoo download, cached candle, connected local socket or fixture cannot close it.
- `README.md`, `docs/README.md`, `docs/design-pipeline.md` and `docs/assignment_instructions.md` top metadata still name `a7e31e4`/November 29 even though published HEAD is `d8f69b8` and prompts 70–73 are local. Their architecture/product content remains useful, but the header commit/date claims are stale and should not override Git/current evidence.
- The worktree contains many large untracked browser PNGs, including earlier/repeated passes. Do not assume every untracked evidence directory belongs in a commit; reconcile it with `docs/verification.md` first.
- Local `main` is intentionally ahead of remote main. Avoid a broad push or branch switch while the worktree is dirty.
- Current services are long-running processes from November 29. Health was verified, but current market/feed freshness, database lock ownership and private provider configuration were not re-audited during this handoff.
- An initial read-only upstream-count command in this handoff inspection was mangled by unquoted PowerShell `@{upstream}` syntax; quoting the revision reran successfully and returned `0 0`. No repository state changed.
- No dependency install, database write, trade, model request, voice action, service mutation, commit, push, branch change, remote change or deployment occurred during this handoff refresh.

## Recommended next action

First read `AGENTS.md`, this file, `prompts/70-73*.md`, the prompt-70–73 tail of `docs/verification.md`, `frontend/src/chartAdapter.js`, `frontend/src/style.css` and `scripts/workspace-layout-checks.mjs`. Then inspect `git status`, the full tracked diff and the untracked evidence inventory without discarding anything.

Unless the student gives a different instruction, present the uncommitted prompts 70–73 package for review. If publication is authorized, follow the staged review/scan/push sequence above. If closing Part 4.1 is the priority and XNYS is open, validate the existing services and run the bounded live capture instead; do not weaken its assertions or fabricate evidence.

## Verified facts versus claims still requiring verification

### Verified from repository/evidence/read-only checks

- Current local/remote feature hash is `d8f69b8`; the worktree is dirty, nothing is staged, and prompts 70–73 are local only.
- The prompt-73 source builds and the retained focused/full real-browser SmokeTests passed with constant logical span and y-axis during horizontal navigation plus working manual price zoom.
- The current frontend/backend/proxy health endpoints responded successfully on ports 5173/8000 on December 2.
- The actual closed-market/stale-source half of Part 4.1 has retained evidence with cached SQLite history visible and the local socket connected.
- No live brokerage execution path is enabled.

### Still requires verification or explicit approval

- Student acceptance and Git publication of prompts 70–73.
- A post-fix production-data gesture capture matching the user's 500-candle scenario, if the student wants visual evidence beyond the exact constructed regression.
- One qualifying current regular-session Yahoo source message traced through receipt/observation, SQLite revision/provenance, HTTP, WebSocket and visible chart.
- Hosted CI for `d8f69b8` and for the uncommitted package; the recorded hosted success is for `a7e31e4`.
- Authenticated SDK chat behavior and real two-way voice hardware.
- Any claim of profitability, calibrated model probabilities, broker-executable prices or production performance.
