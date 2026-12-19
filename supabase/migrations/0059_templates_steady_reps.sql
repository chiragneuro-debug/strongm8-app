-- The Hypertrophy and Strength templates, rewritten (19 December 2026,
-- PHASE-REVIEW-PLAN.md "Changed 19 December").
--
-- Before: a weekly wave (reps down, sets up, rest down from Week 1 to 4), with
-- 60 to 90 s rest on the main lifts in Hypertrophy and 1 to 3 reps on every
-- main lift by Week 4 of Strength.
-- Now: one rep range held through the phase, the load moved by the client's
-- logs (lib/plan-week.ts), a lighter first week, and longer rests.
--
--   Hypertrophy, intermediate and advanced
--     main lifts   3 sets in Week 1, 4 in Weeks 2 to 4 · 6-10 · 2-3 min
--     accessories  2 sets, then 3 · 10-15 · 60-90s
--   Hypertrophy, beginner
--     main lifts   2 sets, then 3 · 8-12 · 2 min
--     accessories  2 sets, then 3 · 10-15 · 60-90s
--   Strength, intermediate and advanced
--     squat, hinge, push, press   3 sets, then 4 · 4-6 in Weeks 1 and 2, 3-5 in Weeks 3 and 4 · 3-5 min
--     lunge and the pulls         3 sets, then 4 · 5-8 · 3-5 min
--     accessories                 2 sets, then 3 · 8-12 · 90s
--   Strength, beginner
--     main lifts   2 sets, then 3 · 5-8 · 2-3 min
--     accessories  2 sets, then 3 · 8-12 · 90s
--
-- Core slots, the sessions, the movements and their order are untouched. So
-- are the Muscular Endurance and Power templates, and any template saved from
-- the plan grid (source_file is null). 8-12 as the other Hypertrophy range is
-- picked in the plan grid, not stored here.
--
-- The old templates are kept in templates_backup_2026_12_19. To go back:
--   update templates t set structure = b.structure from templates_backup_2026_12_19 b where b.id = t.id;

begin;

create table if not exists templates_backup_2026_12_19 as select * from templates;
alter table templates_backup_2026_12_19 enable row level security;

with slots as (
  select t.id, t.level, lower(t.phase) as phase, (w.wk->>'week')::int as week, w.wi, s.si, s.se->>'name' as sname, x.xi, x.sl
  from templates t,
    jsonb_array_elements(t.structure->'weeks') with ordinality w(wk, wi),
    jsonb_array_elements(w.wk->'sessions') with ordinality s(se, si),
    jsonb_array_elements(s.se->'slots') with ordinality x(sl, xi)
  where t.source_file is not null and lower(t.phase) in ('hypertrophy', 'strength')
), next as (
  select id, wi, week, si, sname, xi,
    case
      when lower(sl->>'pattern') in ('anterior core', 'lateral core', 'posterior core', 'rotation', 'core') then sl
      when lower(sl->>'pattern') = 'accessory' then sl || jsonb_build_object(
        'sets', case when week = 1 then '2' else '3' end,
        'reps', case phase when 'hypertrophy' then '10-15' else '8-12' end,
        'rest', case phase when 'hypertrophy' then '60-90s' else '90s' end)
      else sl || jsonb_build_object(
        'sets', case when level = 'beginner' then (case when week = 1 then '2' else '3' end) else (case when week = 1 then '3' else '4' end) end,
        'reps', case
          when phase = 'hypertrophy' then (case when level = 'beginner' then '8-12' else '6-10' end)
          when level = 'beginner' then '5-8'
          when lower(sl->>'pattern') in ('lunge', 'vertical pull', 'horizontal pull') then '5-8'
          when week <= 2 then '4-6'
          else '3-5' end,
        'rest', case
          when phase = 'hypertrophy' then (case when level = 'beginner' then '2 min' else '2-3 min' end)
          when level = 'beginner' then '2-3 min'
          else '3-5 min' end)
    end as sl
  from slots
), sess as (
  select id, wi, week, si, jsonb_build_object('name', sname, 'slots', jsonb_agg(sl order by xi)) as se
  from next group by id, wi, week, si, sname
), wks as (
  select id, wi, jsonb_build_object('week', week, 'sessions', jsonb_agg(se order by si)) as wk
  from sess group by id, wi, week
)
update templates t
set structure = jsonb_build_object('weeks', (select jsonb_agg(wk order by wi) from wks where wks.id = t.id))
where t.source_file is not null and lower(t.phase) in ('hypertrophy', 'strength');

commit;
