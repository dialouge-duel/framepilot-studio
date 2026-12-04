# FramePilot API operations

## Generation switches

The API is deliberately fail-closed. Keep these values until the production launch checklist is complete:

- `AI_PROVIDER_MODE=disabled`
- `BILLING_MODE=disabled`

Hosted generation requires a provisioned PostgreSQL database, a Runpod Serverless endpoint, model weights mounted into the worker, and private S3-compatible storage. Never put provider or storage secrets in the browser or repository.

## Database

Apply `server/db/schema.sql` to a new database. For an existing database, back up first and apply the additive `generation_jobs` columns and per-user idempotency index. The schema file is idempotent for those additions. Review existing constraints before production migration.

## Background reconciliation

Run the one-shot reconciler on a schedule (for example, once per minute) as a separate server process:

```sh
cd server
npm install
npm run reconcile
```

It checks Runpod jobs that already have a provider job ID, updates queued/running state, settles credits only after validating completed output, and releases reserved credits after a confirmed provider failure. Provider/network errors are deferred for a later run. Invalid completed output stays in `reconciling` for operator review. Reconciliation uses the same output validator as the synchronous API settlement path.

Do not run the reconciler with `AI_PROVIDER_MODE=enabled` until database migrations and provider secrets are verified. The reconciler is a one-shot process; use the host's scheduler rather than relying on an in-process timer.

### Important limitation: ambiguous submissions

A network timeout after a Runpod `/run` request may occur after Runpod accepted the job but before FramePilot received its job ID. Those jobs are marked `reconciling` with credits still reserved. The current Runpod adapter does not provide a reliable lookup by FramePilot request ID, so these records require provider-side investigation; do not automatically refund them or submit a duplicate job.

## Customer delivery

The API validates completed outputs at both the provider adapter and settlement boundaries: HTTPS delivery URL, non-empty bucket, `framepilot/outputs/` object prefix, bounded duration, and a short-lived URL expiry (maximum 24 hours). Job status responses suppress expired URLs and report `download_url_expired`; they do not silently return a stale link. Before production, implement an authenticated download endpoint that checks job ownership and mints a fresh short-lived URL from the private object store. Also add lifecycle cleanup, retention policy, malware/content checks, and audit logging.

## Launch gates

Do not enable customer generation or payments until:
1. Model licence and commercial use are reviewed.
2. A real GPU benchmark and quality/reliability test is approved and completed.
3. Storage access is private and signed delivery is refreshed securely.
4. Database migrations, backups, queue recovery and monitoring are verified.
5. Abuse prevention, moderation, privacy, terms, support and deletion flows are in place.
6. Billing webhooks, reconciliation, refunds, tax/invoice handling and credit grants are implemented and tested.
7. A strict infrastructure spend cap and automatic shutdown/scale-to-zero policy are approved.

No infrastructure is provisioned by these source-code changes.
