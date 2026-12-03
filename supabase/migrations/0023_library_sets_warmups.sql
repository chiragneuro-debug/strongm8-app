-- Phase 10i (2026-12-02): exercise library tab, per-set programming,
-- warm-up sets and supersets. Safe to re-run.
--
-- 1. Library: movement pattern (Squat / Hinge / Lunge / Horizontal Push ...),
--    reps-or-duration, and when it was last edited. Equipment already exists
--    (text[]). The old "pattern" column stays: the week editor still groups
--    exercises by the program slot pattern (Anterior Core, Press ...).
alter table public.exercise_library add column if not exists movement text;
alter table public.exercise_library add column if not exists measure text not null default 'reps';
alter table public.exercise_library drop constraint if exists exercise_library_measure_check;
alter table public.exercise_library add constraint exercise_library_measure_check check (measure in ('reps', 'duration'));
alter table public.exercise_library add column if not exists updated_at timestamptz not null default now();

-- 2. Exercise prescriptions
--    set_plan:    one entry per working set when the sets differ,
--                 e.g. [{"reps":"10","weight":"20 kg"},{"reps":"8","weight":"22.5 kg"}].
--                 null = every set the same (prescribed_reps / prescribed_weight).
--    warmup_sets: warm-up sets before the working sets, same shape. [] = none.
--    superset:    exercises in a session with the same letter are done back to back.
alter table public.exercise_prescriptions add column if not exists set_plan jsonb;
alter table public.exercise_prescriptions add column if not exists warmup_sets jsonb not null default '[]'::jsonb;
alter table public.exercise_prescriptions add column if not exists superset text;

-- 3. Warm-up sets a client logs. Kept apart from logged_sets so they never
--    count towards volume, progress, flags or the weekly report.
create table if not exists public.logged_warmups (
  id uuid primary key default gen_random_uuid(),
  exercise_prescription_id uuid not null references public.exercise_prescriptions (id) on delete cascade,
  client_id uuid references public.clients (id) on delete cascade,
  set_number int not null,
  reps_logged int,
  duration_seconds int,
  weight_logged numeric,
  weight_unit text not null default 'kg' check (weight_unit in ('kg', 'lb')),
  session_date date,
  created_at timestamptz not null default now()
);
create unique index if not exists logged_warmups_one_per_set on public.logged_warmups (exercise_prescription_id, set_number);
create index if not exists logged_warmups_client on public.logged_warmups (client_id);

drop trigger if exists logged_warmups_fill_client on public.logged_warmups;
create trigger logged_warmups_fill_client before insert or update of exercise_prescription_id on public.logged_warmups
  for each row execute function public.logged_sets_fill_client();

alter table public.logged_warmups enable row level security;
drop policy if exists "client reads own warmups" on public.logged_warmups;
drop policy if exists "client logs own warmups" on public.logged_warmups;
drop policy if exists "client edits own warmups" on public.logged_warmups;
drop policy if exists "client deletes own warmups" on public.logged_warmups;
drop policy if exists "coach full access" on public.logged_warmups;
create policy "client reads own warmups" on public.logged_warmups
  for select using (client_id = (select public.current_client_id()));
create policy "client logs own warmups" on public.logged_warmups
  for insert with check (
    public.client_id_for_prescription(exercise_prescription_id) = (select public.current_client_id())
    and exercise_prescription_id in (select ep.id from public.exercise_prescriptions ep where ep.session_id in (select public.client_live_session_ids()))
  );
create policy "client edits own warmups" on public.logged_warmups
  for update using (client_id = (select public.current_client_id()))
  with check (client_id = (select public.current_client_id()));
create policy "client deletes own warmups" on public.logged_warmups
  for delete using (client_id = (select public.current_client_id()));
create policy "coach full access" on public.logged_warmups
  for all using ((select public.is_coach())) with check ((select public.is_coach()));
