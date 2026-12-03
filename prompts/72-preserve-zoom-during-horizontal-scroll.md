# Prompt 72 — preserve zoom during horizontal wheel scrolling

## Student request

The prompt-71 correction did not fix the problem. At every zoom level, and most consistently when fully zoomed out, scrolling left and right still makes the candles zoom in and out without an explicit zoom gesture.

## Scope and safeguards

- Correct the actual Shift+wheel horizontal-navigation path rather than only constraining the newest-candle edge.
- Change chart position without replacing the visible logical range or changing candle bar spacing.
- Preserve the prompt-70 moving/scaling seamless map background and prompt-71 newest-candle edge constraint.
- Preserve explicit zoom gestures, history loading, candles, indicators, capture behavior and all non-chart functionality.
- Add a real-browser Shift+wheel regression that checks the rendered zoom proxy in both horizontal directions.
- Run syntax, build, diff and focused real-browser checks without changing dependencies or backend behavior.
