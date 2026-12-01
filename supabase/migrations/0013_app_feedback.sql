-- Beta: when each client first used the app, and their feedback on it
-- (asked about a week in).

alter table public.clients add column if not exists app_first_seen_at timestamptz;

create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  ease int check (ease between 1 and 5),          -- how easy the app is to use
  vs_sheets text check (vs_sheets in ('much_worse', 'worse', 'same', 'better', 'much_better', 'never_used')),
  liked text,                                     -- what they like
  problems text,                                  -- what's confusing or not working
  wishes text,                                    -- what they'd add or change
  created_at timestamptz not null default now()
);
create index if not exists app_feedback_client_idx on public.app_feedback (client_id, created_at desc);

alter table public.app_feedback enable row level security;

drop policy if exists "client sends own app feedback" on public.app_feedback;
create policy "client sends own app feedback" on public.app_feedback
  for insert with check (client_id = public.current_client_id());

drop policy if exists "client reads own app feedback" on public.app_feedback;
create policy "client reads own app feedback" on public.app_feedback
  for select using (client_id = public.current_client_id());

drop policy if exists "coach full access" on public.app_feedback;
create policy "coach full access" on public.app_feedback
  for all using (public.is_coach()) with check (public.is_coach());

grant select, insert on public.app_feedback to authenticated;
grant all on public.app_feedback to service_role;
