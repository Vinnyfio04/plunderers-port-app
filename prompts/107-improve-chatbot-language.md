# Prompt 107 — Improve chatbot language after plan approval

Date: December 7, 2026

## Student request and approved plan

Create and switch to improved-chatbot-language; review requirements and plan natural question-specific answers from tool results without editing files before approval. The student then approved the plan and requested a thorough system-prompt gap review, a final gap scan before moving on, implementation, checks, preservation of trading safeguards/other backend functionality, and no commit.

Approved approach: preserve existing tool selection, structured evidence and explicit chart-assessment pipeline. Add a bounded tool-free model response-writing step using the actual question, bounded conversation history and tool results. Keep execution authority, privacy, Live/Replay and account boundaries intact. Preserve failures, comparisons, stale-response checks and bounded total timeout; no automatic reassessment/retries. Extend focused SDK/browser tests and run offline regression checks. Record all outcomes and update relevant docs. Real-provider language testing remains separately opt-in.

## Scope and safeguards

Primary application edit is backend/chat_agent.py; supporting focused checks and active docs may change. Do not change accounting, SMA calculations, decision/reviewer rules, execution guards, bot lifecycle, voice, schema, production data, dependencies or existing student work. Use existing Python/Node/packages, isolated fixtures and no provider secrets in evidence. Preserve the earlier frontend paper-bot move and report.md modification. Do not commit.

## Initial prompt gap review

Address question relevance; general trading education versus explicit chart assessment; stale/current/historical authority; proposal versus approval/validity/execution; current Strategy versus historical cycles/backtests/private manual account; missing/null data; source versus local socket; uncertainty and uncalibrated confidence; simulated data and cost assumptions; untrusted text inside history/tool records; duplicate assessments; and failure/retry/timeout behavior. Prompts support accuracy but do not guarantee it. Enforce capability boundaries in code and test their behavior.
