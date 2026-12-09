-- "Needs a push" rows the coach marked as handled (2026-12-09).
-- The client stays off the list for 7 days, unless they pick up more signals
-- than they had when it was marked handled.

create table if not exists public.flag_handled (
  client_id uuid primary key references public.clients(id) on delete cascade,
  handled_at timestamptz not null default now(),
  signal_count smallint not null default 0
);

alter table public.flag_handled enable row level security;
drop policy if exists "coach full access" on public.flag_handled;
create policy "coach full access" on public.flag_handled for all using ((select public.is_coach())) with check ((select public.is_coach()));
