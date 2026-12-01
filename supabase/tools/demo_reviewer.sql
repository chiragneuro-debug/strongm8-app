-- Demo client for the payment provider's website review (Razorpay asks for a
-- test login). Everything here is made up: no real client's data.
-- Run in the Supabase SQL Editor. Safe to re-run: it rebuilds the demo client.
-- The login itself (email + password) is created in Supabase → Authentication.

do $$
declare
  v_email text := 'razorpay-review@strongm8.com';
  c uuid;
  p uuid := gen_random_uuid();
  w uuid := gen_random_uuid();
  s1 uuid := gen_random_uuid();
  s2 uuid := gen_random_uuid();
  s3 uuid := gen_random_uuid();
  monday date := date_trunc('week', current_date)::date;
  e record;
  i int;
begin
  -- Keep the login link if the demo client was made before
  select id into c from public.clients where lower(email) = v_email;
  if c is not null then
    delete from public.programs where client_id = c;
    delete from public.weight_logs where client_id = c;
    delete from public.nutrition_logs where client_id = c;
    delete from public.nutrition_targets where client_id = c;
    delete from public.goal_entries where client_id = c;
    update public.clients set status = 'post_assessment', phase = 'Hypertrophy', nutrition_phase = 'Maintenance', current_week = 1,
      currency = 'INR', timezone = 'Asia/Kolkata', main_goal = 'Build strength and keep a steady routine', target_weight = 72
    where id = c;
  else
    insert into public.clients (name, email, status, phase, nutrition_phase, current_week, currency, timezone, start_date, main_goal, target_weight, weight_unit)
    values ('Demo Client', v_email, 'post_assessment', 'Hypertrophy', 'Maintenance', 1, 'INR', 'Asia/Kolkata', monday, 'Build strength and keep a steady routine', 72, 'kg')
    returning id into c;
  end if;

  insert into public.programs (id, client_id, is_active) values (p, c, true);
  insert into public.weeks (id, program_id, week_number, status, start_date, phase_label, client_note, important_instructions)
  values (w, p, 1, 'live', monday, 'Hypertrophy', 'Welcome! This is a sample week to show how the app works.',
          array['Warm up for 5 minutes before every session.', 'Rest days matter: walk, stretch and sleep well.']);

  insert into public.sessions (id, week_id, label, order_index, warmup, cooldown) values
    (s1, w, 'Session 1', 0, '5 minutes of brisk walking or cycling', 'Perform static stretching relevant to the muscle groups trained.'),
    (s2, w, 'Session 2', 1, '5 minutes of brisk walking or cycling', 'Perform static stretching relevant to the muscle groups trained.'),
    (s3, w, 'Session 3', 2, '5 minutes of brisk walking or cycling', 'Perform static stretching relevant to the muscle groups trained.');

  insert into public.exercise_prescriptions (session_id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_rest, order_index) values
    (s1, 'Squat', 'Goblet Squat', 3, '10-12', '90s', 0),
    (s1, 'Push', 'Dumbbell Bench Press', 3, '10-12', '90s', 1),
    (s1, 'Horizontal Pull', 'Seated Cable Row', 3, '10-12', '90s', 2),
    (s1, 'Core', 'Plank', 2, '30s', '45s', 3),
    (s2, 'Hinge', 'Romanian Deadlift', 3, '10-12', '90s', 0),
    (s2, 'Vertical Pull', 'Lat Pulldown', 3, '10-12', '90s', 1),
    (s2, 'Push', 'Seated Dumbbell Shoulder Press', 3, '10-12', '90s', 2),
    (s2, 'Lunge', 'Reverse Lunge', 2, '10 each side', '60s', 3),
    (s3, 'Squat', 'Leg Press', 3, '12-15', '90s', 0),
    (s3, 'Push', 'Push-up', 3, '8-12', '60s', 1),
    (s3, 'Horizontal Pull', 'One-arm Dumbbell Row', 3, '10-12', '60s', 2),
    (s3, 'Core', 'Dead Bug', 2, '10 each side', '45s', 3);

  insert into public.schedule_days (week_id, day_number, session_id, mobility_set) values
    (w, 1, s1, 'A'), (w, 2, null, null), (w, 3, s2, 'B'), (w, 4, null, 'A'), (w, 5, s3, 'B'), (w, 6, null, null), (w, 7, null, null);

  insert into public.cardio_prescriptions (week_id, day_number, mode, type, duration, intensity, order_index) values
    (w, 2, 'Brisk walk', 'steady', '30 minutes', 'Zone 2', 0),
    (w, 6, 'Cycling', 'steady', '25 minutes', 'Zone 2', 1);

  insert into public.mobility_prescriptions (week_id, set_label, set_note, exercise_name, sets, reps, order_index) values
    (w, 'A', 'Can perform at home', 'Cat-Cow', 2, '10', 0),
    (w, 'A', 'Can perform at home', 'World''s Greatest Stretch', 2, '5 each side', 1),
    (w, 'B', 'Can perform at home', 'Hip Flexor Stretch', 2, '30s hold', 0),
    (w, 'B', 'Can perform at home', 'Thoracic Rotation', 2, '8 each side', 1);

  -- Session 1 logged on day 1 (when today is later in the week)
  if current_date > monday then
    for e in select id, prescribed_sets, prescribed_reps from public.exercise_prescriptions where session_id = s1 loop
      for i in 1..e.prescribed_sets loop
        if e.prescribed_reps = '30s' then
          insert into public.logged_sets (exercise_prescription_id, set_number, duration_seconds, session_date) values (e.id, i, 30, monday);
        else
          insert into public.logged_sets (exercise_prescription_id, set_number, reps_logged, weight_logged, weight_unit, session_date)
          values (e.id, i, 11, 16 + 2 * i, 'kg', monday);
        end if;
      end loop;
    end loop;
  end if;

  insert into public.nutrition_targets (client_id, effective_from, goal, calories_min, calories_max, protein_g, fat_min, fat_max, fiber_g)
  values (c, monday - 28, 'MAINTENANCE', 2100, 2300, 130, 55, 75, 30);

  -- A month of weigh-ins and food logs, gently trending down
  for i in 0..27 loop
    insert into public.weight_logs (client_id, log_date, weight, unit)
    values (c, current_date - i, round((74 - (27 - i) * 0.05 + ((i * 7) % 5) * 0.1)::numeric, 1), 'kg');
    if i % 3 <> 2 then
      insert into public.nutrition_logs (client_id, log_date, calories, protein, carbs, fat, fiber)
      values (c, current_date - i, 2050 + (i * 37) % 300, 115 + (i * 11) % 30, 230, 65, 26);
    end if;
  end loop;

  raise notice 'Demo client ready (%). Now add the login in Authentication → Users.', v_email;
end $$;
