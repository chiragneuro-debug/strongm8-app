-- Chirag, 2026-12-10.
-- Tasks for moving clients' plan start days (to spread the weekly workload).
-- They live with the call / chat action items, as source 'schedule', and show
-- on Today under "Moving plan days". A task can carry a drafted chat message
-- (sent from Today with one tap) and a date it's due by.
-- Safe to re-run.

alter table public.coach_action_items drop constraint if exists coach_action_items_source_check;
alter table public.coach_action_items
  add constraint coach_action_items_source_check check (source in ('call', 'chat', 'schedule'));

alter table public.coach_action_items
  add column if not exists message text,
  add column if not exists due_on date;
