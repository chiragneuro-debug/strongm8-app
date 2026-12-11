-- StrongM8 app — phase plans: the plan for the next phase, set at each phase review
-- Run after 0052. Safe to re-run.
--
--   * phase_plans: one plan per client and starting week. A plan runs 4, 8 or
--     12 weeks: one, two or three phases planned in one go, still reviewed
--     every 4 weeks.
--   * plan_phases: each 4-week phase inside a plan, with its training phase
--     and what was decided for it: every exercise (maintain or progress, the
--     goal, the est. 1RM the loads are worked from, Weeks 1 to 4), each cardio
--     session's four weekly lines, and mobility.
--   * coach only for now. What the client sees of it (the goals on the "This
--     phase" card) comes with a later stage.

create table if not exists public.phase_plans (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  from_week int not null,                    -- the first week number the plan covers
  length_weeks int not null default 4 check (length_weeks in (4, 8, 12)),
  status text not null default 'active' check (status in ('draft', 'active', 'ended')),
  load_base text not null default 'last' check (load_base in ('last', 'best')),  -- est. 1RM of the phase just finished, or best ever
  level text,                                -- beginner / intermediate / advanced when it was planned
  template_id uuid references public.templates (id) on delete set null,          -- the template it was started from, if any
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, from_week)
);
create index if not exists phase_plans_client_idx on public.phase_plans (client_id, from_week desc);

create table if not exists public.plan_phases (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.phase_plans (id) on delete cascade,
  position int not null check (position between 1 and 3),
  phase_type text not null,                  -- Hypertrophy / Strength / Muscular Endurance / Power / Rehab / Maintenance
  from_week int not null,
  to_week int not null,
  -- [{ label, rows: [{ exercise, pattern, aim, goal, last, best, pick, refVolume, step, weeks: [{ sets, reps, pct, weight, rest } x4] }] }]
  sessions jsonb not null default '[]'::jsonb,
  -- [{ mode, intensity, aim, weeks: [text x4] }]
  cardio jsonb not null default '[]'::jsonb,
  -- { aim: keep | progress, note }
  mobility jsonb not null default '{}'::jsonb,
  retest text check (retest in ('ask', 'move')),
  unique (plan_id, position)
);
create index if not exists plan_phases_plan_idx on public.plan_phases (plan_id, position);

alter table public.phase_plans enable row level security;
alter table public.plan_phases enable row level security;
drop policy if exists "coach full access" on public.phase_plans;
drop policy if exists "coach full access" on public.plan_phases;
create policy "coach full access" on public.phase_plans
  for all using ((select public.is_coach())) with check ((select public.is_coach()));
create policy "coach full access" on public.plan_phases
  for all using ((select public.is_coach())) with check ((select public.is_coach()));

grant select, insert, update, delete on public.phase_plans to authenticated;
grant select, insert, update, delete on public.plan_phases to authenticated;
grant all on public.phase_plans to service_role;
grant all on public.plan_phases to service_role;
