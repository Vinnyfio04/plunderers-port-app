# Prompt 111 — Analyze while the current candle is forming

Date: December 8, 2026

## Student request

Decision analysis should run while the current candle is still forming, as it did earlier. Retain related functionality, leave paper trading as is, and use focused verification rather than extensive tests.

## Implementation scope

Use the latest fully completed candle before a forming selection for advisory Decision analysis and Chat chart captures. Keep the forming candle selected and visible, explicitly show the actual analysis cutoff, never include future or forming prices as completed evidence, and keep all backend, bot, execution and paper-trading behavior unchanged. Preserve explicit completed selections and fail closed for missing evidence or ended partial coverage. Retain delayed-response checks against the resolved analysis cutoff. Save observed focused checks in docs/verification.md. No commit.
