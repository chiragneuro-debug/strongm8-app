-- StrongM8 app — Phase 2: program builder links
-- Run after 0002. Safe to re-run.
--
-- A week built from a template remembers which template and which week of the
-- 4-week block it is, and each exercise remembers its template slot, so
-- "duplicate last week" can apply the next template week's sets/reps/rest.
-- (Coach-only notes about a week go in coach_notes, which clients can't read.)

alter table public.programs
  add column if not exists template_id uuid references public.templates (id) on delete set null;

alter table public.weeks
  add column if not exists template_id uuid references public.templates (id) on delete set null,
  add column if not exists template_week int check (template_week between 1 and 4);

alter table public.exercise_prescriptions
  add column if not exists template_slot text;         -- "<session index>:<slot index>", e.g. "0:2"

alter table public.coach_notes
  add column if not exists week_id uuid references public.weeks (id) on delete cascade;

-- Only one week number per program may be live-or-draft at a time is already
-- enforced by unique (program_id, week_number).
