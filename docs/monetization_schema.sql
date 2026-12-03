-- FramePilot Studio monetization schema (PostgreSQL)
-- Blueprint only; not deployed.
create extension if not exists pgcrypto;

create table app_users (
 id uuid primary key default gen_random_uuid(),
 auth_subject text not null unique,
 email_verified_at timestamptz,
 created_at timestamptz not null default now()
);

create table billing_products (
 id text primary key,
 kind text not null check (kind in ('subscription','topup')),
 name text not null,
 amount_minor bigint check (amount_minor is null or amount_minor >= 0),
 currency char(3) not null default 'INR',
 interval_unit text check (interval_unit in ('month','year')),
 interval_count integer check (interval_count is null or interval_count > 0),
 credit_amount integer check (credit_amount is null or credit_amount >= 0),
 active boolean not null default false
);

create table user_subscriptions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references app_users(id),
 product_id text not null references billing_products(id),
 provider text not null,
 provider_subscription_id text unique,
 status text not null check (status in ('created','authenticated','active','past_due','cancelled','expired','halted')),
 current_period_start timestamptz,
 current_period_end timestamptz,
 cancel_at_period_end boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table credit_wallets (
 user_id uuid primary key references app_users(id),
 available integer not null default 0 check (available >= 0),
 reserved integer not null default 0 check (reserved >= 0),
 updated_at timestamptz not null default now()
);

create table credit_ledger (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references app_users(id),
 entry_type text not null check (entry_type in ('welcome_grant','subscription_grant','topup_grant','reserve','consume','release','refund','expiry','admin_adjustment')),
 available_delta integer not null default 0,
 reserved_delta integer not null default 0,
 reference_type text not null,
 reference_id text not null,
 idempotency_key text not null unique,
 description text not null,
 created_at timestamptz not null default now()
);
create index credit_ledger_user_created_idx on credit_ledger(user_id, created_at desc);

create table payment_events (
 id uuid primary key default gen_random_uuid(),
 provider text not null,
 provider_event_id text not null,
 event_type text not null,
 signature_verified boolean not null default false,
 payload jsonb not null,
 processed_at timestamptz,
 processing_error text,
 received_at timestamptz not null default now(),
 unique(provider, provider_event_id)
);

create table generation_jobs (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references app_users(id),
 job_type text not null check (job_type in ('image','video','voice')),
 provider text,
 model text,
 quote_credits integer not null check (quote_credits >= 0),
 reserved_credits integer not null check (reserved_credits >= 0),
 actual_cost_minor bigint check (actual_cost_minor is null or actual_cost_minor >= 0),
 status text not null check (status in ('quoted','queued','running','succeeded','failed','cancelled','reconciling')),
 idempotency_key text not null unique,
 provider_job_id text,
 created_at timestamptz not null default now(),
 completed_at timestamptz
);
create index generation_jobs_user_created_idx on generation_jobs(user_id, created_at desc);
