# FramePilot Studio

**Private beta prototype v0.2** — a cost-aware short-form video production planner.

FramePilot helps creators turn a brief into an editable script, scene plan, storyboard directions and a production checklist before spending money on generated media.

## Run locally

Open `index.html` in a modern browser. For PWA/service-worker testing, serve the folder over localhost or HTTPS.

## Current features

- Responsive web interface
- Editable script and scene breakdown
- Scene timing for 15–60 second formats
- Editable storyboard visual directions
- Per-scene production method selection
- Scene prompt builder
- Character/brand continuity notes
- Browser-local project saving (localStorage)
- Downloadable production pack
- Basic PWA manifest and service worker

## Important limitations

This is **not yet a complete AI generation platform**. Script and storyboard drafts are rule/template-based; no LLM is connected. Image, video, voice generation, automatic editing, cloud accounts, cross-device sync, customer database, subscriptions and payments are not implemented. Saved projects remain in the local browser.

## Zero-upfront-cost policy

No paid APIs, hosting or subscriptions are enabled. A public static beta can use a free static-hosting tier subject to provider limits. Real AI generation at commercial scale needs a funded provider or verified free allowance. Play Store and App Store publication require developer enrolment fees.

## Next milestones

1. Public static beta deployment.
2. Connect a real script-generation model with safe usage limits.
3. Add optional image/video/voice providers and transparent credit accounting.
4. Implement authenticated cloud projects and billing only after cost and demand validation.
5. Prepare Android/iOS wrappers and store compliance.


## Publish the free beta with GitHub Pages

The deployment workflow is already committed at `.github/workflows/deploy.yml`. GitHub blocked its first run because Pages has not yet been enabled for this repository and the connected deployment token cannot create the Pages site on your behalf.

One-time repository setting:
1. Open **Settings → Pages** in this repository.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Open **Actions → Deploy FramePilot Studio to GitHub Pages** and use **Re-run jobs** on the latest failed run.

After that setup, future commits to `main` trigger deployment automatically. The expected site address is `https://dialouge-duel.github.io/framepilot-studio/`; it is not live until the workflow completes successfully.
