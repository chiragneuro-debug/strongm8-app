-- StrongM8 client app — Phase 1 schema
-- Mirrors the Data model section of the "StrongM8 Client App — Phase 1 Plan" doc.
-- Run this against a fresh Supabase project (SQL Editor, or `supabase db push`).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Clients
-- ---------------------------------------------------------------------------
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users (id) on delete set null,
  name text not null,
  phone text,
  clickup_task_id text,
  phase text,              -- Muscular Endurance / Hypertrophy / Strength / Rehab / Maintenance
  training_status text,    -- Beginner / Intermediate / Advanced (experience level)
  subscription_status text default 'Active', -- Active / Paused / Cancelled / Halted
  paid_till date,
  start_date date,
  restrictions text,        -- medical notes / physical restrictions — never program around these
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Programs — a client has one active program at a time
-- ---------------------------------------------------------------------------
create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  created_date date not null default current_date,
  template_base text,      -- beginner / intermediate / advanced
  current_phase text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists one_active_program_per_client
  on public.programs (client_id)
  where is_active;

-- ---------------------------------------------------------------------------
-- Weeks
-- ---------------------------------------------------------------------------
create table if not exists public.weeks (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  week_number int not null,
  phase_label text,
  status text not null default 'draft'
    check (status in ('draft', 'pending approval', 'live')),
  warmup_notes text,
  created_at timestamptz not null default now(),
  unique (program_id, week_number)
);

-- ---------------------------------------------------------------------------
-- Sessions
-- ---------------------------------------------------------------------------
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.weeks (id) on delete cascade,
  label text not null,        -- e.g. "S1 PUSH", "Lower 1"
  order_index int not null default 0
);

-- ---------------------------------------------------------------------------
-- Exercise prescriptions
-- ---------------------------------------------------------------------------
create table if not exists public.exercise_prescriptions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  pattern text,                -- Squat / Hinge / Push / Vertical Pull / Horizontal Pull / ...
  exercise_name text not null,
  prescribed_sets int,
  prescribed_reps text,        -- free text: "8-12", "AMRAP", etc.
  prescribed_weight text,
  prescribed_rest text,
  video_link text,
  instructions text,
  coach_suggestion text,
  is_progressed boolean not null default false,
  order_index int not null default 0
);

-- ---------------------------------------------------------------------------
-- Logged sets — the direct replacement for today's CLIENT RESPONSES columns
-- ---------------------------------------------------------------------------
create table if not exists public.logged_sets (
  id uuid primary key default gen_random_uuid(),
  exercise_prescription_id uuid not null references public.exercise_prescriptions (id) on delete cascade,
  set_number int not null,
  reps_logged int,
  weight_logged numeric,
  rir_logged numeric,
  notes text,
  logged_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Weight logs — by client, any day
-- ---------------------------------------------------------------------------
create table if not exists public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  log_date date not null default current_date,
  weight numeric not null,
  notes text,
  created_at timestamptz not null default now(),
  unique (client_id, log_date)
);

-- ---------------------------------------------------------------------------
-- Diet logs — by client, daily (calories only to start)
-- ---------------------------------------------------------------------------
create table if not exists public.diet_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  log_date date not null default current_date,
  calories int not null,
  protein numeric,
  carbs numeric,
  fat numeric,
  notes text,
  created_at timestamptz not null default now(),
  unique (client_id, log_date)
);

-- ---------------------------------------------------------------------------
-- Feedback entries — by client, once per week (same six questions as the
-- Feedback tab today)
-- ---------------------------------------------------------------------------
create table if not exists public.feedback_entries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  week_id uuid references public.weeks (id) on delete set null,
  sleep smallint check (sleep between 1 and 5),
  energy smallint check (energy between 1 and 5),
  stress smallint check (stress between 1 and 5),
  soreness smallint check (soreness between 1 and 5),
  motivation smallint check (motivation between 1 and 5),
  satisfaction smallint check (satisfaction between 1 and 5),
  comments text,
  created_at timestamptz not null default now(),
  unique (client_id, week_id)
);

-- ---------------------------------------------------------------------------
-- Goal entries — set by coach, tracked over time
-- ---------------------------------------------------------------------------
create table if not exists public.goal_entries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  description text not null,
  target_value text,
  status text not null default 'Not set'
    check (status in ('Met', 'Partial', 'In progress', 'Not set', 'Not measured')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row-level security — a client can only ever see/write their own rows.
-- The coach (Chirag) reads everything through the service-role key from a
-- server-only context (the coach view isn't built in this thin slice yet),
-- never through the client-facing anon/authenticated role.
-- ---------------------------------------------------------------------------

create or replace function public.current_client_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.clients where auth_user_id = auth.uid()
$$;

alter table public.clients enable row level security;
alter table public.programs enable row level security;
alter table public.weeks enable row level security;
alter table public.sessions enable row level security;
alter table public.exercise_prescriptions enable row level security;
alter table public.logged_sets enable row level security;
alter table public.weight_logs enable row level security;
alter table public.diet_logs enable row level security;
alter table public.feedback_entries enable row level security;
alter table public.goal_entries enable row level security;

create policy "client reads own row" on public.clients
  for select using (auth_user_id = auth.uid());

create policy "client reads own programs" on public.programs
  for select using (client_id = public.current_client_id());

create policy "client reads own weeks" on public.weeks
  for select using (
    program_id in (select id from public.programs where client_id = public.current_client_id())
  );

create policy "client reads own sessions" on public.sessions
  for select using (
    week_id in (
      select w.id from public.weeks w
      join public.programs p on p.id = w.program_id
      where p.client_id = public.current_client_id()
    )
  );

create policy "client reads own prescriptions" on public.exercise_prescriptions
  for select using (
    session_id in (
      select s.id from public.sessions s
      join public.weeks w on w.id = s.week_id
      join public.programs p on p.id = w.program_id
      where p.client_id = public.current_client_id()
    )
  );

create policy "client reads own logged sets" on public.logged_sets
  for select using (
    exercise_prescription_id in (
      select ep.id from public.exercise_prescriptions ep
      join public.sessions s on s.id = ep.session_id
      join public.weeks w on w.id = s.week_id
      join public.programs p on p.id = w.program_id
      where p.client_id = public.current_client_id()
    )
  );
create policy "client logs own sets" on public.logged_sets
  for insert with check (
    exercise_prescription_id in (
      select ep.id from public.exercise_prescriptions ep
      join public.sessions s on s.id = ep.session_id
      join public.weeks w on w.id = s.week_id
      join public.programs p on p.id = w.program_id
      where p.client_id = public.current_client_id()
    )
  );

create policy "client reads own weight logs" on public.weight_logs
  for select using (client_id = public.current_client_id());
create policy "client writes own weight logs" on public.weight_logs
  for insert with check (client_id = public.current_client_id());
create policy "client updates own weight logs" on public.weight_logs
  for update using (client_id = public.current_client_id());

create policy "client reads own diet logs" on public.diet_logs
  for select using (client_id = public.current_client_id());
create policy "client writes own diet logs" on public.diet_logs
  for insert with check (client_id = public.current_client_id());
create policy "client updates own diet logs" on public.diet_logs
  for update using (client_id = public.current_client_id());

create policy "client reads own feedback" on public.feedback_entries
  for select using (client_id = public.current_client_id());
create policy "client writes own feedback" on public.feedback_entries
  for insert with check (client_id = public.current_client_id());

create policy "client reads own goals" on public.goal_entries
  for select using (client_id = public.current_client_id());

-- No insert/update/delete policies beyond the above are created for the coach
-- side on purpose: Phase 1's coach view runs server-side with the service-role
-- key (bypasses RLS entirely), kept out of the client bundle. Add explicit
-- coach policies here only if a browser-based coach view is built later.
