# Create or resume a handoff

## When ending a session

Update [current.md](current.md) with the client date/timezone, actual checked-out branch/HEAD and publication state, files changed, commands/checks actually performed, observed passes/failures, unrun checks and one concrete next task. Cross-check [verification](../docs/verification.md), current source and dependency files; link the relevant evidence. Distinguish a dated historical pass from a fresh rerun, configured CI from an observed hosted result, and an old PID/configured URL from a current live service.

Preserve student edits and the supplied acceptance requirements. Keep credentials, local environment values, databases, logs and private captures out of the handoff. Record whether the task is committed, published or awaiting student review; an earlier completed commit request does not authorize a new commit. Retain dated snapshots as archives and link current guidance rather than accumulating contradictory current sections.

## When resuming

Read [README](../README.md), [AGENTS.md](../AGENTS.md), [documentation index](../docs/README.md), the latest verification entry and current.md. Inspect actual Git status, source/manifest/lockfile contents and the smallest relevant environment check before editing. Identify pre-existing student edits. Verify remote/CI claims with exact branch/commit evidence when relevant; never infer hosted success from a local pass.

Reuse the installed Python environment and dependency procedure. Production is backend/data/market.db through central schema migrations; preserve recovery data/IDs. Keep fixtures in a separate MARKET_DATABASE with one worker, and keep the private page-only manual account distinct from persistent market/backtest/assessment records. Never turn a historical paper-automation prompt into permission to re-enable retired writes.

For documentation-only work, validate current behavior, commands, links and evidence while explicitly identifying reused application results and any unrun suite. Do not rewrite historical prompt/evidence results to make them appear current. For feature UI work follow the real-browser SmokeTest/AutoLoop instructions in AGENTS.md.
