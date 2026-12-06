# Prompt 92 — Assess and plan AI-assisted interaction

User request, December 5, 2026:

> Read README, AGENTS, and the relevant docs, then create a plan for the following assignment requirement:
>
> **AI-assisted interaction.** Include a chatbot grounded in the workstation’s data and simulated activity, a vision-language model that receives and interprets chart imagery, and two-way real-time speech through a live API. These capabilities are required; students may choose whether they share a provider or model. Explain the context each receives and how its response helps the user understand the workstation.
>
> Analyze how much of this we have implemented currently, then create a plan to implement this. I cannot test two-way real-time speech but implement it and make sure it is verified to work. Do not execute the plan until I approve it

Current branch: `codex/ai-assisted-interaction`, from main `9918adc`. Planning only: inspect source/docs and current provider documentation, save the assessment/verified plan and verification notes. Do not change runtime code, install packages, start a live/provider test, commit or push. Future speech verification must distinguish offline mocks, a real API exchange using synthetic microphone input, and untested physical microphone/speaker behavior; do not substitute a connected session or transcript for actual returned audio.
