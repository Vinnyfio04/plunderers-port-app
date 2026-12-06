# Chart history ranges and loading

Reviewed December 5, 2026 against published `main` commit `3ee9219` (feature `bdc3611`). This describes configured application behavior; it does not promise that Yahoo currently returns every requested bar. [Architecture](design-pipeline.md) explains storage and [verification](verification.md) records dated results.

## Configured horizons

`backend/interval_history.py` defines the current policies:

- 1m: seven calendar days, with a 5,000-bar intraday working budget.
- 5m and 15m: 60 calendar days, with a 5,000-bar intraday working budget.
- 1h: 730 calendar days, with a 5,000-bar intraday working budget.
- 1d: maximum available provider history, with a 6,000-bar frontend browsing cap.

Ranges use actual XNYS regular-session timestamps; overnight, holiday and missing bars are not invented. Daily earliest means the earliest saved/provider result, not an assumed listing date. Calendar-day horizons do not equal a guaranteed number of trading sessions. A one-minute safety margin is applied at retention boundaries; failed requests can return less or no new history without deleting cached bars.

The November 15 design research compared platform bar budgets/date ranges and the installed yfinance history code. These horizons are product settings, not a universal professional-trading standard or a current external subscription entitlement. External provider behavior can change independently of this code.

## Startup, cache and paging

The UI initially requests 500 bars. After rendering, it serially prefetches local-only bounded windows for the other intervals, without extra charts/subscriptions or Yahoo backfill. One chart is reused. The Live browser cache holds at most ten recent symbol/interval entries, each capped at 500 bars including completion/source metadata; Replay is separate.

A cached interval switch renders promptly while its matching history refresh proceeds. HTTP pages cap at 2,000 bars, and older pages/Earliest navigation use indexed cursors and configured horizons. The rendered working set retains at most 5,000 intraday or 6,000 daily bars. Scrolling/navigation does not delete older database records. These limits differ from SMA warm-up, the 200-candle assessment limit and the backtest input bounds.

`history_earliest`, `history_policy`, pending fetch flags and source/failure messages identify the returned range. Empty local history shows loading while a coalesced background task requests source data. Provider waits occur outside the serialized writer; saved bars remain usable during failure. Browser/backend failure retries do not invent a tick or turn a connected socket into evidence of fresh prices.

## Native intervals and availability

The backend stores native 5m/15m/1h data in `interval_candles`, `interval_revisions` and `interval_history_fetches`; daily data uses separate daily current/revision/fetch tables. Changed values append revisions; identical imports do not. Fetch/known-at times retain availability. These tables were introduced by migration 5; the central store is now schema 7. Market audit, indicator, archived account/decision and backtest records remain preserved.

Initial missing native intervals are requested in the background. Recent successful refreshes fetch an overlapping tail instead of the whole horizon. Concurrent requests coalesce per symbol/interval. Open-session reconciliation uses bounded scheduling; closed-session reuse and retry throttles reduce repeated requests. The backend owns collection/reconciliation independently of browser tabs.

Hourly empty results trigger at most one fallback using provider interval `60m`, with the start inside 729 days or the narrower overlap. The application interval remains `1h`; successful primary results need no fallback. Requests have bounded timeouts and validation, and failed refreshes never erase saved candles. This is an implemented recovery path, not proof of today's provider availability.

Fully covered minute aggregates take precedence over matching native bars. Completed native bars supply missing/partial historical coverage. Forming intervals use observed minutes; provider bars never become fabricated minute ticks. Completion/source-resolution/coverage-basis flags distinguish the paths. A missing volume value remains null, while known zero is zero; volumes are replaced rather than double-counted.

As-of reads exclude revisions/provider versions not yet available at their cutoff. A fixed-vintage historical download still cannot establish original-session knowledge. Replay uses recorded receipt order. Explicit fixture/offline settings prevent provider requests.

## HTTP/WebSocket continuity

HTTP history returns revision watermarks and a backend-instance ID. `/ws/candles` subscribes with these cursors, sends committed changes since the snapshot and falls back to a bounded resnapshot for old/invalid state or backend restart. Large backfills can also cause a bounded resnapshot. Source timestamps and real session gaps are retained; the chart reconnects without fabricating overnight candles.

## Verification status

The former "no tests run" note described the original November 15 planning phase and is superseded. Dated checks now cover interval backfill/revisions, hourly fallback, cache preservation during source failure, initial/prefetched switches, stale-load rejection, chart identity, desktop/mobile UTC labels, reconnect and indexed scale. Actual cached Yahoo history was compared with SQLite/API/chart in earlier runs; the complete offline browser checks use constructed feeds and separate databases.

Published main passed [GitHub Actions run 47589915688](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/47589915688), including the complete 19-group offline runner and evidence upload, verified December 5. [Verification](verification.md) preserves earlier downloads, constructed observations and failed corrections separately. The regular-session Yahoo source-chain gate remains pending; this documentation refresh makes no new provider request or live-streaming claim.
