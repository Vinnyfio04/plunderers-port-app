# Prompt 99 — Backtesting in Market details and a dedicated paper bot tab

User browser comment, December 5, 2026:

> Move backtesting to market details and put the Paper trading bot where the backtesting tab is now

Move the existing Backtesting component from Indicators to Market details, preserving one mounted component, lazy activation, draft/results and saved data. Replace the Indicators Backtesting tab with Paper trading bot, moving the existing automated bot controls/help/status/outcome list out of Decision analysis. Retain its explicit Start/Stop behavior, session ownership, Strategy account separation and pirate theme. Show the current Strategy balance in the new bot panel without duplicating mutable account controls. Preserve all prior work, update relevant current docs/navigation checks, and verify new routes, retained state, backtest results and simulated bot execution with existing dependencies. Do not commit/push or start the real bot/provider.
