# FramePilot Studio — Monetization Architecture

Status: design and non-live UI only. No payment provider is connected, no checkout can be initiated, no paid plan is active, and no customer money or AI-provider credits have been spent.

## Approved decisions
- 50 one-time welcome credits per new verified account.
- Hybrid model: monthly and yearly subscriptions plus one-time credit top-ups.
- Creator monthly list price: ₹399/month.
- Annual price, top-up prices, subscription credit allowance and other tiers remain unapproved.
- Editing, project management, captions and local export should not consume generation credits.

## Launch truth
The current product is a static GitHub Pages prototype. It has no authentication, trusted server, database, payment webhook or AI generation provider. The pricing tab is informational only. It must not issue real credits, accept payments or represent a browser-local balance as money-backed value.

## Target architecture
1. Web/PWA client displays plans and server-priced credit quotes; it never calculates authoritative balances.
2. Authentication verifies user identity; one wallet per user.
3. Billing API creates provider orders/subscriptions only after explicit go-live approval and server configuration.
4. Webhook receiver verifies signatures against raw request bodies, stores provider event IDs uniquely, processes events idempotently and reconciles provider state.
5. Entitlement service derives subscription status from verified events; client redirects never prove payment.
6. Append-only credit ledger records grants, reservations, consumption, releases, refunds and expiry. Mutations run in database transactions.
7. Generation orchestrator quotes cost before enqueue, reserves credits, records provider/model/units/actual cost, commits on success and releases on failure.
8. Admin reconciliation audits payments, refunds, credit adjustments and provider cost.

## Credit rules
- Grant 50 welcome credits once after account verification. Enforce with unique idempotency reference welcome:<user_id>; never trust the browser.
- Subscription credits are granted only after verified successful payment/renewal. Define reset, rollover and expiry policy before launch.
- Top-up credits are granted only after verified payment capture. Define expiry/refund policy before launch.
- Reserve credits when generation is accepted; consume on success; release on failed/cancelled jobs. Reconcile ambiguous timeouts before refunding.
- Local editing, captions, timeline operations, project saves and local exports cost zero.
- Show the credit quote and output settings before confirmation.
- Never silently change the price of a queued job.

## PostgreSQL model
See monetization_schema.sql. Wallet balance is a projection of the immutable ledger, not a client-editable value. Unique idempotency keys prevent duplicate grants, charges and webhook processing. Never store card numbers, CVV or payment credentials.

## Server API contract (not deployed)
| Method | Route | Purpose |
|---|---|---|
| GET | /api/billing/catalog | Published plans and top-up SKUs |
| GET | /api/wallet | Authenticated balance and ledger summary |
| POST | /api/billing/checkout | Create provider checkout for a published SKU |
| POST | /api/webhooks/razorpay | Verify/process provider events |
| POST | /api/generation/quote | Server-priced generation quote |
| POST | /api/generation/jobs | Reserve credits and enqueue approved job |
| GET | /api/generation/jobs/:id | Job status and credit settlement |

All API routes require authentication, authorization, rate limits and schema validation except the webhook, which requires provider signature verification. Webhook processing is idempotent. Checkout completion in the browser is not proof of payment.

## Environment configuration (names only)
```dotenv
BILLING_MODE=disabled
PAYMENT_PROVIDER=razorpay
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
DATABASE_URL=
AUTH_ISSUER_URL=
AI_PROVIDER_MODE=disabled
```
Secrets belong in a hosting secret manager, never GitHub Pages, source code or browser JavaScript. With BILLING_MODE=disabled, checkout and payment side effects remain unavailable.

## Pricing/unit economics gate
Creator monthly is set to ₹399 as requested, but included credits and annual/top-up prices remain unset. Measure model cost by model, resolution, duration, voice seconds, retries, storage and payment fees. Determine credit conversion and allowances from measured costs, taxes/fees, support, abuse reserve and target gross margin. Do not promise generation volumes until validated.

## Launch checklist
- [ ] Choose backend/database/auth provider and verify free-tier limits and data location.
- [ ] Implement server APIs and database migrations.
- [ ] Implement verified account creation and one-time welcome grant.
- [ ] Finalize yearly price, top-up SKUs, subscription allowance, rollover/expiry and refund policies.
- [ ] Connect Razorpay in test mode only after explicit approval.
- [ ] Test signatures, duplicate/out-of-order webhooks, refunds, cancellations and renewals.
- [ ] Add admin reconciliation and abuse/rate controls.
- [ ] Validate generation cost per action and publish transparent credit quotes.
- [ ] Obtain explicit approval before live payments or any paid AI provider.
