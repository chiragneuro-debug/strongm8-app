-- Test data for staging only, never production. Run after both migrations.
--
-- Creates:
--   * you as coach (chirag@strongm8.com)
--   * one "Test Client" with a live Week 1 modelled on a real Week tab:
--     schedule, mobility Set A/B, 3 sessions, cardio, nutrition targets, goals,
--     a restriction, a coach note
--
-- Before running, change the test client's email below to an inbox you can
-- open (e.g. a Gmail "+test" alias). Signing in with that email links the
-- login to the test client automatically; same for the coach email.
-- Re-running wipes and recreates the Test Client.

do $$
declare
  v_client uuid;
  v_program uuid;
  v_week uuid;
  v_s1 uuid; v_s2 uuid; v_s3 uuid;
  v_test_email text := 'chirag.neuro@gmail.com';   -- <-- change me
begin
  insert into public.coaches (name, email)
  values ('Chirag', 'chirag@strongm8.com')
  on conflict (email) do nothing;

  delete from public.clients where name = 'Test Client';

  insert into public.clients
    (name, email, status, phase, training_status, nutrition_phase, current_week,
     subscription_status, start_date, currency, country, profession)
  values
    ('Test Client', v_test_email, 'in_progress', 'Muscular Endurance', 'Intermediate',
     'Calorie Deficit', 1, 'Active', current_date - 3, 'INR', 'India', 'Software engineer')
  returning id into v_client;

  insert into public.health_restrictions
    (client_id, condition, status, programming_notes, client_label, client_explanation)
  values
    (v_client, 'Vitamin D deficiency (bloods)', 'Active', 'Monitor energy; recheck bloods at retest',
     'Vitamin D', 'We''re keeping an eye on energy levels and will recheck at your next tests'),
    (v_client, 'Poor thoracic and hip mobility (overhead squat)', 'Active', 'Mobility Set A/B daily',
     'Mobility', 'Daily mobility work to open up your upper back and hips');

  insert into public.coach_notes (client_id, kind, body, source) values
    (v_client, 'snapshot', 'Goals: fat loss, increase LBM. ME phase, 3 sessions/week.', 'Test data'),
    (v_client, 'timeline', 'Week 1 program went live.', 'Test data');

  insert into public.nutrition_targets
    (client_id, effective_from, goal, calories_min, calories_max, protein_g, fat_min, fat_max, fiber_g)
  values (v_client, current_date - 3, 'FAT LOSS', 1650, 1850, 120, 50, 60, 30);

  insert into public.goal_entries (client_id, horizon, category, description, status, order_index) values
    (v_client, 'short', 'Fat loss', '1.5-2 kg weight loss in 4-6 weeks', 'In progress', 0),
    (v_client, 'short', 'Improve endurance', 'Create Zone 2 endurance base', 'In progress', 1),
    (v_client, 'intermediate', 'Increase LBM', 'Improve LBM by 5% in 6 months', 'Not set', 2);

  insert into public.weight_logs (client_id, log_date, weight) values
    (v_client, current_date - 3, 61.0),
    (v_client, current_date - 2, 60.6),
    (v_client, current_date - 1, 60.5);

  insert into public.programs
    (client_id, template_base, current_phase, training_goals, days_per_week, start_date, is_active)
  values (v_client, 'intermediate', 'Muscular Endurance', 'Fat Loss, Increase LBM', 3, current_date - 3, true)
  returning id into v_program;

  insert into public.weeks
    (program_id, week_number, phase_label, status, start_date, concerns, important_instructions, client_note, published_at)
  values (
    v_program, 1, 'Muscular endurance', 'live', current_date - 3,
    'Vit D deficiency, poor mobility',
    array[
      'For the muscular endurance phase, rest periods are very important. Stick to 30s rest between sets of the same exercise. You can take up to 2-3 minutes between different exercises.',
      'The mentioned weight is a starting point. If you go more than 2 reps outside the rep range on a set, move the weight up or down a step for the next set.'
    ],
    'First week! Focus on technique and the 30s rests.',
    now()
  ) returning id into v_week;

  insert into public.sessions (week_id, label, order_index) values (v_week, 'Session 1', 0) returning id into v_s1;
  insert into public.sessions (week_id, label, order_index) values (v_week, 'Session 2', 1) returning id into v_s2;
  insert into public.sessions (week_id, label, order_index) values (v_week, 'Session 3', 2) returning id into v_s3;

  insert into public.schedule_days (week_id, day_number, mobility_set, session_id) values
    (v_week, 1, 'A', v_s1), (v_week, 2, 'B', null), (v_week, 3, 'A', v_s2), (v_week, 4, 'B', null),
    (v_week, 5, 'A', v_s3), (v_week, 6, 'B', null), (v_week, 7, 'B', null);

  insert into public.cardio_prescriptions (week_id, day_number, mode, duration, intensity, instructions, order_index) values
    (v_week, 1, 'Elliptical', '15 minutes', 'Zone 2', 'Mention the average heart rate, duration, speed, cadence', 0),
    (v_week, 2, 'Stairstepper', '30 minutes', 'Zone 2', 'Mention the average heart rate, duration, speed, cadence', 1),
    (v_week, 4, 'Cycling', '30 minutes', 'Zone 2', 'Mention the average heart rate, duration, speed, cadence', 2),
    (v_week, 5, 'Incline Treadmill Walk', '25 minutes', 'Regular walking pace, 3-4% incline', 'Mention the average heart rate, duration, speed, cadence', 3);

  insert into public.mobility_prescriptions (week_id, set_label, set_note, exercise_name, sets, reps, video_link, order_index) values
    (v_week, 'A', 'Perform at the gym', 'Cat cow', 1, '10', 'https://youtu.be/vuyUwtHl694', 0),
    (v_week, 'A', 'Perform at the gym', 'Banded internal rotation', 1, '10', 'https://youtube.com/shorts/4OfcRKdxACQ', 1),
    (v_week, 'A', 'Perform at the gym', 'Foam roller thoracic extension', 1, '10', 'https://www.youtube.com/watch?v=9Y11Kc0E0og', 2),
    (v_week, 'A', 'Perform at the gym', 'Couch stretch', 1, '15s hold', 'https://www.youtube.com/watch?v=Fg-lwNBzVV8', 3),
    (v_week, 'B', 'Can perform at gym or at home', 'T-spine rotations', 1, '10', 'https://www.youtube.com/watch?v=z2zv526I7M8', 0),
    (v_week, 'B', 'Can perform at gym or at home', 'Scapular CARs', 1, '10', 'https://youtu.be/6lGiQuETyBk', 1),
    (v_week, 'B', 'Can perform at gym or at home', 'Hip 90/90 rotations', 1, '10', 'https://www.youtube.com/watch?v=f_7qIPxw6nE', 2);

  insert into public.exercise_prescriptions
    (session_id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, order_index, progressed_fields) values
    (v_s1, 'Squat', 'Leg Press', 3, '10 to 12', '100 kg', '30s', 0, '{}'),
    (v_s1, 'Push', 'Bench Press (Smith Machine)', 3, '10 to 12', '25 kg on each side', '30s', 1, '{}'),
    (v_s1, 'Press', 'Overhead dumbbell press', 3, '10 to 12', '20 kg dumbbell in each hand', '30s', 2, '{}'),
    (v_s1, 'Accessory', 'Leg Extension', 3, '10 to 12', '64 kg', '30s', 3, '{}'),
    (v_s1, 'Anterior Core', 'Jackknife', 3, '10', 'Bodyweight', '30s', 4, '{}'),
    (v_s1, 'Lateral Core', 'Single arm farmer''s carry', 3, '50s', '25 kg in each hand', '30s', 5, '{}'),
    (v_s2, 'Hinge', 'Romanian Deadlifts', 3, '10 to 12', 'Barbell + 50 kg', '30s', 0, '{}'),
    (v_s2, 'Vertical Pull', 'Chin Ups', 3, 'As many reps as possible', 'Bodyweight', '30s', 1, '{}'),
    (v_s2, 'Horizontal Pull', 'Bent Over Row', 3, '10 to 12', 'Barbell + 30 kg', '30s', 2, '{}'),
    (v_s2, 'Accessory', 'Seated Leg Curls', 3, '10 to 12', '45 kg', '30s', 3, '{}'),
    (v_s2, 'Posterior Core', 'Back Extension', 3, '10', 'Bodyweight', '30s', 4, '{}'),
    (v_s3, 'Lunge', 'Stationary Lunges', 3, '10 to 12', '10 kg in each hand', '30s', 0, '{}'),
    (v_s3, 'Push', 'Incline dumbbell press', 3, '10 to 12', '20 kg dumbbell in each hand', '30s', 1, '{}'),
    (v_s3, 'Vertical Pull', 'Lat pulldown', 3, '10 to 12', '50 kg', '30s', 2, '{}'),
    (v_s3, 'Accessory', 'Dumbbell Lateral Raise', 3, '10 to 12', '10 kg in each hand', '30s', 3, '{}'),
    (v_s3, 'Rotation', 'Cable twist', 3, '10', '20 kg', '30s', 4, '{}');

  -- A draft Week 2 the client must NOT be able to see
  insert into public.weeks (program_id, week_number, phase_label, status)
  values (v_program, 2, 'Muscular endurance', 'draft');
end $$;
