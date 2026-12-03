# Prompt 70 — scroll- and zoom-aware chart map

## Student request

Make the chart's pirate-map background change with horizontal chart navigation and zoom. Alter the ocean artwork so it loops perfectly with itself, and keep the implementation simple and streamlined.

## Scope and safeguards

- Keep chart candles, indicators, controls, history loading, capture behavior and all backend/API behavior unchanged.
- Use one seamless repeating ocean tile; retain the light teal nautical palette, subdued islands, readable text, bright green/red candles and no boats.
- Reuse the chart's existing visible-range subscription to update only CSS background position and size.
- Avoid new runtime dependencies, additional canvas layers, animation loops or duplicated chart state.
- Run syntax/build, exact tile-edge, focused real-browser pan/zoom and existing layout/interaction checks.
