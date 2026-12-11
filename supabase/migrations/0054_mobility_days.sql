-- 0054: the weekly check-in asks on how many days mobility was done.
--
-- Until now question 3 was "Did you do mobility training this week?" with
-- yes / partly / no. It becomes a number of days, 0 to 7 (Chirag, 2026-12-11),
-- so the phase review can rate mobility against the days in the plan.
--
-- mobility_done stays and is still filled in, worked out from the days
-- (all planned days = yes, some = partly, none = no). Older check-ins keep
-- their answer, and everything that reads it keeps working.
--
-- Safe to run more than once. Until it is run the app keeps asking the old
-- question.

alter table public.weekly_feedback
  add column if not exists mobility_days smallint check (mobility_days between 0 and 7);

comment on column public.weekly_feedback.mobility_days is
  'Days the client did their mobility routine that week (0-7), from the weekly check-in. Null on check-ins sent before 0054.';
