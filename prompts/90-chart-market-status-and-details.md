# Prompt 90 — Chart market status and details

User browser comments, December 5, 2026:

- Move the Yahoo recorded-history/latest-candle notice into Market details.
- Replace the long market-session paragraph above the chart with red **Market Closed** beside **AAPL Chart**, or green **Market Open** when open.
- Move “Loading Yahoo 1m history; saved candles remain available.” into Market details.

Use the existing backend session status. Retain full source/history/loading/next-open information in Market details → Feed status, with errors and empty-chart feedback still available. Preserve Replay, account/data behavior and existing student changes. Verify the actual UI, open/closed colors and responsive positioning without installing dependencies or committing.
