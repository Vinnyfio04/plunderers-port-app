# Project documentation

Reviewed December 5, 2026 against application baseline `3ee9219`, containing feature `bdc3611`. Active guides describe that source; dated records describe their original runs. Prompt 103 authorizes publishing this documentation refresh and the student-reviewed report.

- [Project README](../README.md): capabilities, startup/configuration, APIs and check commands.
- [Workspace](workspace.md): current pirate UI, menus/tabs, Chat composer and keyboard/mobile behavior.
- [Architecture and data flow](design-pipeline.md): backend ownership, central schema 7, market audit, Strategy execution and assistant boundaries.
- [SMA strategy and backtesting](strategy-workstation.md): signal definitions, three account types, causal execution and interpretation.
- [Decision API](decision-api.md): frozen evidence, persistent Strategy account, advisory assessments and the separate bot permission boundary.
- [Automatic paper bot](paper-bot.md): Paper trading → Paper trading bot, Start/Stop, checked fills, outcomes and deterministic demonstration.
- [AI-assisted interaction](ai-assisted-interaction.md): grounded Chat, chart vision, voice context and actual two-way Live API speech evidence.
- [Manual paper trading](paper-trading.md): private $100,000 page account, transactions, average entry and refresh reset.
- [Chart history ranges](history-windows.md): configured horizons, bounded paging/cache and provenance.
- [Part 4.1 acceptance](assignment_instructions.md): unchanged supplied requirements, current implementation and remaining actual-source evidence gate.
- [Verification log](verification.md): append-only commands, passes, failures and correction cycles.
- [Current handoff](../handoffs/current.md): main/publication state, current locations, evidence and next acceptance work.
- [Student report](../report.md): student-reviewed summary of completed work, limitations, design choices, development checks and the supplied video. The later report-edit requests supersede prompt 102's original no-edit restriction.
- [Standing agent instructions](../AGENTS.md): unchanged scope/dependency/data/verification policy.

Current navigation: Indicators contains Indicator setup (SMA grid then crossover strategy) and Decision analysis. Market details contains Inspect candle, Feed status and Backtesting. Paper trading contains Manual trading (the private page account) and Paper trading bot (the separate persistent Strategy account). Chat's composer has microphone, question suggestions and Send; voice options open before explicit Start.

Published main passed [Actions run 47589915688](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/47589915688), including the complete offline check command and artifact upload, verified December 5. The real two-way Live API check passed with synthetic microphone input; physical microphone/speaker testing remains unverified. The regular-session Yahoo source-to-SQLite/backend/WebSocket/visible-chart gate remains open. No live brokerage execution is implemented.

Historical plans: [continuous market](continuous-market-plan.md), [Decision API paper bot](decision-bot-plan.md), and [AI interaction](ai-assisted-interaction-plan.md). Their original proposals/approval statements are retained; current operation is in the guides above. The [prompt archive](../prompts/README.md), [November 19 handoff](../handoffs/2026-11-19-before-final-handoff.md), [December 5 pre-refresh handoff](../handoffs/2026-12-05-before-doc-refresh.md) and files in `docs/evidence/` are dated history, not competing current specifications.
