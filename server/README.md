# FramePilot Studio API

This service is a **non-live backend scaffold**. It is not currently deployed.

## Safety defaults
- `BILLING_MODE=disabled`
- `AI_PROVIDER_MODE=disabled`
- Checkout endpoints return unavailable while billing is disabled.
- No payment credentials or AI provider credentials are included.
- Account registration creates a zero-credit wallet. The 50-credit welcome grant is withheld until email verification is implemented. Do not change this by trusting a client-side flag.
- The checkout/webhook/generation settlement paths are intentionally incomplete and return disabled/not-implemented responses. Do not enable billing in production.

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
