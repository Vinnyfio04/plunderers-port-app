# Prompt 78 — Decision setup and SQLite evidence correction

The student reported that Decision API answers all displayed “Missing” and requested diagnosis before correction. Read-only investigation found no valid pair of 1m SMAs, so no provider request ran, and found an independent evidence fingerprint mismatch between browser integer JSON and SQLite REAL values with the same numeric value.

Approval: “Approved. Fix both issues as proposed, add the regression tests, and verify the Decision API works through the actual SQLite-backed app. Do not commit until I review the changes.”

Scope: return actionable setup-required errors before model work; show local readiness and truthful analyst/reviewer stages; normalize equivalent numeric representations for evidence fingerprints without rounding away real revisions; preserve archived IDs/evidence. Add API, frontend-policy and real-browser SQLite regressions. Verify the real model against recorded market history using an isolated SQLite backup, preserving the production account, indicators and archives. Keep execution disabled. Record passing and failed checks in docs/verification.md. Do not commit.
