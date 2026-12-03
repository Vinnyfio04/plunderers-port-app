# Prompt 71 — keep horizontal panning from zooming

## Student request

The moving chart background works, but scrolling horizontally to the far right makes the candles zoom. Horizontal scrolling must preserve candle zoom; candles should zoom only during an explicit zoom gesture.

## Scope and safeguards

- Preserve the seamless pan/zoom-aware map background from prompt 70.
- Stop horizontal navigation at the newest candle instead of allowing the right boundary to alter the visible scale.
- Use the installed chart library's built-in edge constraint rather than custom boundary state or extra listeners.
- Preserve history loading to the left, explicit zoom gestures, candles, indicators, capture behavior and all non-chart functionality.
- Run syntax/build, targeted browser edge checks and the focused real-browser SmokeTest.
