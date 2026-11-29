-- A client can mark a session complete even with sets skipped.
-- A session counts as completed when every planned set is logged, or when
-- there's a row here.

create table if not exists public.session_completions (
  client_id uuid not null references public.clients (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (client_id, session_id)
);

alter table public.session_completions enable row level security;

drop policy if exists "client reads own completions" on public.session_completions;
create policy "client reads own completions" on public.session_completions
  for select using (client_id = public.current_client_id());

drop policy if exists "client marks own live sessions" on public.session_completions;
create policy "client marks own live sessions" on public.session_completions
  for insert with check (
    client_id = public.current_client_id()
    and public.client_can_see_week((select s.week_id from public.sessions s where s.id = session_id))
  );

drop policy if exists "client updates own completions" on public.session_completions;
create policy "client updates own completions" on public.session_completions
  for update using (client_id = public.current_client_id())
  with check (
    client_id = public.current_client_id()
    and public.client_can_see_week((select s.week_id from public.sessions s where s.id = session_id))
  );

drop policy if exists "client unmarks own completions" on public.session_completions;
create policy "client unmarks own completions" on public.session_completions
  for delete using (client_id = public.current_client_id());

drop policy if exists "coach manages completions" on public.session_completions;
create policy "coach manages completions" on public.session_completions
  for all using (public.is_coach()) with check (public.is_coach());

grant select, insert, update, delete on public.session_completions to authenticated;
grant all on public.session_completions to service_role;
