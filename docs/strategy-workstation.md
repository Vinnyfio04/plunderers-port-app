# SMA strategy, accounting and backtesting

Reviewed December 5, 2026 against published `main` commit `3ee9219` (feature `bdc3611`). [Manual paper trading](paper-trading.md) is a separate page-only $100,000 simulation; saved backtests have independent accounts and persisted results. [Architecture](design-pipeline.md) identifies the implementation modules.

## Using the workstation

Workspace menus start closed after refresh. Open the Indicators icon and its Indicator setup tab to select two SMA buttons with different lengths. The grid offers 10–200 in steps of 10, five per row, and allows all twenty choices together. Click an active button again to remove that average. In the SMA crossover strategy section directly below that grid, choose the shorter fast SMA, the longer slow SMA and a positive whole-share entry size, then apply. Decision analysis is the other Indicators tab. Paper trading bot is its own category under Paper trading, alongside Manual trading. Backtesting is under Market details → Backtesting. A third indicator does not silently replace the chosen pair. Turning off a chosen window removes its configuration/line and clears any applied pair and markers using that ID; saved historical snapshots and runs are preserved. Inspect candle contains selected-candle average values and warm-up gaps. Legacy configurations/backend windows remain compatible without a destructive migration.

The normal strategy form ends at **Apply strategy preview** so changing signal/status text cannot shift its controls. Open the existing **ⓘ** beside SMA crossover strategy to inspect the selected pair, candle's Python crossover, account-action suggestion, marker count and **current private page cash/holdings**, even when inspecting an old candle. Actionable setup errors remain visible above Apply. The preview creates no trade and is not a historical account reconstruction. Manual Buy/Sell requires the user's action; Replay is read only. To evaluate historical trading, open Market details → Backtesting, use the loaded chart range or enter a stored range, review settings/mode and run explicitly.

During a routine candle refresh, the chart keeps the last verified historical crossover arrows visible while Python recalculates. A failed refresh also retains that visual history; the optional information disclosure labels it as last verified. Current action suggestions remain unavailable until fresh results return. Fresh corrected results replace the arrows, including removing crossovers that no longer exist. Changing chart context or the applied pair, lengths or quantity clears the old overlay. Retained chart arrows never authorize orders.

For automatic current-data trading, explicitly Start the [paper bot](paper-bot.md) in Paper trading → Paper trading bot after applying a pair/quantity. It uses the separate persistent Strategy account and the same SMA/analyst/reviewer/Python checks, then immediate fresh last-price fills through shared accounting. Its result panel shows the actual action/skip and account/P&L. The manual-account preview and historical backtest execution conventions remain separate.

The backtest draft starts with $1,000; an API request omitting starting_cash defaults to $10,000. Each run starts flat and never touches the manual page account or archived SQL account. Chart changes do not rewrite a selected saved result. Inspect cash, holdings, average cost, realized/unrealized/total P&L, equity, return, fills, pending/rejections, curve and paginated decision/order/equity records. Reopen saved results after reload/restart or rerun their frozen inputs. Retry an unchanged request with the same request ID after a lost response; a different payload requires a new ID.

## SMA and crossover definition

An N-candle SMA averages the latest N eligible completed closes. Unfinished or explicitly incomplete candles emit null and do not enter the window; missing completion flags are ineligible. Nulls and warm-up prevent a ready crossover, and missing bars are not invented. A window counts eligible candles, not elapsed minutes.

Upward means preceding fast-minus-slow <= 0 followed by > 0. Downward means >= 0 followed by < 0. Equality alone is not a crossing, and `math.isclose` with absolute/relative 1e-12 treats near-equality as a tie. A null pair breaks comparison; an unavailable selected cutoff cannot borrow an earlier signal.

The shared Python engine uses Decimal precision 50 and emits numeric JSON. Batch calculation sums whole windows; incremental calculation maintains a rolling sum and rebuilds a changed suffix for revisions. Reference tests compare identical eligible input with installed pandas trailing `rolling(N,min_periods=N,center=False).mean()` at absolute 1e-10 / relative 1e-12. Tests cover every prefix, maximum window, ties, formation/completion, revisions and future-input invariance. This validates the stated definition, not agreement with a platform using different sessions/adjustments/missing-bar rules.

The preview/backtest policy enters the configured whole-share quantity on an upward crossover while flat if indicative cash covers the close-price estimate. It closes the entire holding on a downward crossover. Otherwise it holds a position or waits while flat, without adding to an existing holding. Missing/warming/partial evidence suppresses action; a pending backtest order prevents another submission. Agent assessment now checks the separate actual Strategy paper account, full configured quantity, share limits, account version and evidence validity. Ordinary assessments never execute this policy. Only a separately started, checked bot cycle can fill the Strategy account; see [Decision API](decision-api.md) and [paper bot](paper-bot.md).

## Historical execution and availability

**Historical bars · fixed vintage:** uses saved bar versions available at the frozen vintage. Open is modeled at bar start, close at bar end. A close-time decision precedes a same-boundary subsequent open; fills cannot inspect that bar's eventual high, low, close or completion. The dataset may have been downloaded/revised after the trading date, so this convention does not prove what was known in the original session.

**Recorded availability · 1m:** uses saved revisions and original receipt availability. A receipt is processed before its same-time decision and cannot fill its own signal. Later eligible delivered observations can fill orders. Late corrections affect future state without rewriting executed trades; batched history arrivals yield the latest new decision rather than retroactive orders. A later download cannot recreate missing original arrival evidence.

Warm-up requests at most slow+1 preceding bars and does not trade. Ranges are UTC [start,end); a close decision can occur at end. Pending orders can remain at the boundary and open positions are not forcibly liquidated. Fill-time cash/share checks reject gaps or insufficient resources even if submission looked affordable. No partial fills, depth, spread, latency queue, fees or added slippage are modeled. Marks value holdings and never fill orders. Quotes/bars are simulation inputs, not guaranteed executable prices.

## Shared accounting

`accounting.py` owns immutable integer-cent state and pure fill/valuation functions. Prices round ROUND_HALF_UP to cents. Buys debit quantity × fill price and add that cost basis. Partial sales remove proportional basis rounded to the nearest cent; a full sale removes the exact remainder. Average cost can include fractional cents and can shift slightly after a rounded partial allocation.

Realized P&L is sale proceeds minus removed basis, accumulated across fills. Unrealized P&L is held shares × usable mark minus remaining basis. Equity is cash plus marked position value; total P&L is cumulative realized plus unrealized. Return is 100 × (equity / initial_cash − 1), not annualized. Unknown basis/mark stays unavailable rather than becoming a fabricated zero. No dividends, taxes, interest, corporate-action/borrow accounting or deposits/withdrawals are modeled.

Legacy ledger parity example: $1,000; buy 4 at $100 -> $600/4 shares; sell 1 at $110 -> $710/3 shares/$10 realized; close 3 at $105 -> $1,025/flat/$25 realized. The stored legacy implementation is retained for archive/regression checks, not the current manual UI.

Current manual browser example: $100,000; buy 4 at $9, buy 2 at $13, sell 1 at $13, sell 5 at $13 -> $100,016/flat/four transactions. Refresh returns to $100,000/flat/empty without account storage. Historical runner example: $1,000; next-open buy 4 at $100 and close 4 at $110 -> $1,040/$40 realized/4%/two fills. These are constructed arithmetic/sequencing examples, not observed market profitability.

## Limits, persistence and API

Backtests require stored data; they do not download missing history. Limits: 1 <= fast < slow <= 10,000; quantity 1–1,000,000; positive initial cash up to $1 trillion; at most 10,000 trading bars and 50,000 events; one in-flight run. Recorded mode requires 1m. Vintage cannot be future-dated and end cannot exceed it. Empty, oversized or invalid data is rejected rather than fabricated/truncated into a misleading run.

Backtest storage was introduced by migration 5; the central store is now schema 7. Frozen datasets, settings, results, orders, decisions and equity remain in separate backtest tables. Dataset SHA-256 verifies canonical input; result hashes omit transient run IDs so an unchanged frozen rerun can be compared. A hash proves reproducibility/integrity, not original-session information quality. Completed runs persist; unfinished jobs cannot resume after a backend restart. Unadjusted Yahoo OHLC is used as stored.

POST `/api/backtests` creates a run for a request_id; GET `/api/backtests` lists summaries; GET `/api/backtests/{run_id}` and `/dataset` return immutable results/inputs; POST `/api/backtests/{run_id}/rerun` requires a new request ID. Changed reuse/busy returns 409, invalid input 422 and missing run 404. [README API example](../README.md#backtesting-backend-step-4) supplies a request shape.

## Verified behavior and interpretation

Published main passed the complete 19-group offline runner in [GitHub Actions run 47589915688](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/47589915688), verified December 5, including evidence upload. The final local December 5 SmokeTest also passed after the current tab moves, including saved/reloaded/rerun backtests, strategy/chart/assessment agreement and simulated bot execution with navigation/session retention. [Verification chronology](verification.md) retains earlier counts, actual commands and failed correction cycles.

A prior read-only cached Yahoo-origin AAPL run for November 13, SMA 5/20 and $1,000/one-share entries, matched UI/API/storage: equity $999.32, total P&L −$0.68 and 23 fills; saved-input rerun hashes agreed. [Observed values](evidence/backtest-workspace-1795104683196/observed.json) identify that historical evidence. This is a cached fixed-vintage example, not fresh feed or original-session knowledge.

Checks establish the tested arithmetic, signal definitions, causal sequencing under the chosen mode, account isolation, persistence and UI/result consistency. They do not establish future profitability, parameter robustness, out-of-sample performance, calibrated model probabilities, executable prices or sensitivity to unmodeled costs/actions. Real regular-session Yahoo source-chain and voice hardware demonstrations remain separate acceptance gaps. No live brokerage execution or automatic manual-account action is enabled.
