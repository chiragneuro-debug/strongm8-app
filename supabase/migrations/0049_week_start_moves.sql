-- Chirag, 2026-12-10.
-- Moved start days: a client's week N starts on a set date instead of 7 days
-- after week N-1 (to spread the weekly workload). Used for the plan due date
-- (clients list, Today, calendar), the automatic draft's plan day and start
-- date (lib/cycle.ts, lib/week-draft.ts) and the client's "Bonus days" card.
-- After that week, weeks run every 7 days from the new date as usual.
-- Coach-only (clients see the date once the week is live). Safe to re-run.

create table if not exists public.week_start_moves (
  client_id uuid not null references public.clients (id) on delete cascade,
  week_number int not null,
  starts_on date not null,
  created_at timestamptz not null default now(),
  primary key (client_id, week_number)
);

alter table public.week_start_moves enable row level security;
drop policy if exists "coach full access" on public.week_start_moves;
create policy "coach full access" on public.week_start_moves
  for all using ((select public.is_coach())) with check ((select public.is_coach()));
grant select, insert, update, delete on public.week_start_moves to authenticated;
grant all on public.week_start_moves to service_role;
