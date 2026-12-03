-- 2026-12-03: form checks (Chirag's rules for exercise videos).
--  * A reviewed form video gets a verdict: 'approved' (form is correct) or
--    'needs_work' (needs improvement, with a note the client sees), the
--    exercise it's for and the week it was reviewed in. An exercise's form
--    status is its latest verdict.
--  * exercise_prescriptions.video_reason: why a video is asked for this week
--    ('new', 'flagged', 'needs_work', 'due'); null when Chirag ticked it himself.
-- Safe to re-run.
alter table public.media_uploads
  add column if not exists form_verdict text check (form_verdict in ('approved', 'needs_work')),
  add column if not exists form_note text,
  add column if not exists form_exercise text,
  add column if not exists form_week int;
create index if not exists media_uploads_form_idx on public.media_uploads (client_id, reviewed_at desc) where form_verdict is not null;

alter table public.exercise_prescriptions add column if not exists video_reason text;

-- Only the coach marks a video reviewed or gives a verdict.
create or replace function public.media_review_guard() returns trigger
language plpgsql as $$
begin
  if not public.is_coach() then
    new.reviewed_at := old.reviewed_at;
    new.form_verdict := old.form_verdict;
    new.form_note := old.form_note;
    new.form_exercise := old.form_exercise;
    new.form_week := old.form_week;
  end if;
  return new;
end $$;
