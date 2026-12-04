# Prompt archive

Prompt 85 authorizes switching to main, merging the published codex/decision-api feature branch and pushing main to GitHub.

Prompt 84 approves committing and pushing the reviewed SMA indicator grid and its tests/docs/evidence to the current codex/decision-api branch.

Prompt 83 replaces indicator setup with twenty persistent SMA toggle buttons, windows 10–200 by 10 in four rows of five, with unrestricted simultaneous selection, repeat-click removal and browser/SQLite verification.

Prompt 82 authorizes committing and pushing the reviewed changes on the current codex/decision-api branch, including tests/docs/evidence, while preserving ignored credentials and local databases.

Prompt 81 diagnoses and repairs the actual chart-loading failure: pinned Yahoo client clean-close starvation, bounded receive lifecycle/cleanup, regression tests, backend restart with preserved production IDs and actual SQLite-backed browser verification. Leave changes uncommitted for review.

Prompt 80 supersedes the permanent price-scale lock from prompt 73: restore native automatic price fitting for readability, retain manual scaling, widen the chart overview, add Fit chart/Auto price recovery and verify native gestures/capture mode on desktop/mobile.

Prompt 79 approves Workspace Draft A: five horizontal icon menus, one right-side desktop panel, grouped indicator tools and retained existing functions, verified before reporting and left uncommitted for student review.

Prompt 78 authorizes the diagnosed setup/readiness and SQLite numeric-fingerprint corrections, regression tests and verification on the SQLite-backed app, with no commit before student review.

Prompt 77 diagnoses provider authentication: the real upstream code is `expired_secret_key`. A private replacement credential is required before restarting and repeating the bounded real-model check; no secret belongs in this archive.

Prompt 76 authorizes Feature 1 on `codex/decision-api`: actual separate Strategy account, verified decisions/explanations and request recovery, with automatic execution disabled.

Prompt 74 records the December 3 service restart and verification. Prompt 75 authorizes committing the reviewed chart-navigation package and merging `paper-trading-refinement` into local `main`; it does not authorize a push or implementation of the proposed new features.

Numbered files preserve the requests and scope that produced each project stage. Numbers are retained; a later request can supersede earlier behavior. For example, prompts 12–16 introduced the stored paper account/automation, while prompt 61 replaced the manual UI with a page-only $100,000 account and retired stored-account writes. Prompt 62 adds indicator deletion; prompt 63 makes Workspace sections start collapsed; prompt 64 publishes those changes; prompts 65–66 refresh current documentation and the handoff; prompt 67 requests closing the Part 4.1 live-source acceptance gate; prompt 68 authorizes the pirate-map frontend redesign; prompt 69 publishes the reviewed package; prompt 70 makes the chart map follow pan and zoom with a seamless tile; prompt 71 adds the newest-candle edge constraint; prompt 72 corrects horizontal wheel panning so it never changes candle spacing; prompt 73 also locks the y-axis during horizontal navigation while retaining deliberate price-axis scaling.

Read [the current project README](../README.md), [documentation index](../docs/README.md), [current handoff](../handoffs/current.md) and [verification log](../docs/verification.md) for present behavior and observed results. Historical prompts do not authorize enabling a superseded feature. Data fixtures in `prompts/data/` are explicitly synthetic practice/test inputs and do not prove live Yahoo streaming.
