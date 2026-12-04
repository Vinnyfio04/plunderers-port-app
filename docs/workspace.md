# Workspace — Draft A

Five icon-and-label buttons sit above the chart. Click a menu to open its right-side desktop panel; click it again, use the close button, or press Escape to close it. The chart expands when the panel closes. Only one main menu is open at a time. Mobile uses the same horizontal menu row with a full-width panel below it and above the chart.

- **Watchlist** (eye): live/history AAPL and saved Replay selections.
- **Indicators** (chart line): Indicator setup (create/update/delete and selected-candle values), SMA strategy (pair, size and preview), Decision analysis (Strategy account, chart capture, analyst/reviewer explanations/checks and recovery/reset), and Backtesting (settings, saved runs, results, audit tables and reruns).
- **Paper trading** (wallet): private page-account cash/holdings, share quantity, manual Buy/Sell and transactions. The persistent Strategy account remains separately labeled in Decision analysis.
- **Market details** (information icon): Inspect candle (UTC timestamp, OHLCV) and Feed status (source/age, independent upstream/local-socket states, completion/coverage and Replay receipt/progress).
- **Chat** (speech bubble): conversation, New chat, expandable tool results and existing saved-decision voice controls/audio/transcripts.

Symbol/interval, Latest/Earliest, Live/Replay and Replay range/playback remain global chart controls. The chart remains last in the main column. TradingView attribution/documentation links remain under Market details / Feed status.

The active icon and tab are highlighted. Use Tab to reach menus and controls; arrow keys, Home and End move between the tabs of Indicators/Market details. Escape returns focus to the menu that opened the panel. Menu toggling does not submit an assessment, trade or backtest. Navigation keeps forms, chat, audio and backtesting mounted so drafts/results survive switching panels. Refresh closes menus and retains the existing persistence rules: manual paper state resets, saved indicators/accounts/decisions/backtests remain stored.

Opening/closing the dock preserves the same chart canvas, time window and automatic/manual price mode. Prices fit the visible candles automatically by default, including during zoom, horizontal navigation and live updates. Drag the price axis for manual scaling; that selected range remains stable during later panning and Workspace changes. **Auto price** restores price fitting without changing the time window. **Fit chart** shows all currently loaded bars and restores automatic prices, including on mobile. Ordinary scroll/pinch zooms the time view; Shift+scroll pans without changing its zoom. Fit uses loaded chart data; older history continues to use the existing bounded paging policy.

Decision readiness/expiry/account/market safeguards are unchanged. Reorganizing the voice controls does not establish microphone/provider compatibility or satisfy the remaining two-way voice acceptance requirement.

Verification: `node scripts/smoke-test.mjs --layout-only` checks menu/tab reachability, active state, keyboard/focus, retained drafts/backtest/audio elements, refresh behavior, indicator SQLite create/update, chart identity/navigation and desktop/mobile fit. `node scripts/check-project.mjs` runs all core/build and complete/focused browser regressions, including the existing paper/decision/backtest/Replay/feed/chat workflows. Observed results and failed correction cycles are in verification.md.
