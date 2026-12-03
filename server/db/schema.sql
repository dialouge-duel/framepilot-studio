create extension if not exists pgcrypto;

create table if not exists users (
 id uuid primary key default gen_random_uuid(),
 email text not null unique,
 password_hash text not null,
 email_verified_at timestamptz,
 created_at timestamptz not null default now()
);

create table if not exists billing_products (
 id text primary key,
 kind text not null check (kind in ('subscription','topup')),
 name text not null,
 amount_minor bigint,
 currency char(3) not null default 'INR',
 interval_unit text check (interval_unit in ('month','year')),
 interval_count integer,
 credit_amount integer,
 active boolean not null default false
);

insert into billing_products(id,kind,name,amount_minor,currency,interval_unit,interval_count,credit_amount,active)
values ('creator_monthly','subscription','Creator Monthly',39900,'INR','month',1,null,false)
on conflict (id) do nothing;

create table if not exists subscriptions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references users(id),
 product_id text not null references billing_products(id),
 provider text not null,
 provider_subscription_id text unique,
 status text not null check(status in ('created','authenticated','active','past_due','cancelled','expired','halted')),
 current_period_start timestamptz,
 current_period_end timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists wallets (
 user_id uuid primary key references users(id),
 available integer not null default 0 check(available >= 0),
 reserved integer not null default 0 check(reserved >= 0),
 updated_at timestamptz not null default now()
);

create table if not exists credit_ledger (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references users(id),
 entry_type text not null check(entry_type in ('welcome_grant','subscription_grant','topup_grant','reserve','consume','release','refund','expiry','admin_adjustment')),
 available_delta integer not null default 0,
 reserved_delta integer not null default 0,
 reference_type text not null,
 reference_id text not null,
 idempotency_key text not null unique,
 description text not null,
 created_at timestamptz not null default now()
);
create index if not exists credit_ledger_user_created_idx on credit_ledger(user_id,created_at desc);

create table if not exists payment_events (
 id uuid primary key default gen_random_uuid(),
 provider text not null,
 provider_event_id text not null,
 event_type text not null,
 signature_verified boolean not null default false,
 payload jsonb not null,
 processed_at timestamptz,
 received_at timestamptz not null default now(),
 unique(provider,provider_event_id)
);

create table if not exists generation_jobs (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references users(id),
 job_type text not null check(job_type in ('image','video','voice')),
 provider text,
 model text,
 quote_credits integer not null check(quote_credits >= 0),
 reserved_credits integer not null check(reserved_credits >= 0),
 status text not null check(status in ('quoted','queued','running','succeeded','failed','cancelled','reconciling')),
 idempotency_key text not null,
 provider_job_id text,
 created_at timestamptz not null default now(),
 completed_at timestamptz,
 unique(user_id,idempotency_key)
);


-- Atomic, idempotent wallet mutation. The caller must use one database transaction.
-- A duplicate idempotency key is a no-op; an invalid/insufficient balance aborts the transaction.
create or replace function framepilot_apply_credit_entry(
 p_user_id uuid,
 p_entry_type text,
 p_available_delta integer,
 p_reserved_delta integer,
 p_reference_type text,
 p_reference_id text,
 p_idempotency_key text,
 p_description text
) returns boolean
language plpgsql
as $$
declare
 v_inserted integer;
begin
 if p_available_delta = 0 and p_reserved_delta = 0 then
  raise exception 'credit_entry_must_change_balance';
 end if;

 insert into credit_ledger(
  user_id, entry_type, available_delta, reserved_delta,
  reference_type, reference_id, idempotency_key, description
 ) values (
  p_user_id, p_entry_type, p_available_delta, p_reserved_delta,
  p_reference_type, p_reference_id, p_idempotency_key, p_description
 )
 on conflict (idempotency_key) do nothing;

 get diagnostics v_inserted = row_count;
 if v_inserted = 0 then
  return false;
 end if;

 update wallets
 set available = available + p_available_delta,
     reserved = reserved + p_reserved_delta,
     updated_at = now()
 where user_id = p_user_id
   and available + p_available_delta >= 0
   and reserved + p_reserved_delta >= 0;

 if not found then
  raise exception 'wallet_missing_or_insufficient_balance';
 end if;

 return true;
end;
$$;


-- Hosted generation lifecycle fields. Apply this migration before enabling AI_PROVIDER_MODE.
alter table generation_jobs add column if not exists prompt text;
alter table generation_jobs add column if not exists requested_seconds integer;
alter table generation_jobs add column if not exists aspect_ratio text;
alter table generation_jobs add column if not exists provider_status text;
alter table generation_jobs add column if not exists output_storage_key text;
alter table generation_jobs add column if not exists output_duration_seconds numeric(8,3);
alter table generation_jobs add column if not exists download_url text;
alter table generation_jobs add column if not exists download_url_expires_at timestamptz;
alter table generation_jobs add column if not exists error_code text;
alter table generation_jobs add column if not exists updated_at timestamptz not null default now();
create unique index if not exists generation_jobs_provider_job_id_idx on generation_jobs(provider,provider_job_id) where provider_job_id is not null;

-- Prevent cross-account idempotency-key collisions; keys are scoped to their owner.
-- For databases created with the earlier schema, remove its global unique constraint.
alter table generation_jobs drop constraint if exists generation_jobs_idempotency_key_key;
create unique index if not exists generation_jobs_user_idempotency_idx on generation_jobs(user_id,idempotency_key);
