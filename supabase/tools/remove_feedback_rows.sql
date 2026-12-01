-- The old program sheets had a WEEKLY FEEDBACK table under the last session.
-- In some weeks the importer read it as exercises ("WEEKLY FEEDBACK",
-- "Did you complete all resistance training sessions?", ...), and the weekly
-- drafts then copied those rows forward. This removes them: the
-- "WEEKLY FEEDBACK" row and every row after it in the same session.

-- 1. Preview: what will be removed (run this first)
select c.name, w.week_number, w.status, s.label, ep.order_index, ep.exercise_name,
       (select count(*) from public.logged_sets ls where ls.exercise_prescription_id = ep.id) as logged_sets
from public.exercise_prescriptions ep
join public.sessions s on s.id = ep.session_id
join public.weeks w on w.id = s.week_id
join public.programs p on p.id = w.program_id
join public.clients c on c.id = p.client_id
join (
  select session_id, min(order_index) as from_index
  from public.exercise_prescriptions
  where upper(trim(exercise_name)) = 'WEEKLY FEEDBACK'
  group by session_id
) f on f.session_id = ep.session_id and ep.order_index >= f.from_index
order by c.name, w.week_number, ep.order_index;

-- 2. Remove them (permanent)
delete from public.exercise_prescriptions ep
using (
  select session_id, min(order_index) as from_index
  from public.exercise_prescriptions
  where upper(trim(exercise_name)) = 'WEEKLY FEEDBACK'
  group by session_id
) f
where ep.session_id = f.session_id and ep.order_index >= f.from_index;
