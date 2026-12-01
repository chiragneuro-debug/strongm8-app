-- Phase 9: waitlist and onboarding in the app (Chirag, 2026-12-01).
--
-- New client statuses (replacing the ClickUp ones):
--   waitlisted       approved from the waitlist, invited, not yet paid
--   onboarded        paid the onboarding fee + registration form; books the onboarding call
--   pre_assessment   onboarding call done: health questionnaire, tests, food + workout logs
--   in_assessment    every assessment submitted: books the assessment call
--   post_assessment  assessment call done: plan being built; subscribes when it's ready
--   active           subscribed and training
--   paused, completed, cancelled
-- (Leads who haven't been approved yet live in waitlist_leads, not clients.)

-- 1. Statuses -----------------------------------------------------------------
alter table public.clients drop constraint if exists clients_status_check;
update public.clients set status = case status
  when 'waitlist' then 'waitlisted'
  when 'to_do' then 'onboarded'
  when 'in_progress' then 'active'
  when 'at_risk' then 'active'
  when 'on_hold' then 'paused'
  else status end;
alter table public.clients add constraint clients_status_check
  check (status in ('waitlisted', 'onboarded', 'pre_assessment', 'in_assessment', 'post_assessment', 'active', 'paused', 'completed', 'cancelled'));
alter table public.clients alter column status set default 'waitlisted';

-- Which calls each status can book
update public.call_types set client_statuses = '{active}' where code = 'weekly_follow_up';
update public.call_types set client_statuses = '{onboarded}' where code = 'onboarding';
update public.call_types set client_statuses = '{in_assessment,active}' where code = 'assessment';

-- 2. Waitlist -----------------------------------------------------------------
alter table public.waitlist_leads drop constraint if exists waitlist_leads_status_check;
update public.waitlist_leads set status = 'approved' where status = 'accepted';
alter table public.waitlist_leads add constraint waitlist_leads_status_check check (status in ('new', 'approved', 'declined'));
alter table public.waitlist_leads
  add column if not exists city text,
  add column if not exists goals text,
  add column if not exists decided_at timestamptz;
create index if not exists waitlist_leads_status_idx on public.waitlist_leads (status, created_at);

-- 3. Onboarding progress, one row per client ------------------------------------
create table if not exists public.onboarding (
  client_id uuid primary key references public.clients (id) on delete cascade,
  fee_paid_at timestamptz,
  fee_amount_minor int,
  fee_currency text,
  fee_payment_id text,
  registration jsonb,               -- the registration form, as answered
  registration_at timestamptz,
  onboarding_call_done_at timestamptz,
  intake jsonb,                     -- Chirag's onboarding-assessment notes from the call
  parq jsonb,                       -- health questionnaire answers
  parq_at timestamptz,
  parq_flagged boolean not null default false,
  parq_cleared_at timestamptz,      -- Chirag has cleared any "yes" answers
  tests_at timestamptz,             -- fitness tests (Assessment #1) submitted
  labs_at timestamptz,              -- blood tests / DEXA submitted (or skipped)
  labs jsonb,                       -- {files: [...], skipped: bool}
  food_log jsonb,                   -- 4 days, meal by meal, with totals
  food_log_at timestamptz,
  workout_logs jsonb,               -- table read from screenshots + notes
  workout_logs_at timestamptz,
  assessments_done_at timestamptz,  -- all of the above in: book the assessment call
  assessment_call_done_at timestamptz,
  plan_ready_at timestamptz,        -- Subscribe appears
  updated_at timestamptz not null default now()
);
alter table public.onboarding enable row level security;
drop policy if exists "client reads own onboarding" on public.onboarding;
create policy "client reads own onboarding" on public.onboarding for select using (client_id = public.current_client_id());
drop policy if exists "coach full access" on public.onboarding;
create policy "coach full access" on public.onboarding for all using (public.is_coach()) with check (public.is_coach());
grant select on public.onboarding to authenticated;
grant all on public.onboarding to service_role;

-- 4. Onboarding fee, in rupees, by date (other currencies convert at the day's rate)
create table if not exists public.onboarding_fees (
  effective_from date primary key,
  amount_inr_minor int not null
);
insert into public.onboarding_fees (effective_from, amount_inr_minor) values
  ('2025-01-01', 200000),
  ('2027-01-01', 400000)
on conflict (effective_from) do nothing;
alter table public.onboarding_fees enable row level security;
drop policy if exists "anyone signed in reads fees" on public.onboarding_fees;
create policy "anyone signed in reads fees" on public.onboarding_fees for select using (auth.uid() is not null);
drop policy if exists "coach full access" on public.onboarding_fees;
create policy "coach full access" on public.onboarding_fees for all using (public.is_coach()) with check (public.is_coach());
grant select on public.onboarding_fees to authenticated;
grant all on public.onboarding_fees to service_role;

-- 5. One-time payments (the onboarding fee) sit alongside subscription payments
alter table public.payments add column if not exists purpose text not null default 'subscription';
alter table public.payments add column if not exists razorpay_order_id text;

-- 6. Photos, videos and reports sent for the assessments (not shown in Chat)
alter table public.media_uploads drop constraint if exists media_uploads_kind_check;
alter table public.media_uploads add constraint media_uploads_kind_check
  check (kind in ('form_video', 'physique_photo', 'chat_attachment', 'assessment'));
