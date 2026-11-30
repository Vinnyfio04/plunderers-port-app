# Prompt 68 — pirate-map UI redesign

## Student request

Redesign the frontend to resemble a pirate map while preserving all application functionality. Use the supplied tan antique-map image only as a style reference for the shell, top bar, Workspace and outer border. Use the supplied blue nautical-map image only as a style reference for the chart. Do not copy either reference image.

After clarification, the student authorized changing typography, colors, shadows, borders, buttons, dropdowns and section styling without changing core functionality. Use the most efficient, consistent method that does not complicate the project. The chart should retain green/red candles, use subdued islands distributed throughout rather than only at the edges, and contain no boats. Before continuing, restart the backend/frontend and provide the local URL.

## Scope and safeguards

- Application changes stay in `frontend/`; project policy still requires this prompt and verification records.
- Preserve the DOM behavior, APIs, WebSockets, chart operations, page-only account, saved data and all responsive/workspace interactions.
- Generate original texture assets rather than reusing the supplied reference files.
- Keep chart data visually dominant and retain source/time/error/status disclosures.
- Reuse installed tools and dependencies; do not change manifests or lockfiles.
- Run the production build, focused real-browser layout check and complete offline SmokeTest. Record failures and corrections.
