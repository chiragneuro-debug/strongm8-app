-- StrongM8 app — Phase 6: progress, profile, assessment retests
-- Run after 0006. Safe to re-run.
--
--   * target weight and main goal on the client (for the weight chart and header)
--   * the coach's targets for the next 4-week block (clients see these)
--   * clients can submit their own retest results (through the server)

alter table public.clients
  add column if not exists target_weight numeric,
  add column if not exists main_goal text;

create table if not exists public.block_targets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  from_week int not null,                 -- first week of the 4-week block
  description text not null,
  status text not null default 'active' check (status in ('active', 'met', 'partly', 'not_met')),
  order_index int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists block_targets_client_idx on public.block_targets (client_id, from_week desc);

alter table public.block_targets enable row level security;
drop policy if exists "client reads own block targets" on public.block_targets;
drop policy if exists "coach full access" on public.block_targets;
create policy "client reads own block targets" on public.block_targets for select using (client_id = public.current_client_id());
create policy "coach full access" on public.block_targets for all using (public.is_coach()) with check (public.is_coach());

alter table public.assessments
  add column if not exists submitted_by text check (submitted_by in ('coach', 'client', 'import'));
update public.assessments set submitted_by = 'import' where submitted_by is null and notes = 'Imported from the Assessments sheet';

grant select on public.block_targets to authenticated;
grant insert, update, delete on public.block_targets to authenticated;
