-- Library v5 (2026-12-03): merge Neutral Grip Overhead DB Press into
-- Neutral Grip Dumbbell Overhead Press, keeping the sheet's video. Safe to re-run.
-- Generated from scripts/library-import/merge_duplicates.py.

begin;

-- Neutral Grip Overhead DB Press → Neutral Grip Dumbbell Overhead Press
update public.exercise_prescriptions ep set
  instructions = case when position('(' in ep.exercise_name) > 0 and coalesce(ep.instructions, '') not ilike '%' || substring(ep.exercise_name from '\(([^)]*)\)') || '%'
    then concat_ws(' ', nullif(ep.instructions, ''), initcap(left(substring(ep.exercise_name from '\(([^)]*)\)'), 1)) || substring(substring(ep.exercise_name from '\(([^)]*)\)') from 2) || '.')
    else ep.instructions end,
  exercise_name = k.name, exercise_library_id = k.id
  from public.exercise_library k where k.id = (select id from public.exercise_library where lower(name) = lower('Neutral Grip Dumbbell Overhead Press'))
  and (lower(ep.exercise_name) = lower('Neutral Grip Overhead DB Press') or ep.exercise_library_id = (select id from public.exercise_library where lower(name) = lower('Neutral Grip Overhead DB Press')));
update public.mobility_prescriptions set exercise_library_id = (select id from public.exercise_library where lower(name) = lower('Neutral Grip Dumbbell Overhead Press'))
  where (select id from public.exercise_library where lower(name) = lower('Neutral Grip Dumbbell Overhead Press')) is not null and (exercise_library_id = (select id from public.exercise_library where lower(name) = lower('Neutral Grip Overhead DB Press')) or lower(exercise_name) = lower('Neutral Grip Overhead DB Press'));
update public.exercise_library k set
  equipment = array(select distinct unnest(k.equipment || d.equipment)),
  video_url = coalesce(k.video_url, d.video_url), updated_at = now()
  from public.exercise_library d where k.id = (select id from public.exercise_library where lower(name) = lower('Neutral Grip Dumbbell Overhead Press')) and d.id = (select id from public.exercise_library where lower(name) = lower('Neutral Grip Overhead DB Press'));
delete from public.exercise_library where id = (select id from public.exercise_library where lower(name) = lower('Neutral Grip Overhead DB Press')) and (select id from public.exercise_library where lower(name) = lower('Neutral Grip Dumbbell Overhead Press')) is not null;

update public.exercise_library set video_url = 'https://www.youtube.com/watch?v=gBhh_Y6cTrM', updated_at = now() where lower(name) = lower('Neutral Grip Dumbbell Overhead Press');

commit;
