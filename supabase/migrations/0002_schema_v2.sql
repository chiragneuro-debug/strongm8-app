-- StrongM8 app — schema v2 (Phase 0)
-- Run after 0001_init.sql. Safe on a project that only holds v1 test data.
--
-- What this adds:
--   * coach role (coaches table + is_coach()) with full access via RLS
--   * clients only ever see LIVE weeks (v1 let them read drafts)
--   * the full Week-tab structure: day schedule, cardio, mobility
--   * nutrition targets + macros incl. fiber, the real 9 weekly feedback questions
--   * assessments, health register, coach notes, exercise library, templates
--   * chat, media uploads (private storage bucket), bookings, call types
--   * price book, subscriptions, payments, AI drafts, waitlist
--   * explicit grants (newer Supabase projects don't grant table access by default)

-- ===========================================================================
-- Helpers
-- ===========================================================================

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ===========================================================================
-- Coaches
-- ===========================================================================
create table if not exists public.coaches (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users (id) on delete set null,
  name text not null,
  email text not null unique,
  created_at timestamptz not null default now()
);

create or replace function public.is_coach()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coaches where auth_user_id = auth.uid())
$$;

-- ===========================================================================
-- Clients: lifecycle status (replaces ClickUp), profile, billing basics
-- ===========================================================================
alter table public.clients
  add column if not exists email text,
  add column if not exists status text not null default 'in_progress',
  add column if not exists nutrition_phase text,
  add column if not exists current_week int,
  add column if not exists date_of_birth date,
  add column if not exists sex text,
  add column if not exists profession text,
  add column if not exists location text,
  add column if not exists country text,
  add column if not exists timezone text not null default 'Asia/Kolkata',
  add column if not exists currency text not null default 'INR',
  add column if not exists weight_unit text not null default 'kg',
  add column if not exists registration_done boolean not null default false,
  add column if not exists onboarding_done boolean not null default false,
  add column if not exists assessment_done boolean not null default false,
  add column if not exists consented_at timestamptz,
  add column if not exists privacy_version text,
  add column if not exists updated_at timestamptz not null default now();

alter table public.clients drop constraint if exists clients_status_check;
alter table public.clients add constraint clients_status_check
  check (status in ('waitlist', 'to_do', 'in_progress', 'on_hold', 'at_risk', 'completed'));
alter table public.clients drop constraint if exists clients_nutrition_phase_check;
alter table public.clients add constraint clients_nutrition_phase_check
  check (nutrition_phase is null or nutrition_phase in ('Calorie Deficit', 'Maintenance', 'Calorie Surplus'));
alter table public.clients drop constraint if exists clients_currency_check;
alter table public.clients add constraint clients_currency_check
  check (currency in ('INR', 'CAD', 'USD', 'GBP', 'EUR', 'HKD'));
alter table public.clients drop constraint if exists clients_weight_unit_check;
alter table public.clients add constraint clients_weight_unit_check
  check (weight_unit in ('kg', 'lb'));

create unique index if not exists clients_email_unique on public.clients (lower(email)) where email is not null;

drop trigger if exists clients_updated_at on public.clients;
create trigger clients_updated_at before update on public.clients
  for each row execute function public.set_updated_at();

-- ===========================================================================
-- Health register. Clients see only the friendly fields, via a view (below).
-- ===========================================================================
create table if not exists public.health_restrictions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  condition text not null,                 -- coach wording, e.g. "L4-L5 disc irritation"
  status text not null default 'Active'
    check (status in ('Active', 'Resolved', 'Unverified')),
  programming_notes text,                  -- coach-only: what is programmed around it
  last_confirmed date,
  client_label text,                       -- client-facing, e.g. "Lower back"
  client_explanation text,                 -- client-facing, e.g. "We avoid heavy bending under load"
  show_to_client boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Move v1's free-text restrictions into the register, then drop the column so
-- coach wording is never exposed through the client's own row.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'clients' and column_name = 'restrictions') then
    insert into public.health_restrictions (client_id, condition, status, show_to_client)
    select id, restrictions, 'Unverified', false
    from public.clients where coalesce(trim(restrictions), '') <> '';
    alter table public.clients drop column restrictions;
  end if;
end $$;

-- ===========================================================================
-- Coach notes (replaces the Coaching Notes docs). Coach-only.
-- ===========================================================================
create table if not exists public.coach_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  kind text not null default 'timeline'
    check (kind in ('snapshot', 'timeline', 'flag', 'suggestion')),
  body text not null,
  note_date date not null default current_date,
  source text,                              -- e.g. "Weekly call 2026-11-20", "WhatsApp export"
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists coach_notes_client_idx on public.coach_notes (client_id, note_date desc);

-- ===========================================================================
-- Exercise library + program templates
-- ===========================================================================
create table if not exists public.exercise_library (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  library_tab text,       -- Mobility Training / Upper body / Lower body / Core / Resistance Band / Cardio / Plyometrics / Shoulder rehab
  pattern text,           -- Squat / Hinge / Lunge / Push / Press / Vertical Pull / Horizontal Pull / Anterior Core / ...
  video_url text,
  equipment text[] not null default '{}',
  notes text,
  created_at timestamptz not null default now()
);
create unique index if not exists exercise_library_name_unique on public.exercise_library (lower(name));

create table if not exists public.templates (
  id uuid primary key default gen_random_uuid(),
  level text not null check (level in ('beginner', 'intermediate', 'advanced')),
  phase text not null,    -- Muscular Endurance / Hypertrophy / Strength / Power
  days_per_week int,
  name text not null,
  structure jsonb not null default '{}'::jsonb,  -- 4-week block: sessions, slots, sets/reps/rest per week
  source_file text,
  created_at timestamptz not null default now()
);

-- ===========================================================================
-- Programs / weeks / sessions: the Week-tab structure
-- ===========================================================================
alter table public.programs
  add column if not exists training_goals text,
  add column if not exists days_per_week int,
  add column if not exists start_date date,
  add column if not exists end_date date;

alter table public.weeks
  add column if not exists start_date date,
  add column if not exists concerns text,                 -- the Week tab's Concerns cell (client-visible)
  add column if not exists important_instructions text[] not null default '{}',
  add column if not exists client_note text,              -- "NEW THIS WEEK", written/approved by the coach
  add column if not exists published_at timestamptz;

alter table public.weeks drop constraint if exists weeks_status_check;
update public.weeks set status = 'pending_approval' where status = 'pending approval';
alter table public.weeks add constraint weeks_status_check
  check (status in ('draft', 'pending_approval', 'live'));

alter table public.sessions
  add column if not exists warmup text default '5 minutes of jogging/cycling/brisk walking/rope skipping',
  add column if not exists cooldown text default 'Perform static stretching relevant to the muscle groups trained.';

alter table public.exercise_prescriptions
  add column if not exists exercise_library_id uuid references public.exercise_library (id) on delete set null,
  add column if not exists record_video boolean not null default true,
  add column if not exists progressed_fields text[] not null default '{}';  -- e.g. {sets,weight} → highlighted green

-- Day-by-day schedule (G2:M9 on the Week tab)
create table if not exists public.schedule_days (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.weeks (id) on delete cascade,
  day_number int not null check (day_number between 1 and 7),
  mobility_set text check (mobility_set in ('A', 'B')),
  session_id uuid references public.sessions (id) on delete set null,
  unique (week_id, day_number)
);

create table if not exists public.cardio_prescriptions (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.weeks (id) on delete cascade,
  day_number int check (day_number between 1 and 7),
  mode text not null,              -- Elliptical / Cycling / Incline Treadmill Walk ...
  type text,                       -- steady / intervals
  duration text,                   -- "30 minutes"
  work_rest text,                  -- "1:2"
  intensity text,                  -- "Zone 2"
  instructions text,
  progressed_fields text[] not null default '{}',
  order_index int not null default 0
);

create table if not exists public.mobility_prescriptions (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.weeks (id) on delete cascade,
  set_label text not null check (set_label in ('A', 'B')),
  set_note text,                   -- "Perform at the gym" / "Can perform at gym or at home"
  exercise_name text not null,
  exercise_library_id uuid references public.exercise_library (id) on delete set null,
  sets int,
  reps text,                       -- "10", "15s hold"
  video_link text,
  progressed_fields text[] not null default '{}',
  order_index int not null default 0
);

-- ===========================================================================
-- Logging
-- ===========================================================================
alter table public.logged_sets
  add column if not exists client_id uuid references public.clients (id) on delete cascade,
  add column if not exists weight_unit text not null default 'kg',
  add column if not exists duration_seconds int,           -- holds / carries ("50s")
  add column if not exists session_date date not null default current_date,
  add column if not exists updated_at timestamptz not null default now();

alter table public.logged_sets drop constraint if exists logged_sets_weight_unit_check;
alter table public.logged_sets add constraint logged_sets_weight_unit_check check (weight_unit in ('kg', 'lb'));

create or replace function public.client_id_for_prescription(p_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select p.client_id
  from public.exercise_prescriptions ep
  join public.sessions s on s.id = ep.session_id
  join public.weeks w on w.id = s.week_id
  join public.programs p on p.id = w.program_id
  where ep.id = p_id
$$;

update public.logged_sets ls set client_id = public.client_id_for_prescription(ls.exercise_prescription_id)
where client_id is null;

create or replace function public.logged_sets_fill_client()
returns trigger language plpgsql as $$
begin
  new.client_id := public.client_id_for_prescription(new.exercise_prescription_id);
  return new;
end $$;

drop trigger if exists logged_sets_fill_client on public.logged_sets;
create trigger logged_sets_fill_client before insert or update of exercise_prescription_id on public.logged_sets
  for each row execute function public.logged_sets_fill_client();

drop trigger if exists logged_sets_updated_at on public.logged_sets;
create trigger logged_sets_updated_at before update on public.logged_sets
  for each row execute function public.set_updated_at();

alter table public.logged_sets alter column client_id set not null;
create unique index if not exists logged_sets_one_per_set
  on public.logged_sets (exercise_prescription_id, set_number);
create index if not exists logged_sets_client_idx on public.logged_sets (client_id, session_date);

create table if not exists public.cardio_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  cardio_prescription_id uuid references public.cardio_prescriptions (id) on delete set null,
  log_date date not null default current_date,
  mode text,
  duration_minutes numeric,
  distance_km numeric,
  avg_heart_rate int,
  cadence int,
  speed_kmh numeric,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.mobility_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  week_id uuid references public.weeks (id) on delete set null,
  log_date date not null default current_date,
  set_label text check (set_label in ('A', 'B')),
  completed boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  unique (client_id, log_date, set_label)
);

alter table public.weight_logs
  add column if not exists unit text not null default 'kg';

-- diet_logs → nutrition_logs, with fiber; any field can be logged on its own
alter table if exists public.diet_logs rename to nutrition_logs;
alter table public.nutrition_logs
  add column if not exists fiber numeric,
  alter column calories drop not null;

create table if not exists public.nutrition_targets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  effective_from date not null default current_date,
  goal text,                       -- "FAT LOSS"
  calories_min int, calories_max int,
  protein_g int,
  fat_min int, fat_max int,
  fiber_g int,
  carbs_g int,
  notes text,
  created_at timestamptz not null default now(),
  unique (client_id, effective_from)
);

-- Weekly feedback: the 9 questions from the WEEKLY FEEDBACK table.
-- v1's feedback_entries used different questions and held no real data.
drop table if exists public.feedback_entries;
create table if not exists public.weekly_feedback (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  week_id uuid not null references public.weeks (id) on delete cascade,
  resistance_done text check (resistance_done in ('yes', 'partly', 'no')),
  resistance_comment text,
  cardio_done text check (cardio_done in ('yes', 'partly', 'no')),
  cardio_comment text,
  mobility_done text check (mobility_done in ('yes', 'partly', 'no')),
  mobility_comment text,
  exercise_problems boolean,
  exercise_problems_comment text,
  weight_goal_progress boolean,
  weight_goal_comment text,
  performance numeric(2,1) check (performance between 1 and 5),
  performance_comment text,
  sleep numeric(2,1) check (sleep between 1 and 5),
  sleep_comment text,
  energy numeric(2,1) check (energy between 1 and 5),
  energy_comment text,
  anything_else text,
  submitted_at timestamptz not null default now(),
  unique (client_id, week_id)
);

alter table public.goal_entries
  add column if not exists horizon text check (horizon in ('short', 'intermediate', 'long')),
  add column if not exists category text,       -- "Fat loss", "Increase LBM", ...
  add column if not exists evidence text,
  add column if not exists order_index int not null default 0;

-- ===========================================================================
-- Assessments (numbered blocks #1, #2, #3 … as in the Assessments sheet)
-- ===========================================================================
create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  number int not null,
  data_entry_date date,
  is_full_fitness boolean not null default true,  -- bloods/DEXA alone don't count as a retest
  notes text,
  created_at timestamptz not null default now(),
  unique (client_id, number)
);

create table if not exists public.assessment_results (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  section text not null,      -- Vitals / Body composition / Muscular endurance / Power / Balance / Flexibility / Aerobic / Bloods
  test_name text not null,
  value text,
  value_numeric numeric,
  unit text,
  tested_on date,
  notes text,
  order_index int not null default 0
);

-- Retest due 3 months after the most recent full fitness assessment
create or replace view public.assessment_retest_due
with (security_invoker = true) as
select a.client_id,
       max(r.tested_on) as last_fitness_test,
       (max(r.tested_on) + interval '3 months')::date as retest_due_on
from public.assessments a
join public.assessment_results r on r.assessment_id = a.id
where a.is_full_fitness and r.section not in ('Bloods', 'Body composition')
group by a.client_id;

-- ===========================================================================
-- Chat + media
-- ===========================================================================
create table if not exists public.media_uploads (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  kind text not null check (kind in ('form_video', 'physique_photo', 'chat_attachment')),
  storage_path text not null unique,   -- "<client_id>/<uuid>.<ext>" in the client-media bucket
  mime_type text,
  size_bytes bigint,
  duration_seconds numeric,
  exercise_prescription_id uuid references public.exercise_prescriptions (id) on delete set null,
  logged_set_id uuid references public.logged_sets (id) on delete set null,
  caption text,
  reviewed_at timestamptz,
  delete_after date,                    -- retention rule
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,  -- the thread
  sender text not null check (sender in ('client', 'coach')),
  sender_user_id uuid default auth.uid(),
  body text,
  media_upload_id uuid references public.media_uploads (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (body is not null or media_upload_id is not null)
);
create index if not exists messages_thread_idx on public.messages (client_id, created_at);

-- ===========================================================================
-- Calls
-- ===========================================================================
create table if not exists public.call_types (
  code text primary key,
  label text not null,
  duration_minutes int not null,
  calendar_title text not null,        -- "{name}" is replaced with the client's name
  buffer_minutes int not null default 0,
  min_notice_hours int not null default 12
);

insert into public.call_types (code, label, duration_minutes, calendar_title) values
  ('weekly_follow_up', 'Weekly follow-up', 10, 'Weekly Follow Up ({name})'),
  ('onboarding', 'Onboarding call', 30, 'Onboarding ({name})'),
  ('assessment', 'Assessment call', 30, 'Assessment ({name})')
on conflict (code) do nothing;

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  call_type text not null references public.call_types (code),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  google_event_id text unique,
  meet_link text,
  status text not null default 'booked'
    check (status in ('booked', 'cancelled', 'completed', 'no_show')),
  created_at timestamptz not null default now()
);

-- ===========================================================================
-- Billing: one weekly plan per currency, dated price changes
-- ===========================================================================
create table if not exists public.price_book (
  id uuid primary key default gen_random_uuid(),
  currency text not null check (currency in ('INR', 'CAD', 'USD', 'GBP', 'EUR', 'HKD')),
  amount_minor int not null,           -- paise / cents
  billing_interval text not null default 'week',
  effective_from date not null,
  razorpay_plan_id text,
  unique (currency, effective_from)
);

insert into public.price_book (currency, amount_minor, effective_from) values
  ('INR', 150000, '2027-01-01'),
  ('CAD', 2400, '2027-01-01'),
  ('USD', 1800, '2027-01-01'),
  ('GBP', 1400, '2027-01-01'),
  ('EUR', 1500, '2027-01-01'),
  ('HKD', 13500, '2027-01-01')
on conflict (currency, effective_from) do nothing;

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  razorpay_subscription_id text unique,
  status text not null default 'created',
  currency text not null,
  current_period_end date,
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  razorpay_payment_id text unique,
  amount_minor int not null,
  currency text not null,
  status text not null,
  covers_from date,
  covers_to date,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

-- ===========================================================================
-- AI drafts + waitlist (coach-only)
-- ===========================================================================
create table if not exists public.ai_drafts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete cascade,
  kind text not null check (kind in ('week_plan', 'weekly_summary', 'profile', 'flag', 'call_prep')),
  payload jsonb not null,
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'rejected')),
  coach_edits jsonb,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists public.waitlist_leads (
  id uuid primary key default gen_random_uuid(),
  name text,
  email text,
  phone text,
  age int,
  profession text,
  source text default 'website',
  status text not null default 'new' check (status in ('new', 'accepted', 'declined')),
  client_id uuid references public.clients (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ===========================================================================
-- Account linking: on first sign-in (Google or email link), attach the login
-- to the client/coach record with the same email. Emails are verified by the
-- provider before a session exists.
-- ===========================================================================
create or replace function public.link_account()
returns text language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(auth.email());
begin
  if auth.uid() is null or v_email is null then
    return 'none';
  end if;

  update public.coaches set auth_user_id = auth.uid()
  where lower(email) = v_email and auth_user_id is null;

  update public.clients set auth_user_id = auth.uid()
  where lower(email) = v_email and auth_user_id is null;

  if exists (select 1 from public.coaches where auth_user_id = auth.uid()) then
    return 'coach';
  elsif exists (select 1 from public.clients where auth_user_id = auth.uid()) then
    return 'client';
  end if;
  return 'none';
end $$;

-- ===========================================================================
-- Row-level security
-- ===========================================================================

-- A client may see a week only once it's live
create or replace function public.client_can_see_week(p_week_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.weeks w
    join public.programs p on p.id = w.program_id
    where w.id = p_week_id and w.status = 'live'
      and p.client_id = public.current_client_id()
  )
$$;

-- Replace v1's client policies on program content with live-only versions
drop policy if exists "client reads own weeks" on public.weeks;
drop policy if exists "client reads own sessions" on public.sessions;
drop policy if exists "client reads own prescriptions" on public.exercise_prescriptions;
drop policy if exists "client reads own logged sets" on public.logged_sets;
drop policy if exists "client logs own sets" on public.logged_sets;
drop policy if exists "client reads own diet logs" on public.nutrition_logs;
drop policy if exists "client writes own diet logs" on public.nutrition_logs;
drop policy if exists "client updates own diet logs" on public.nutrition_logs;
drop policy if exists "client reads live weeks" on public.weeks;
drop policy if exists "client reads live sessions" on public.sessions;
drop policy if exists "client reads live prescriptions" on public.exercise_prescriptions;
drop policy if exists "client reads own sets" on public.logged_sets;
drop policy if exists "client edits own sets" on public.logged_sets;
drop policy if exists "client deletes own sets" on public.logged_sets;

create policy "client reads live weeks" on public.weeks
  for select using (public.client_can_see_week(id));
create policy "client reads live sessions" on public.sessions
  for select using (public.client_can_see_week(week_id));
create policy "client reads live prescriptions" on public.exercise_prescriptions
  for select using (
    public.client_can_see_week((select s.week_id from public.sessions s where s.id = session_id))
  );

do $$
declare t text;
begin
  foreach t in array array['schedule_days', 'cardio_prescriptions', 'mobility_prescriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "client reads live %s" on public.%I', t, t);
    execute format('create policy "client reads live %s" on public.%I for select using (public.client_can_see_week(week_id))', t, t);
  end loop;
end $$;

-- Logged sets: client reads/writes/edits/deletes their own, only against live weeks
create policy "client reads own sets" on public.logged_sets
  for select using (client_id = public.current_client_id());
create policy "client logs own sets" on public.logged_sets
  for insert with check (
    public.client_id_for_prescription(exercise_prescription_id) = public.current_client_id()
    and public.client_can_see_week((select s.week_id from public.exercise_prescriptions ep
                                    join public.sessions s on s.id = ep.session_id
                                    where ep.id = exercise_prescription_id))
  );
create policy "client edits own sets" on public.logged_sets
  for update using (client_id = public.current_client_id())
  with check (client_id = public.current_client_id());
create policy "client deletes own sets" on public.logged_sets
  for delete using (client_id = public.current_client_id());

-- Tables a client owns rows in: full read/write on their own rows
do $$
declare t text;
begin
  foreach t in array array['cardio_logs', 'mobility_logs', 'nutrition_logs', 'weekly_feedback'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "client manages own %s" on public.%I', t, t);
    execute format('create policy "client manages own %s" on public.%I for all using (client_id = public.current_client_id()) with check (client_id = public.current_client_id())', t, t);
  end loop;
end $$;

drop policy if exists "client deletes own weight logs" on public.weight_logs;
create policy "client deletes own weight logs" on public.weight_logs
  for delete using (client_id = public.current_client_id());

-- Read-only for the client
do $$
declare t text;
begin
  foreach t in array array['nutrition_targets', 'assessments', 'bookings', 'subscriptions', 'payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "client reads own %s" on public.%I', t, t);
    execute format('create policy "client reads own %s" on public.%I for select using (client_id = public.current_client_id())', t, t);
  end loop;
end $$;

alter table public.assessment_results enable row level security;
drop policy if exists "client reads own assessment results" on public.assessment_results;
create policy "client reads own assessment results" on public.assessment_results
  for select using (assessment_id in (select id from public.assessments where client_id = public.current_client_id()));

-- Chat: client reads their thread, sends as 'client', marks coach messages read
alter table public.messages enable row level security;
drop policy if exists "client reads own thread" on public.messages;
drop policy if exists "client sends in own thread" on public.messages;
drop policy if exists "client marks read" on public.messages;
create policy "client reads own thread" on public.messages
  for select using (client_id = public.current_client_id());
create policy "client sends in own thread" on public.messages
  for insert with check (client_id = public.current_client_id() and sender = 'client' and sender_user_id = auth.uid());
create policy "client marks read" on public.messages
  for update using (client_id = public.current_client_id() and sender = 'coach')
  with check (client_id = public.current_client_id() and sender = 'coach');

-- Media: client manages their own uploads
alter table public.media_uploads enable row level security;
drop policy if exists "client manages own media" on public.media_uploads;
create policy "client manages own media" on public.media_uploads
  for all using (client_id = public.current_client_id())
  with check (client_id = public.current_client_id());

-- Shared reference data, readable by any signed-in user
alter table public.exercise_library enable row level security;
alter table public.call_types enable row level security;
alter table public.price_book enable row level security;
drop policy if exists "signed-in reads library" on public.exercise_library;
drop policy if exists "signed-in reads call types" on public.call_types;
drop policy if exists "signed-in reads prices" on public.price_book;
create policy "signed-in reads library" on public.exercise_library for select using (auth.uid() is not null);
create policy "signed-in reads call types" on public.call_types for select using (auth.uid() is not null);
create policy "signed-in reads prices" on public.price_book for select using (auth.uid() is not null);

-- Coach-only tables (no client policies at all)
alter table public.coaches enable row level security;
alter table public.health_restrictions enable row level security;
alter table public.coach_notes enable row level security;
alter table public.templates enable row level security;
alter table public.ai_drafts enable row level security;
alter table public.waitlist_leads enable row level security;

drop policy if exists "coach reads self" on public.coaches;
create policy "coach reads self" on public.coaches for select using (auth_user_id = auth.uid());

-- Coach: full access to every table
do $$
declare t text;
begin
  foreach t in array array[
    'clients', 'programs', 'weeks', 'sessions', 'exercise_prescriptions', 'schedule_days',
    'cardio_prescriptions', 'mobility_prescriptions', 'logged_sets', 'cardio_logs', 'mobility_logs',
    'weight_logs', 'nutrition_logs', 'nutrition_targets', 'weekly_feedback', 'goal_entries',
    'assessments', 'assessment_results', 'health_restrictions', 'coach_notes', 'exercise_library',
    'templates', 'media_uploads', 'messages', 'call_types', 'bookings', 'price_book',
    'subscriptions', 'payments', 'ai_drafts', 'waitlist_leads'
  ] loop
    execute format('drop policy if exists "coach full access" on public.%I', t);
    execute format('create policy "coach full access" on public.%I for all using (public.is_coach()) with check (public.is_coach())', t);
  end loop;
end $$;

-- Client-facing view of the health register: friendly fields only
create or replace view public.my_restrictions as
select id, client_label, client_explanation
from public.health_restrictions
where client_id = public.current_client_id()
  and show_to_client and status <> 'Resolved'
  and client_label is not null;

-- ===========================================================================
-- Storage: private bucket for form videos / photos, one folder per client
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('client-media', 'client-media', false, 209715200)  -- 200 MB
on conflict (id) do nothing;

drop policy if exists "client media: own folder" on storage.objects;
create policy "client media: own folder" on storage.objects
  for all to authenticated
  using (bucket_id = 'client-media' and (storage.foldername(name))[1] = public.current_client_id()::text)
  with check (bucket_id = 'client-media' and (storage.foldername(name))[1] = public.current_client_id()::text);

drop policy if exists "client media: coach" on storage.objects;
create policy "client media: coach" on storage.objects
  for all to authenticated
  using (bucket_id = 'client-media' and public.is_coach())
  with check (bucket_id = 'client-media' and public.is_coach());

-- ===========================================================================
-- Grants. RLS above decides which rows; these decide which roles may try.
-- Signed-out visitors (anon) get nothing.
-- ===========================================================================
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.link_account() to authenticated;
revoke all on all tables in schema public from anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

-- Realtime for chat
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
