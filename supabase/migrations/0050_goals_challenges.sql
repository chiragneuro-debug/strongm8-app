-- StrongM8 app — measured goals, "Working through" challenges, nutrition phase per week
-- Run after 0049. Safe to re-run.
--
--   * goals get a measure, a start, a target, dates and an outcome when closed
--   * challenges: what the coach and client are working through (coach only)
--   * each week remembers the nutrition phase it was published in

-- 1. Measured goals -----------------------------------------------------------
alter table public.goal_entries
  add column if not exists metric text,          -- what measures it (null = an old, unmeasured goal)
  add column if not exists metric_ref text,      -- the exercise or test name, for 'lift' and 'test'
  add column if not exists start_value numeric,
  add column if not exists target_num numeric,
  add column if not exists unit text,
  add column if not exists start_date date,
  add column if not exists due_date date,
  add column if not exists reviewed_on date,
  add column if not exists closed_on date,
  add column if not exists outcome text;

alter table public.goal_entries drop constraint if exists goal_entries_metric_check;
alter table public.goal_entries add constraint goal_entries_metric_check
  check (metric is null or metric in ('weight', 'body_fat', 'lean_mass', 'lift', 'test', 'workouts', 'manual'));
alter table public.goal_entries drop constraint if exists goal_entries_outcome_check;
alter table public.goal_entries add constraint goal_entries_outcome_check
  check (outcome is null or outcome in ('met', 'dropped', 'replaced'));

-- 2. Challenges ---------------------------------------------------------------
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  title text not null,
  detail text,                                   -- where it stands, in a line
  next_step text,
  trend text not null default 'unknown' check (trend in ('improving', 'no_change', 'worse', 'unknown')),
  started_on date not null default current_date,
  reviewed_on date,
  resolved_on date,
  resolution text,                               -- how it ended
  health_restriction_id uuid references public.health_restrictions (id) on delete set null,
  order_index int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists challenges_client_idx on public.challenges (client_id, resolved_on, started_on);

alter table public.challenges enable row level security;
drop policy if exists "coach full access" on public.challenges;
create policy "coach full access" on public.challenges
  for all using ((select public.is_coach())) with check ((select public.is_coach()));

grant select, insert, update, delete on public.challenges to authenticated;
grant all on public.challenges to service_role;

-- 3. Nutrition phase per week -------------------------------------------------
alter table public.weeks add column if not exists nutrition_phase text;

-- The latest live week of each client is in their current nutrition phase.
-- Earlier weeks are filled in during the profile clean-up.
update public.weeks w
set nutrition_phase = c.nutrition_phase
from public.programs p, public.clients c
where w.program_id = p.id and p.client_id = c.id and p.is_active
  and w.status = 'live' and w.nutrition_phase is null and c.nutrition_phase is not null
  and w.week_number = c.current_week;
