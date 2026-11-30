-- Clients can add their own exercise to a session while logging (and log
-- cardio that isn't in the plan: cardio_logs already allows that).
-- Added exercises are flagged, kept out of the coach's week editor and next
-- week's copy, and left out of volume comparisons.

alter table public.exercise_prescriptions
  add column if not exists added_by_client boolean not null default false;

drop policy if exists "client adds own exercises" on public.exercise_prescriptions;
create policy "client adds own exercises" on public.exercise_prescriptions
  for insert with check (
    added_by_client
    and public.client_can_see_week((select s.week_id from public.sessions s where s.id = session_id))
  );

drop policy if exists "client edits own added exercises" on public.exercise_prescriptions;
create policy "client edits own added exercises" on public.exercise_prescriptions
  for update using (
    added_by_client
    and public.client_can_see_week((select s.week_id from public.sessions s where s.id = session_id))
  ) with check (
    added_by_client
    and public.client_can_see_week((select s.week_id from public.sessions s where s.id = session_id))
  );

drop policy if exists "client deletes own added exercises" on public.exercise_prescriptions;
create policy "client deletes own added exercises" on public.exercise_prescriptions
  for delete using (
    added_by_client
    and public.client_can_see_week((select s.week_id from public.sessions s where s.id = session_id))
  );

-- A client-added row can only carry what the client typed: no coach fields.
create or replace function public.client_added_exercise_guard()
returns trigger language plpgsql as $$
begin
  if public.current_client_id() is not null and not public.is_coach() then
    new.added_by_client := true;
    new.coach_suggestion := null;
    new.record_video := false;
    new.progressed_fields := '{}';
    new.template_slot := null;
  end if;
  return new;
end $$;

drop trigger if exists client_added_exercise_guard on public.exercise_prescriptions;
create trigger client_added_exercise_guard before insert or update on public.exercise_prescriptions
  for each row execute function public.client_added_exercise_guard();
