# FramePilot Studio

**Public free beta prototype v0.3** — a browser-based short-form video planning and local editing workspace.

Live beta: https://dialouge-duel.github.io/framepilot-studio/

## What works today
- Creative brief and template-based script/scene plan (not LLM-generated).
- Editable dialogue, storyboard directions and scene production methods.
- Character/brand continuity notes.
- Scene-level prompt preparation and export (prompts only; no media generated).
- Browser-local project saving and production-pack download.
- Local Editor: upload scene images/videos, optional audio, burn dialogue captions, assemble a vertical 9:16 WebM using browser MediaRecorder.
- Plans & Credits preview showing the approved proposed model: 50 one-time welcome credits, hybrid monthly/yearly subscriptions plus top-ups, Creator ₹399/month. This is informational only; no credits are issued and no checkout is enabled.

## Honest limitations
This is not yet the complete AI production platform. There is no connected LLM, image/video/voice generation provider, user authentication, cloud project storage, server-side wallet, billing backend or payment processing. Local Editor exports WebM in supported browsers and requires users to provide media files. Video export and audio mixing are browser/device dependent. The 50-credit first-video allocation is a proposed target and is not promised as a live allowance until generation provider costs are measured.

## Zero-spend policy
No paid APIs, subscriptions, AI generation credits or payment services are enabled. Do not add secrets to frontend code. Real AI generation and secure billing require a server-side backend and explicit approval before activating paid services.

## Monetization architecture
- [Monetization architecture](docs/MONETIZATION_ARCHITECTURE.md)
- [PostgreSQL schema blueprint](docs/monetization_schema.sql)

These are design artifacts only, not deployed services.

## Run locally
Open index.html in a modern browser. For service-worker testing, serve the folder over localhost or HTTPS.

## Roadmap / launch gates
1. Improve and browser-test the local editing/export workflow.
2. Select a backend, database and authentication provider with verified free-tier constraints.
3. Implement secure accounts, server-side credit ledger and wallet.
4. Validate real generation unit costs before publishing credit allowances.
5. Obtain explicit approval before connecting any paid AI provider or enabling Razorpay test/live checkout.
6. Add subscriptions, annual billing and top-ups with verified webhooks, refunds, cancellations and reconciliation.
7. Consider mobile app packaging only after the web product has a stable production backend. App store developer enrolment fees are not zero.
