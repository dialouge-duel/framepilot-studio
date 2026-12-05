# FramePilot Studio API

This service is a **non-live backend scaffold**. It is not currently deployed.

## Safety defaults
- `BILLING_MODE=disabled`
- `AI_PROVIDER_MODE=disabled`
- Checkout endpoints return unavailable while billing is disabled.
- No payment credentials or AI provider credentials are included.
- Account registration currently grants 50 credits immediately in the database transaction. Email verification, anti-abuse controls and rate-limited signup protections are not implemented; this grant must not be treated as production-safe or exposed to public users until those controls are added.
- Billing remains disabled; checkout and webhook processing are not implemented. Hosted generation remains disabled by default and no production provider has been verified. Do not enable either mode in production.

## Local setup
1. Install Node.js 20+ and PostgreSQL.
2. Create a database and apply `db/schema.sql`.
3. Copy `.env.example` to `.env`, set a random JWT_SECRET (32+ characters), DATABASE_URL and CORS_ORIGIN.
4. Run `npm install`, then `npm test`, then `npm start`.

Health: `GET /api/health`

## Implement before any real launch
- Email verification and safe password reset.
- Auth session refresh/revocation, CSRF strategy if cookie sessions are used, audit logs and abuse controls.
- Atomic ledger procedures for welcome grants, subscription grants, top-ups, reservations, consumption and refunds.
- Full Razorpay order/subscription creation and signature-verified idempotent webhook reconciliation.
- Generation provider adapter, queue, worker, timeout reconciliation, asset storage and actual-cost accounting.
- Database migrations, backups, observability and privacy/data-retention policy.

Never set `BILLING_MODE=enabled` or `AI_PROVIDER_MODE=enabled` with this scaffold. It is not ready to accept money or generate paid media.
