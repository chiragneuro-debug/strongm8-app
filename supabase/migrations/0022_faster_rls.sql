-- Phase 10h (2026-12-02): speed. Signed-in reads were slow (100-350 ms each)
-- because the row-level security rules re-ran their checks for every row:
-- "is this the coach?" (is_coach), "which client is this?" (current_client_id,
-- auth.uid) and "is this week live?" (client_can_see_week). A screen reading
-- 2,000 logged sets ran them 2,000 times. Two fixes, with the same rules:
--   1. Each check runs once per query: wrapped as (select ...), Postgres works
--      it out first and reuses the answer (Supabase's own advice for RLS).
--   2. Indexes on the columns these rules and the app join on.
-- Nothing about who can see what changes. Safe to re-run.

-- 1. Indexes (foreign keys aren't indexed automatically)
create index if not exists programs_client_active on public.programs (client_id) where is_active;
create index if not exists programs_client on public.programs (client_id);
create index if not exists weeks_program on public.weeks (program_id, week_number);
create index if not exists sessions_week on public.sessions (week_id);
create index if not exists exercise_prescriptions_session on public.exercise_prescriptions (session_id);
create index if not exists logged_sets_prescription on public.logged_sets (exercise_prescription_id);
create index if not exists schedule_days_week on public.schedule_days (week_id);
create index if not exists cardio_prescriptions_week on public.cardio_prescriptions (week_id);
create index if not exists mobility_prescriptions_week on public.mobility_prescriptions (week_id);
create index if not exists weight_logs_client_date on public.weight_logs (client_id, log_date);
create index if not exists nutrition_logs_client_date on public.nutrition_logs (client_id, log_date);
create index if not exists weekly_feedback_client on public.weekly_feedback (client_id);
create index if not exists weekly_notes_client_week on public.weekly_notes (client_id, week_id);

-- 2. The signed-in client's live weeks and sessions, worked out once per query
create or replace function public.client_live_week_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select w.id from public.weeks w join public.programs p on p.id = w.program_id
  where w.status = 'live' and p.client_id = public.current_client_id()
$$;
create or replace function public.client_live_session_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select s.id from public.sessions s
  where s.week_id in (select public.client_live_week_ids())
$$;
grant execute on function public.client_live_week_ids() to authenticated;
grant execute on function public.client_live_session_ids() to authenticated;

-- Reading program content: same rule (only live weeks), checked once
drop policy if exists "client reads live weeks" on public.weeks;
create policy "client reads live weeks" on public.weeks
  for select using (id in (select public.client_live_week_ids()));
drop policy if exists "client reads live sessions" on public.sessions;
create policy "client reads live sessions" on public.sessions
  for select using (week_id in (select public.client_live_week_ids()));
drop policy if exists "client reads live prescriptions" on public.exercise_prescriptions;
create policy "client reads live prescriptions" on public.exercise_prescriptions
  for select using (session_id in (select public.client_live_session_ids()));
do $$
declare t text;
begin
  foreach t in array array['schedule_days', 'cardio_prescriptions', 'mobility_prescriptions'] loop
    execute format('drop policy if exists "client reads live %s" on public.%I', t, t);
    execute format('create policy "client reads live %s" on public.%I for select using (week_id in (select public.client_live_week_ids()))', t, t);
  end loop;
end $$;
drop policy if exists "client reads own weekly notes" on public.weekly_notes;
create policy "client reads own weekly notes" on public.weekly_notes
  for select using (client_id = (select public.current_client_id()) and week_id in (select public.client_live_week_ids()));

-- 3. Every other rule: wrap is_coach(), current_client_id() and auth.uid() so
--    each runs once per query. Already-wrapped ones are left alone.
do $$
declare
  p record;
  q text;
  c text;
  fix constant text[][] := array[
    array['(?<!SELECT )(public\.)?is_coach\(\)', '(SELECT public.is_coach())'],
    array['(?<!SELECT )(public\.)?current_client_id\(\)', '(SELECT public.current_client_id())'],
    array['(?<!SELECT )auth\.uid\(\)', '(SELECT auth.uid())']
  ];
  i int;
begin
  for p in select schemaname, tablename, policyname, qual, with_check from pg_policies where schemaname = 'public' loop
    q := p.qual;
    c := p.with_check;
    for i in 1 .. array_length(fix, 1) loop
      if q is not null then q := regexp_replace(q, fix[i][1], fix[i][2], 'g'); end if;
      if c is not null then c := regexp_replace(c, fix[i][1], fix[i][2], 'g'); end if;
    end loop;
    if q is distinct from p.qual then
      execute format('alter policy %I on %I.%I using (%s)', p.policyname, p.schemaname, p.tablename, q);
    end if;
    if c is distinct from p.with_check then
      execute format('alter policy %I on %I.%I with check (%s)', p.policyname, p.schemaname, p.tablename, c);
    end if;
  end loop;
end $$;

analyze;
