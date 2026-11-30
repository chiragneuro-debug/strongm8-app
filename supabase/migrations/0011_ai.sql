-- Phase 8: AI assistant coach (coach side only).
-- Every AI output is a row in ai_drafts, readable by the coach only.
-- Clients only ever see a weekly note the coach approved (weekly_notes).

alter table public.ai_drafts
  add column if not exists week_id uuid references public.weeks (id) on delete cascade,
  add column if not exists booking_id uuid references public.bookings (id) on delete cascade,
  add column if not exists model text,
  add column if not exists usage jsonb,
  add column if not exists error text;

alter table public.ai_drafts drop constraint if exists ai_drafts_status_check;
alter table public.ai_drafts add constraint ai_drafts_status_check
  check (status in ('running', 'proposed', 'approved', 'rejected', 'failed'));

create index if not exists ai_drafts_client_idx on public.ai_drafts (client_id, kind, created_at desc);
create index if not exists ai_drafts_week_idx on public.ai_drafts (week_id, kind);
create index if not exists ai_drafts_booking_idx on public.ai_drafts (booking_id);

-- The weekly progress note, once the coach approves it. Shown on the
-- client's Progress screen for that week.
create table if not exists public.weekly_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  week_id uuid not null references public.weeks (id) on delete cascade,
  body text not null,
  ai_draft_id uuid references public.ai_drafts (id) on delete set null,
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, week_id)
);

alter table public.weekly_notes enable row level security;

drop policy if exists "client reads own weekly notes" on public.weekly_notes;
create policy "client reads own weekly notes" on public.weekly_notes
  for select using (client_id = public.current_client_id() and public.client_can_see_week(week_id));

drop policy if exists "coach full access" on public.weekly_notes;
create policy "coach full access" on public.weekly_notes
  for all using (public.is_coach()) with check (public.is_coach());

grant select on public.weekly_notes to authenticated;
grant insert, update, delete on public.weekly_notes to authenticated;
grant all on public.weekly_notes to service_role;
grant all on public.ai_drafts to service_role;
