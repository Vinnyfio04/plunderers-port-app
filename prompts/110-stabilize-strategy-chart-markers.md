# Prompt 110 — Stabilize SMA strategy chart markers

Date: December 8, 2026

## Student request

"The SMA strategy on the chart should not be disappearing and reappearing. Analyze the problem behind it, fix it, and then verify the solution."

## Scope

Trace routine candle updates through the shared-signal refresh and chart renderer. Preserve verified historical crossover arrows during pending or failed refreshes of the same chart and applied strategy. Keep current action eligibility dependent on fresh shared Python results. Clear old visual state for different chart contexts, indicator pairs, lengths, quantities, or deleted indicators; accept corrected fresh history, including zero crossovers. Preserve backend calculations, decisions, orders, databases, capture privacy, previous student work, and the compact strategy controls from prompt 109. Use existing dependencies, isolated fixtures and real Chrome browser checks; label constructed updates separately from Yahoo observations. Record failed and passing checks. Do not commit.
