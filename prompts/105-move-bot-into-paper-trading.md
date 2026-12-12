# Prompt 105 — Move the bot into Paper trading

Date: December 7, 2026

## Student request

Browser comment on the Paper trading bot tab: "Move the paper trading bot functionality into the paper trading tab as its own category."

## Implementation scope

Move the existing bot panel from Indicators into Paper trading as a category beside Manual trading. Preserve the existing separate accounts, controls, saved outcomes and session lifecycle. Update navigation, keyboard accessibility, responsive layout, affected browser checks and active navigation documentation. Use the existing offline browser harness with an isolated database and constructed source/model inputs; no production trade or paid provider request. Preserve the pre-existing report and prompt 104 verification changes. Show completed changes for student review; do not commit.

## Student clarification after interruption

"Verify where you are at with moving the paper bot. All you have to do is change the frontend so it is in the paper trading tab. Do not alter any backend files, this is purely a front end task. Make sure the effected backend files retain their functionality. Continue."

The application change remains limited to three frontend files; backend source and dependencies are unchanged. Supporting browser checks and navigation documentation describe and verify that move.
