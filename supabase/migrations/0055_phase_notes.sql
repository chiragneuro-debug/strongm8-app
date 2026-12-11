-- StrongM8 app — phase notes: what the client is told at the start of each phase
-- Run after 0054. Safe to re-run.
--
--   * phase_notes: one row per client and phase (its first week number).
--       note  — the short phase note Chirag writes at the phase review.
--       goals — the per-exercise goals of the phase plan, copied here when the
--               plan or the note is saved, so the client's "This phase" card can
--               show them. The plan itself (phase_plans, plan_phases) stays
--               coach only.
--   * The client reads their own rows. The app shows a phase's note and goals
--     only once that phase's first week is live.

create table if not exists public.phase_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  from_week int not null,                    -- the first week number of the phase
  note text,
  -- [{ exercise, session, kind: volume | e1rm | note, goal, note, ref, refWeek, unit }]
  goals jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, from_week)
);
create index if not exists phase_notes_client_idx on public.phase_notes (client_id, from_week desc);

alter table public.phase_notes enable row level security;
drop policy if exists "client reads own phase notes" on public.phase_notes;
drop policy if exists "coach full access" on public.phase_notes;
create policy "client reads own phase notes" on public.phase_notes
  for select using (client_id = (select public.current_client_id()));
create policy "coach full access" on public.phase_notes
  for all using ((select public.is_coach())) with check ((select public.is_coach()));

grant select, insert, update, delete on public.phase_notes to authenticated;
grant all on public.phase_notes to service_role;
