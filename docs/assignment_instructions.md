# Part 4.1 requirements and current acceptance

Separate AI-assisted-interaction update, December 5: grounded Strategy activity and the existing chart-image pipeline now accompany a real two-way Live API audio check that passed with synthetic microphone input, actual returned audio/captions and isolated constructed account facts. See [AI-assisted interaction](ai-assisted-interaction.md). This is distinct from physical microphone/speaker testing and does not close the regular-session Yahoo source-chain gate below.

Reviewed December 5, 2026 against published `main` commit `3ee9219` (feature `bdc3611`). The supplied requirements below remain the acceptance reference. CSV/constructed feeds, downloaded Yahoo bars and an actual live-source observation are separate kinds of evidence. [README](../README.md), [architecture](design-pipeline.md) and [verification log](verification.md) describe current operation and observed checks.

## Supplied requirements

**Outcome:** a working client-server dashboard with live-streaming market data and persistent records.

- **Live visualization.** Connect to Yahoo Finance and use a charting library to display updating candlesticks and corresponding volume. Use WebSockets for real-time communication. Make the data source, age, and feed status visible.
- **Persistence and replay.** Store market observations in SQLite so that they can be retrieved and replayed. Preserve observation identity, source and receipt times, revisions, and whether a candle is complete. Explain and test how duplicate, revised, and out-of-order observations are handled.
- **Working evidence.** Demonstrate the path from the live source through the backend to the chart and database, including an unavailable-feed condition. Maintain the README, agent instructions, and design notes describing the data flow and SQLite schema. Document database initialization and startup without exposing credentials.

**CSV loading is ungraded in-class practice.** The Part 4.1 deliverable must demonstrate live streaming. Recorded observations support development and replay when the market is closed.

## Current implementation and evidence

**Live visualization infrastructure:** the backend owns the yfinance collector, XNYS session scheduling, recorded arrivals, current minute/revision storage and FastAPI WebSocket updates independently of browser tabs. Vue/Lightweight Charts displays AAPL 1m/5m/15m/1h/1d candles and nullable volume, UTC labels, market/next-open status, source age, upstream feed, history-fetch state and local socket status. Cached data remains visible when the source is unavailable. The main chart has no tool panels below it; Workspace tools start collapsed and remain manually expandable.

**Historical reconciliation:** normal startup uses SQLite and bounded Yahoo backfill, not the three-row practice CSV. Empty/recent stores request available minute history within seven calendar days; native intervals/daily history have their configured horizons. Completed bars replace corresponding OHLCV; provisional volume may be unknown. Fetch availability and revisions are stored. Source requests are background work, and cached history survives failure. These downloads do not substitute for original live receipts.

**Persistence and Replay:** central schema 7 stores observation/receipt identity, repeats, source/receipt/known-at times, corrections, current candles, revisions and source/fetch metadata. The legacy recovery copy and all existing IDs are preserved. Read-only Replay reconstructs receipt-order prefixes, including duplicate/revised/out-of-order behavior. One backend worker owns the database/collector; fixtures use a separate MARKET_DATABASE.

**Verification:** published main passed the complete 19-group offline runner and artifact upload in [GitHub Actions run 47589915688](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/47589915688), verified December 5. Local browser fixtures cover unavailable feeds separately from the connected local socket, cached-history retention, reconnect, stored values, bot/account boundaries and voice/media cleanup. Hosted fixture success does not establish actual Yahoo streaming or physical audio behavior.

**Additional workstation capabilities:** twenty selectable/deletable SMA presets, crossover preview, saved isolated backtests, grounded SDK Chat, chart-image interpretation, checked automated Strategy paper trading and two-way Live API speech are implemented. Indicators contains setup/strategy and Decision analysis; Paper trading contains separate Manual trading and Paper trading bot categories; Market details contains Backtesting alongside candle/feed details. Manual paper trading starts at $100,000 in page memory and resets on refresh; it creates no persistent manual account. Earlier stored-account/automation records are archived and old write routes return 410. This intentional exception to account persistence does not remove the assignment's persistent market-history requirement. Saved backtests and assessment records still persist. No live brokerage execution is enabled.

## Historical actual-source evidence

A prior Yahoo download returned 1,950 minute bars for November 9–13, 2026; SQLite, FastAPI history and the visible inspector agreed on sampled price/volume, and restart/re-fetch retained version counts. Separate cached Yahoo-origin backtest results were compared with saved results. A prior real image-model request succeeded on labeled synthetic candles. These are dated, limited observations in [verification](verification.md), not fresh measurements or a regular-session streaming trace. Earlier original-audit wording is preserved in [the prior document revision](https://github.com/Vinnyfio04/plunderers-port-app/blob/a7e31e498b704fe78a75edea1e03afd2187212dc/docs/assignment_instructions.md).

## Remaining acceptance gate

Do not call Part 4.1 live streaming complete until one **actual regular-session Yahoo source message** is matched to its source timestamp, recorded observation/receipt IDs, SQLite effective candle/revision, backend candle, WebSocket update and visible chart. Show corresponding volume or a documented unknown-volume limitation, including completion/coverage and freshness.

Also record an actual unavailable/stale upstream condition separately from the browser-to-FastAPI socket state, proving that cached SQLite history remains visible. Synthetic regression checks cover the intended behavior but cannot close this source-evidence gate. A connected socket alone is not a fresh market observation; a later historical download cannot reconstruct a missed original arrival.

On Sunday, November 29, a real closed-market capture completed the stale/source-separation half: the production database retained 10,990 receipts and 4,818 current one-minute candles without mutation, the browser displayed the November 27 cached candle and volume, source age was 193,191 seconds, upstream status was `market_closed`, and the FastAPI socket remained `connected`. [Observed values and screenshots](evidence/part-4-1-stale-1795995529588/) label this as actual closed-market/stale-source evidence, not a Yahoo outage and not live-stream proof.

The remaining concrete task is the bounded regular-session source-chain observation using `node scripts/capture-part-4-1.mjs --mode=live --reuse-existing` while XNYS is open, without production trading or fabricated data. The capture rejects closed sessions, fixtures, replayed/stale messages, source age over 60 seconds, mismatched IDs/provenance/revisions, or differences between SQLite, backend HTTP, WebSocket and visible browser values. Its November 29 preflight correctly refused that closed-session run; the next-open value recorded then is historical. Typed Chat browser regressions use a controlled provider; dedicated real-provider evidence covers chart decisions and the December 5 synthetic-input Live speech exchange. Physical microphone/speaker behavior and actual regular-session/real-provider automated bot fills remain unverified. Agent output is advisory; backtests and model probabilities do not establish future profitability.
