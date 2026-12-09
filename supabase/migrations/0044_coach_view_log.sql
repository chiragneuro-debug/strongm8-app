-- 2026-12-09: log of the coach using "View as client". Safe to re-run.
create table if not exists public.coach_view_log (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  viewed_at timestamptz not null default now()
);
alter table public.coach_view_log enable row level security;
drop policy if exists "coach logs views" on public.coach_view_log;
create policy "coach logs views" on public.coach_view_log for all using (public.is_coach()) with check (public.is_coach());
