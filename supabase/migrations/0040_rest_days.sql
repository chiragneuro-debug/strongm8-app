-- Rest days chosen by the client (2026-12-08).
-- weekday (1 = Monday ... 7 = Sunday): a standing rest day, every week.
-- rest_date: just that one day. Exactly one of the two is set.
-- On a rest day Today shows rest instead of the planned session, cardio and
-- mobility (they stay available under "Train a session" / "Cardio").

create table if not exists public.rest_days (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  weekday smallint check (weekday between 1 and 7),
  rest_date date,
  created_at timestamptz not null default now(),
  check ((weekday is null) <> (rest_date is null))
);
create unique index if not exists rest_days_weekday on public.rest_days (client_id, weekday) where weekday is not null;
create unique index if not exists rest_days_date on public.rest_days (client_id, rest_date) where rest_date is not null;

alter table public.rest_days enable row level security;
drop policy if exists "coach full access" on public.rest_days;
create policy "coach full access" on public.rest_days for all using ((select public.is_coach())) with check ((select public.is_coach()));
drop policy if exists "client manages own rest days" on public.rest_days;
create policy "client manages own rest days" on public.rest_days for all
  using (client_id = (select public.current_client_id())) with check (client_id = (select public.current_client_id()));
