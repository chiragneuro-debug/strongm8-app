-- Breaks from training (Chirag, 2026-12-08).
-- Clients can pause themselves from the Me page: at most 2 self-pauses in the
-- last 12 months, each up to 14 days, 28 days in all. Not resumed by the last
-- day = coaching ends (status completed, Razorpay subscription cancelled).
-- Coach pauses are recorded too but don't count and never end on their own.
-- All writes go through the server (secret key); clients can read their own.

create table if not exists public.pauses (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  by_client boolean not null,
  started_on date not null,
  -- Last day to resume (self-pauses only)
  last_day date,
  ended_on date,
  outcome text check (outcome in ('resumed', 'coach_resumed', 'completed', 'reactivated')),
  -- Day the next week starts after coming back
  restart_on date,
  reason text,
  -- When the client agreed to the pause rules on screen
  agreed_at timestamptz,
  razorpay text,
  cancelled_subscriptions text[] not null default '{}',
  cancelled_calls int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists pauses_client_idx on public.pauses (client_id, started_on desc);
-- Only one open pause per client
create unique index if not exists pauses_one_open on public.pauses (client_id) where ended_on is null;

alter table public.pauses enable row level security;
drop policy if exists "coach full access" on public.pauses;
create policy "coach full access" on public.pauses for all using ((select public.is_coach())) with check ((select public.is_coach()));
drop policy if exists "client reads own" on public.pauses;
create policy "client reads own" on public.pauses for select using (client_id = (select public.current_client_id()));
