-- The new way in (ONBOARDING-PLAN.md, Chirag 2026-12-05): one form instead of
-- the onboarding call, the app suggests a level and Chirag confirms it, the
-- tests open straight away, then one Start call. Bloods and DEXA are due by
-- Week 4 unless Chirag asks for them before Week 1.
--
-- Anyone who has already paid the onboarding fee stays on the old steps
-- ('v1'); everyone else, and every new client, gets the new ones ('v2').

alter table public.onboarding
  add column if not exists pathway text not null default 'v2' check (pathway in ('v1', 'v2')),
  add column if not exists suggested_level text,
  add column if not exists suggested_level_why text,
  add column if not exists level_confirmed_at timestamptz,
  add column if not exists labs_required boolean not null default false;

update public.onboarding set pathway = 'v1'
where fee_paid_at is not null
   or client_id in (select id from public.clients where status <> 'waitlisted');

-- The calls for the new steps
insert into public.call_types (code, label, duration_minutes, calendar_title, client_statuses, cancel_notice_hours, sort_order) values
  ('start', 'Start call', 40, 'Start Call ({name})', '{pre_assessment,in_assessment}', 12, 4),
  ('hello', 'Hello call (optional)', 10, 'Hello Call ({name})', '{onboarded,pre_assessment}', 12, 5)
on conflict (code) do nothing;

-- "Reps at this weight" sets: on the last set, as many good reps as they can
-- (stopping 1-2 short of failure), so the app can estimate a 1-rep max.
alter table public.exercise_prescriptions
  add column if not exists rep_test boolean not null default false;
