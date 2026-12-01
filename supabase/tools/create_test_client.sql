-- A brand-new test client that looks like a real one on first sign-in:
--   * signs in as TEST_CLIENT_EMAIL, e.g. a "+" address of your own Gmail
--     (Gmail delivers it to your normal inbox; sign in with the emailed code)
--   * a copy of an active client's history (SOURCE_CLIENT_EMAIL; only read)
--   * a PRETEND active Razorpay subscription (UPI Autopay, Rs 1,000/week),
--     paid till later this week. Razorpay is never contacted for it.
-- Its name is "Test Client", which switches the first-sign-in tour on (lib/tour.ts).
-- Replace SOURCE_CLIENT_EMAIL and TEST_CLIENT_EMAIL (3 places) before running.
-- Run in the Supabase SQL Editor. Safe to re-run: it rebuilds the copy.

do $$
declare
  v_source_email text := 'SOURCE_CLIENT_EMAIL';      -- the real client to copy from
  v_test_email   text := 'TEST_CLIENT_EMAIL';   -- the test client
  src uuid;
  dst uuid;
  r record;
  n int;
begin
  select id into src from public.clients where lower(email) = lower(v_source_email);
  -- Create the test client the first time
  insert into public.clients (name, email, status, weight_unit, currency, timezone)
  select 'Test Client', lower(v_test_email), 'in_progress', 'kg', 'INR', 'Asia/Kolkata'
  where not exists (select 1 from public.clients where lower(email) = lower(v_test_email));
  select id into dst from public.clients where lower(email) = lower(v_test_email);
  if src is null then raise exception 'No client with email %', v_source_email; end if;
  if dst is null then raise exception 'No client with email %', v_test_email; end if;
  if src = dst then raise exception 'Source and test client are the same'; end if;

  -- Clear the test client's training data
  delete from public.programs where client_id = dst;          -- weeks, sessions, exercises, sets, schedule, cardio, mobility, feedback follow
  delete from public.logged_sets where client_id = dst;
  delete from public.cardio_logs where client_id = dst;
  delete from public.mobility_logs where client_id = dst;
  delete from public.weekly_feedback where client_id = dst;
  delete from public.weight_logs where client_id = dst;
  delete from public.nutrition_logs where client_id = dst;
  delete from public.nutrition_targets where client_id = dst;
  delete from public.goal_entries where client_id = dst;
  delete from public.assessments where client_id = dst;
  delete from public.block_targets where client_id = dst;

  -- Old id → new id, for everything that other rows point at
  create temp table _map (old uuid primary key, new uuid not null default gen_random_uuid()) on commit drop;
  insert into _map (old) select id from public.programs where client_id = src;
  insert into _map (old) select w.id from public.weeks w join public.programs p on p.id = w.program_id where p.client_id = src;
  insert into _map (old) select s.id from public.sessions s where s.week_id in (select old from _map);
  insert into _map (old) select e.id from public.exercise_prescriptions e where e.session_id in (select old from _map);
  insert into _map (old) select c.id from public.cardio_prescriptions c where c.week_id in (select old from _map);
  insert into _map (old) select a.id from public.assessments a where a.client_id = src;

  -- Copies a row as JSON with new ids swapped in, so no column list is needed
  insert into public.programs
    select (jsonb_populate_record(null::public.programs, to_jsonb(x) || jsonb_build_object('id', m.new, 'client_id', dst))).*
    from public.programs x join _map m on m.old = x.id where x.client_id = src;
  insert into public.weeks
    select (jsonb_populate_record(null::public.weeks, to_jsonb(x) || jsonb_build_object('id', m.new, 'program_id', mp.new))).*
    from public.weeks x join _map m on m.old = x.id join _map mp on mp.old = x.program_id;
  insert into public.sessions
    select (jsonb_populate_record(null::public.sessions, to_jsonb(x) || jsonb_build_object('id', m.new, 'week_id', mw.new))).*
    from public.sessions x join _map m on m.old = x.id join _map mw on mw.old = x.week_id;
  insert into public.exercise_prescriptions
    select (jsonb_populate_record(null::public.exercise_prescriptions, to_jsonb(x) || jsonb_build_object('id', m.new, 'session_id', ms.new))).*
    from public.exercise_prescriptions x join _map m on m.old = x.id join _map ms on ms.old = x.session_id;
  insert into public.schedule_days
    select (jsonb_populate_record(null::public.schedule_days, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'week_id', mw.new, 'session_id', ms.new))).*
    from public.schedule_days x join _map mw on mw.old = x.week_id left join _map ms on ms.old = x.session_id;
  insert into public.cardio_prescriptions
    select (jsonb_populate_record(null::public.cardio_prescriptions, to_jsonb(x) || jsonb_build_object('id', m.new, 'week_id', mw.new))).*
    from public.cardio_prescriptions x join _map m on m.old = x.id join _map mw on mw.old = x.week_id;
  insert into public.mobility_prescriptions
    select (jsonb_populate_record(null::public.mobility_prescriptions, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'week_id', mw.new))).*
    from public.mobility_prescriptions x join _map mw on mw.old = x.week_id;

  -- Logs
  insert into public.logged_sets
    select (jsonb_populate_record(null::public.logged_sets, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'client_id', dst, 'exercise_prescription_id', me.new))).*
    from public.logged_sets x join _map me on me.old = x.exercise_prescription_id where x.client_id = src;
  insert into public.cardio_logs
    select (jsonb_populate_record(null::public.cardio_logs, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'client_id', dst, 'cardio_prescription_id', mc.new))).*
    from public.cardio_logs x left join _map mc on mc.old = x.cardio_prescription_id where x.client_id = src;
  insert into public.mobility_logs
    select (jsonb_populate_record(null::public.mobility_logs, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'client_id', dst, 'week_id', mw.new))).*
    from public.mobility_logs x left join _map mw on mw.old = x.week_id where x.client_id = src;
  insert into public.weekly_feedback
    select (jsonb_populate_record(null::public.weekly_feedback, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'client_id', dst, 'week_id', mw.new))).*
    from public.weekly_feedback x join _map mw on mw.old = x.week_id where x.client_id = src;
  insert into public.weight_logs
    select (jsonb_populate_record(null::public.weight_logs, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'client_id', dst))).*
    from public.weight_logs x where x.client_id = src;
  insert into public.nutrition_logs
    select (jsonb_populate_record(null::public.nutrition_logs, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'client_id', dst))).*
    from public.nutrition_logs x where x.client_id = src;
  insert into public.nutrition_targets
    select (jsonb_populate_record(null::public.nutrition_targets, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'client_id', dst))).*
    from public.nutrition_targets x where x.client_id = src;
  insert into public.goal_entries
    select (jsonb_populate_record(null::public.goal_entries, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'client_id', dst))).*
    from public.goal_entries x where x.client_id = src;
  insert into public.block_targets
    select (jsonb_populate_record(null::public.block_targets, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'client_id', dst))).*
    from public.block_targets x where x.client_id = src;

  -- Assessments, without blood tests
  insert into public.assessments
    select (jsonb_populate_record(null::public.assessments, to_jsonb(x) || jsonb_build_object('id', m.new, 'client_id', dst))).*
    from public.assessments x join _map m on m.old = x.id where x.client_id = src;
  insert into public.assessment_results
    select (jsonb_populate_record(null::public.assessment_results, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'assessment_id', ma.new))).*
    from public.assessment_results x join _map ma on ma.old = x.assessment_id where x.section <> 'Bloods';

  -- Same week, phase and targets as the source, so Today and Progress line up
  update public.clients d set
    current_week = s.current_week, phase = s.phase, nutrition_phase = s.nutrition_phase,
    training_status = s.training_status, weight_unit = s.weight_unit, timezone = s.timezone,
    target_weight = s.target_weight, main_goal = s.main_goal, status = 'in_progress'
  from public.clients s where s.id = src and d.id = dst;

  select count(*) into n from public.logged_sets where client_id = dst;
  raise notice 'Copied: % weeks, % logged sets, % weigh-ins',
    (select count(*) from public.weeks w join public.programs p on p.id = w.program_id where p.client_id = dst),
    n, (select count(*) from public.weight_logs where client_id = dst);
end $$;


-- Pretend active subscription (status shows as Active on Me and on Payments)
do $$
declare
  dst uuid;
begin
  select id into dst from public.clients where lower(email) = 'TEST_CLIENT_EMAIL';
  delete from public.subscriptions where client_id = dst;
  insert into public.subscriptions (client_id, razorpay_subscription_id, status, payment_method, amount_minor, currency,
                                    current_period_start, current_period_end, charge_at, start_at, purpose, updated_at)
  values (dst, 'sub_TEST_newclient', 'active', 'upi', 100000, 'INR',
          current_date - 2, current_date + 4, (current_date + 5)::timestamp + time '04:00', '2026-01-05 04:00+05:30', 'subscribe', now());
  update public.clients set paid_till = current_date + 4, subscription_status = 'Active' where id = dst;
  raise notice 'Pretend subscription added: paid till %', current_date + 4;
end $$;
