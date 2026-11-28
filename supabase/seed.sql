-- Optional sample data for a single test client, so you can see something
-- real in the app before wiring up actual clients. Safe to skip — paste this
-- into the Supabase SQL Editor and run it after 0001_init.sql.
--
-- Then, in Supabase Auth (Authentication -> Users), invite/create a user with
-- the email you'll sign in with, copy their User UID, and run:
--
--   update public.clients set auth_user_id = '<paste-the-auth-user-id>'
--   where name = 'Test Client';

insert into public.clients (name, phase, training_status, subscription_status, start_date)
values ('Test Client', 'Hypertrophy', 'Intermediate', 'Active', current_date);

insert into public.programs (client_id, template_base, current_phase, is_active)
select id, 'intermediate', 'Hypertrophy', true
from public.clients where name = 'Test Client';

insert into public.weeks (program_id, week_number, phase_label, status, warmup_notes)
select p.id, 1, 'Hypertrophy — Block 1', 'live',
       '5 min bike + band pull-aparts + 2x bodyweight squats'
from public.programs p
join public.clients c on c.id = p.client_id
where c.name = 'Test Client';

insert into public.sessions (week_id, label, order_index)
select w.id, 'S1 PUSH', 0
from public.weeks w
join public.programs p on p.id = w.program_id
join public.clients c on c.id = p.client_id
where c.name = 'Test Client' and w.week_number = 1;

insert into public.exercise_prescriptions
  (session_id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, coach_suggestion, order_index)
select s.id, 'Push', 'Barbell Bench Press', 4, '6-8', 'last week + 2.5kg if all reps hit', '2-3 min',
       'Pause 1s at the chest on every rep.', 0
from public.sessions s
where s.label = 'S1 PUSH';

insert into public.exercise_prescriptions
  (session_id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, order_index)
select s.id, 'Vertical Pull', 'Lat Pulldown', 3, '10-12', 'moderate, RIR 2', '90s', 1
from public.sessions s
where s.label = 'S1 PUSH';
