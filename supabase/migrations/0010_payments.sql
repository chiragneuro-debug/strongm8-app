-- Phase 7: payments through Razorpay subscriptions.
--
-- Clients already pay through Razorpay subscriptions (weekly). The app links
-- each client to theirs, keeps Paid Till up to date from Razorpay's webhooks,
-- moves card subscriptions to a new price at the first renewal on/after its
-- date, and asks UPI clients to approve a new subscription for it (Razorpay
-- can't change the amount of a UPI Autopay).
--
-- Only the server (service role) writes billing data. Clients read their own.

-- Prices: today's rates, so the app can tell who is still on an old price.
insert into public.price_book (currency, amount_minor, effective_from) values
  ('INR', 100000, '2025-01-01'),
  ('CAD', 1600, '2025-01-01'),
  ('USD', 1200, '2025-01-01'),
  ('GBP', 900, '2025-01-01'),
  ('HKD', 9000, '2025-01-01')
on conflict (currency, effective_from) do nothing;

alter table public.subscriptions
  add column if not exists razorpay_customer_id text,
  add column if not exists razorpay_plan_id text,
  add column if not exists amount_minor int,
  add column if not exists payment_method text,          -- upi / card / emandate / ...
  add column if not exists current_period_start date,
  add column if not exists charge_at timestamptz,
  add column if not exists start_at timestamptz,
  add column if not exists ended_at timestamptz,
  add column if not exists replaces_subscription_id uuid references public.subscriptions (id) on delete set null,
  add column if not exists purpose text not null default 'subscribe', -- subscribe / new_price / pay_now
  add column if not exists price_update_scheduled_for date,     -- card: plan change booked for this renewal
  add column if not exists updated_at timestamptz not null default now();

create index if not exists subscriptions_client_idx on public.subscriptions (client_id);

alter table public.payments
  add column if not exists razorpay_invoice_id text,
  add column if not exists method text,
  add column if not exists error text;

-- Every webhook received, once (Razorpay can send the same event twice).
create table if not exists public.billing_events (
  id text primary key,                  -- x-razorpay-event-id
  event text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  error text
);
alter table public.billing_events enable row level security;
drop policy if exists "coach reads billing events" on public.billing_events;
create policy "coach reads billing events" on public.billing_events for select using (public.is_coach());

-- subscriptions / payments / price_book already have "client reads own" and
-- "coach full access" policies (0002). Razorpay data is written by the server.

grant select on public.subscriptions, public.payments, public.billing_events to authenticated;
grant all on public.subscriptions, public.payments, public.billing_events, public.price_book to service_role;
