# Paper trading refinement

Implement the reviewed six-step plan automatically, verifying each step against the project and prompt requirements before continuing.

Start each page at $100,000. Keep this manual account, positions and Buy/Sell transactions only in page memory; refreshing resets them. Show available cash, holdings, one share-quantity field and Buy/Sell buttons, with a compact transaction history. Use the latest available ticker price, label timestamps and cached/stale prices, and reject invalid quantities, insufficient cash and overselling. Show a weighted-average entry line and right-axis label for the current ticker, removing it when flat. Keep execution manual and Replay read-only. Preserve existing market history, account/decision IDs and independent saved backtests. Keep session account details out of persisted AI snapshots/captures. Reuse shared accounting and installed dependencies. Verify arithmetic, failure behavior, storage isolation, reload reset, chart integration, responsive layout and existing regressions. Update documentation with observed results. Do not commit before student review.

Follow-up: "Review the work and complete if unfinished." Finish the implementation review, correct failed verification, and complete the remaining checks.
