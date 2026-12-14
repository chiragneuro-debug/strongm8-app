-- StrongM8 app — the weekly check-in marks the week finished
-- Run after 0055. Safe to re-run.
--
--   * When a client's check-in (weekly_feedback) is first saved, their week is
--     marked finished (weeks.client_completed_at), as if they had tapped
--     "I'm done with this week". Done in the database so a check-in sent
--     offline and synced later counts too.
--   * A week already marked finished keeps its time. Editing a check-in
--     changes nothing.
--   * What follows is unchanged: the 15-minute cycle makes next week's draft
--     for a finished week, and if it was the last week of a phase its review
--     falls due (lib/phase-clock.ts).
--   * Weeks with a check-in from before this update are left as they are.

create or replace function public.checkin_finishes_week()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.weeks w
     set client_completed_at = now()
    from public.programs p
   where w.id = new.week_id
     and p.id = w.program_id
     and p.client_id = new.client_id
     and w.status = 'live'
     and w.client_completed_at is null;
  return new;
end;
$$;

drop trigger if exists checkin_finishes_week on public.weekly_feedback;
create trigger checkin_finishes_week
  after insert on public.weekly_feedback
  for each row execute function public.checkin_finishes_week();
