# Prompt 108 — Simple beginner-friendly Chat formatting

Date: December 7, 2026

## Student request

Remove text effects such as literal **Wait** markers because the dashboard does not render them as bold. Keep text simple, easy to understand and well organized, with some bullet lists. The target audience is unfamiliar with trading.

## Implementation scope

Extend the shared Chat presentation instructions to require plain text, short sentences, explanations of unfamiliar trading terms and bullet lines for comparisons. Add a small display-only normalizer for assistant emphasis/backticks/list markers, keeping Vue text escaping, original user messages, raw tool evidence, numerical facts and IDs intact. Keep all trading/decision/account/voice/data safeguards unchanged. Verify the existing language flow and real browser display with isolated constructed responses, save evidence and run the required offline browser SmokeTest. Reuse installed dependencies. Preserve prior work; do not commit.
