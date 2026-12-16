-- StrongM8 app — asking a client to redo some assessment tests
-- Run after 0056. Safe to re-run.
--
--   * Chirag ticks tests in an assessment (a pull-up video with half reps, say)
--     and asks the client to redo them, with a reason
--   * the client sees a tile on Today (or their onboarding page) and sends the
--     new results; each replaces the old result in the same assessment, with
--     the old value kept in its note
--   * done_at: the client sent it · cancelled_at: Chirag took the ask back

create table if not exists public.test_redos (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  result_id uuid references public.assessment_results (id) on delete set null,
  section text not null,
  test_name text not null,
  unit text,
  reason text,
  asked_at timestamptz not null default now(),
  done_at timestamptz,
  cancelled_at timestamptz
);
create index if not exists test_redos_open_idx on public.test_redos (client_id) where done_at is null and cancelled_at is null;
create index if not exists test_redos_assessment_idx on public.test_redos (assessment_id);
create index if not exists test_redos_result_idx on public.test_redos (result_id);

alter table public.test_redos enable row level security;
drop policy if exists "client reads own test redos" on public.test_redos;
drop policy if exists "coach full access" on public.test_redos;
create policy "client reads own test redos" on public.test_redos
  for select using (client_id = (select public.current_client_id()));
create policy "coach full access" on public.test_redos
  for all using ((select public.is_coach())) with check ((select public.is_coach()));

grant select, insert, update, delete on public.test_redos to authenticated;
grant all on public.test_redos to service_role;
