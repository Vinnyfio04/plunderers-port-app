# Project documentation

Reviewed November 29, 2026 against `paper-trading-refinement`, application commit `a7e31e498b704fe78a75edea1e03afd2187212dc`.

- [Project README](../README.md): current capabilities, setup, startup, APIs and check commands.
- [Workspace](workspace.md): five icon menus, right-side desktop panel, grouped tools and keyboard/mobile behavior.
- [Architecture and data flow](design-pipeline.md): source ownership, storage, chart, strategy, manual account, agent and backtest boundaries.
- [SMA strategy and backtesting](strategy-workstation.md): definitions, execution assumptions, accounting and interpretation of results.
- [Decision API](decision-api.md): actual separate Strategy account, frozen evidence, explanations, request recovery and advisory-only execution boundary.
- [Automatic paper bot](paper-bot.md): explicit Start/Stop, completed-candle assessments, checked Strategy fills, saved outcomes/P&L and deterministic test instructions.
- [AI-assisted interaction plan](ai-assisted-interaction-plan.md): current chat/vision/voice assessment, context contracts and approval-gated implementation/real-audio verification plan.
- [AI-assisted interaction](ai-assisted-interaction.md): implemented context/controls, grounded Strategy activity, native WebRTC checks and actual two-way Live API audio evidence.
- [Manual paper trading](paper-trading.md): $100,000 page account, transactions, average-entry line and refresh reset.
- [Chart history ranges](history-windows.md): configured horizons, paging, cache, revisions and provenance.
- [Part 4.1 acceptance](assignment_instructions.md): original supplied requirements and current evidence/gaps.
- [Verification log](verification.md): append-only dated commands, passes, failures and corrections. Old results describe the implementation at that time.
- [Current handoff](../handoffs/current.md): branch, source entry points, verified status and next task.
- [Student report](../report.md): current submission summary and the student's design goals/video.
- [Standing agent instructions](../AGENTS.md): unchanged project policy for scope, dependencies, data and verification.

[The continuous-market plan](continuous-market-plan.md) retains the original November 14 design with a current status notice. [The November 19 handoff](../handoffs/2026-11-19-before-final-handoff.md), [numbered prompts](../prompts/README.md) and files under `docs/evidence/` are historical records, not competing current specifications. Git history preserves earlier revisions of active documents.

The published application passed [GitHub Actions run 44980418264](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/44980418264), completed November 21 at 10:26 p.m. America/New_York. That run covers offline fixtures; the real regular-session Yahoo source-to-visible-chart acceptance chain and two-way voice hardware demonstration remain unverified.
