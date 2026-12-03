-- 2026-12-03: a smoother onboarding.
--  * assessment_deadline: the date the assessment call should be done by, set to
--    2 weeks after the onboarding call (Chirag can give one more week). After
--    it, the place may go to someone on the waitlist.
--  * released_at: when Chirag passed the place on (the client is cancelled).
--  * The assessment call can be booked during the assessments, not only after
--    them, so clients pick a date inside the 2 weeks.
-- Safe to re-run.
alter table public.onboarding add column if not exists assessment_deadline date;
alter table public.onboarding add column if not exists released_at timestamptz;

update public.call_types set client_statuses = '{pre_assessment,in_assessment,active}' where code = 'assessment';

-- Anyone already in Pre-Assessment gets 2 weeks from their onboarding call
update public.onboarding o set assessment_deadline = (o.onboarding_call_done_at at time zone 'Asia/Kolkata')::date + 14
  from public.clients c
 where c.id = o.client_id and c.status = 'pre_assessment' and o.assessment_deadline is null and o.onboarding_call_done_at is not null;
