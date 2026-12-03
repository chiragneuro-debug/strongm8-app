-- 2026-12-03: "Rest's over" push for a locked phone. One row per client while
-- a rest is running; the server waits out the rest and sends the push only if
-- the row is still the same one (a new set, Skip or ±15 replaces or removes it).
-- Only the server (service key) uses it. Safe to re-run.
create table if not exists public.rest_timers (
  client_id uuid primary key references public.clients (id) on delete cascade,
  seq uuid not null,
  due_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.rest_timers enable row level security;
-- no policies: clients and the coach never read it directly
