# Plunderer's Port — current handoff

## Current baseline and publication

Reviewed December 5, 2026, America/New_York. Checkout is **main**, application baseline `3ee9219e74fe62eced2a4ec12e804c4c4e4a18c1`; feature `codex/ai-assisted-interaction` is retained at `bdc3611c4a1d3ee547fa42137f27f95f0fa8810d`. Both remote refs were verified for the documentation refresh. The feature was committed/pushed and fast-forwarded into main without conflicts. Prompt 103 now explicitly authorizes publishing all documentation and student-reviewed report changes, followed by a report commit-reference update. Consult Git and the publication entry in verification.md for the resulting commits.

## Current workstation

- **Indicators:** Indicator setup (SMA 10–200 toggle grid followed by the crossover strategy form), Decision analysis, Paper trading bot.
- **Market details:** Inspect candle, Feed status, Backtesting. Backtest draft/results stay mounted across navigation, with saved runs loaded on first activation.
- **Paper trading:** private page-only $100,000 manual account; refresh resets it. Its cash/holdings/entry line are excluded from AI evidence.
- **Paper trading bot:** separate persistent Strategy account; explicit Start, completed-candle chart captures, analyst/reviewer/Python checks, fresh verified source/account/session guards, saved fill/skip/no-order outcomes and P&L. An open dashboard is required; refresh/restart does not resume it. Mutable Strategy account/reset controls remain in Decision analysis.
- **Chat:** approved rounded composer in the existing pirate theme, microphone/options, question menu and Send, with New chat in the header and expandable info/tools. Selecting a suggestion never sends. Voice options open before explicit Start; active microphone can End. Audio/session state remains mounted when panels change.
- **AI context:** `workstation_context.py` shares bounded read-only current Strategy/source/recent-cycle facts and selected saved records. Replay excludes current Live balances. Vision receives the matching PNG and frozen evidence. Voice receives timestamped startup facts and optional saved assessment, with captions/audio/cleanup; restart it to refresh context. No Chat/voice tool trades.

## Source, environment and data safeguards

Read [README](../README.md), [Workspace](../docs/workspace.md), [architecture](../docs/design-pipeline.md), [paper bot](../docs/paper-bot.md), [AI interaction](../docs/ai-assisted-interaction.md) and [AGENTS](../AGENTS.md). Frontend navigation is in `workspaceNavigation.js`/`main.js`; accounting/SMA/store/decision/bot/context modules remain separate.

Production store is `backend/data/market.db`, central schema **7**, with the retained legacy recovery copy and original IDs. Use one Uvicorn worker/backend-owned collector; separate `MARKET_DATABASE` fixtures. Do not recreate environments/databases or expose private configuration. Installed Python 3.13.17, Node 25.7.0/npm 11.10.1 and dependency versions were checked for this documentation refresh; no install, service restart or runtime/source/data change occurred. Configured startup URLs/old PIDs are not a new service-health assertion.

## Verification and evidence

[GitHub Actions run 47589915688](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/47589915688) for main `3ee9219` completed successfully; the full 19-group command and artifact-upload steps were verified December 5. The latest local full SmokeTest passed after prompt 99's tab moves, including saved backtests, bot buy/close/skip/restart/session retention, native SQLite and offline voice cleanup. Focused Chat/comparison/layout/strategy and earlier core groups are in [verification](../docs/verification.md); failed correction cycles are retained there.

Real two-way API speech passed with synthetic microphone input on the first attempt: [observations](../docs/evidence/voice-live-1796501468442/observed.json), [returned audio](../docs/evidence/voice-live-1796501468442/received-audio.webm). Physical devices are untested. Real chart decisions have separate synthetic/recorded-SQLite evidence. Offline model/feed fixtures do not establish actual regular-session source acceptance or a real-provider automated bot fill.

The documentation refresh verified paths/anchors/commands against source, manifests and exact Git/CI evidence. Publication adds whitespace/link/secret/ancestry checks, without rerunning application or paid tests; runtime source remains unchanged. Prompt 103 supplies the later commit/push authorization.

After prompt 102's review, the student supplied and approved report edits: completed work and limitations in their voice, then concise design/verification/recent-commit bullets. The report retains their supplied video. Earlier concurrent draft-recovery details remain in verification.md; that original no-edit restriction was superseded by the later explicit instructions. Prompt 103 authorizes publication and updating only the Recent Commit section afterward.

## Next acceptance work

The remaining Part 4.1 gate is one actual regular-session Yahoo message matched through receipt/observation IDs, SQLite effective candle/revision, backend HTTP candle, WebSocket update and visible chart. Existing actual closed-market/stale-source evidence closes only that half. Use the bounded `node scripts/capture-part-4-1.mjs --mode=live --reuse-existing` when an eligible regular session/fresh source is available, with no production trading or fabricated input. Physical microphone/speaker testing and actual market/real-provider bot execution remain separate unverified demonstrations. Do not weaken safeguards to obtain a fill.

## Historical records

The [pre-refresh December 5 handoff](2026-12-05-before-doc-refresh.md) retains the complete earlier entries, including plans, old PIDs, failures and publication steps. The [November 19 handoff](2026-11-19-before-final-handoff.md), numbered prompts and verification entries are dated history. Their old uncommitted/awaiting-approval statuses do not describe current main.
