# Prompt 73 — lock the price axis during horizontal scrolling

## Student request

Screenshots show that horizontal scrolling still changes the y-axis values and vertically resizes the candles. Left/right navigation must not change either axis or candle size, even when newly visible candles extend above or below the chart. Candle size may change only through an explicit user zoom gesture. Test and verify the complete behavior before reporting results.

## Scope and safeguards

- Disable automatic right-price-scale fitting after the initial dataset fit.
- Preserve the current y-axis range throughout horizontal wheel navigation and chart dragging.
- Keep explicit price-axis scaling available and preserve the manually selected range during later horizontal navigation.
- Continue preserving the horizontal logical span/candle width from prompt 72.
- Refit and relock the y-axis when the application intentionally replaces the dataset or timeframe, and temporarily autoscale frozen chart captures before restoring the user's range.
- Add a real-browser regression that verifies unchanged time span and price range in both horizontal directions, then verifies deliberate price-axis scaling still works and remains stable through another horizontal scroll.
- Preserve all chart data, indicators, map behavior and non-chart functionality with no backend or dependency change.
