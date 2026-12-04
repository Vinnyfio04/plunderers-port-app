# Prompt 81 — Repair chart loading against the running app

Student: “Ok now the chart does not load at all, analyze the problem and fix it. Report back when the solution is implemented and verified”.

Inspect the actual frontend/backend rather than relying only on isolated chart fixtures. Observed frontend 200, backend health/docs/history timeout, full-core backend CPU and readable SQLite history. Diagnose the installed Yahoo listener's clean-close loop, reproduce safely, repair subscription lifecycle without replacing dependencies, protect production IDs/data, restart only the verified backend if required, add regression coverage and verify the actual SQLite-backed workstation in a browser. Preserve all existing Decision API/Workspace/chart changes and leave work uncommitted for review. Record failed and passing checks in docs/verification.md.
