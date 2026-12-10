-- StrongM8 app — hand-pinned milestones for the profile timeline
-- Run after 0050. Safe to re-run.
--
--   * the coach pins a moment worth remembering (first unassisted pull-up,
--     first 10 km run); it shows on the timeline for coach and client

create table if not exists public.pinned_milestones (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  title text not null,
  detail text,
  happened_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists pinned_milestones_client_idx on public.pinned_milestones (client_id, happened_on);

alter table public.pinned_milestones enable row level security;
drop policy if exists "client reads own pinned milestones" on public.pinned_milestones;
drop policy if exists "coach full access" on public.pinned_milestones;
create policy "client reads own pinned milestones" on public.pinned_milestones
  for select using (client_id = (select public.current_client_id()));
create policy "coach full access" on public.pinned_milestones
  for all using ((select public.is_coach())) with check ((select public.is_coach()));

grant select, insert, update, delete on public.pinned_milestones to authenticated;
grant all on public.pinned_milestones to service_role;
