-- Chirag, 2026-12-09.
-- Action items from chats: once a day a cheap AI model reads each client's new
-- in-app chat messages and the coach notes the daily WhatsApp review added,
-- and lists only what Chirag has to do. They show on Today under "From your
-- chats" (same tick / Done / Ask AI as the call ones). Coach-only.
-- Safe to re-run.

alter table public.coach_action_items
  add column if not exists source text not null default 'call' check (source in ('call', 'chat'));

-- How far each client's chats have been read (the next run starts from here)
create table if not exists public.chat_actions_checked (
  client_id uuid primary key references public.clients (id) on delete cascade,
  checked_at timestamptz not null default now()
);
alter table public.chat_actions_checked enable row level security;
drop policy if exists "coach full access" on public.chat_actions_checked;
create policy "coach full access" on public.chat_actions_checked
  for all using ((select public.is_coach())) with check ((select public.is_coach()));
grant select, insert, update, delete on public.chat_actions_checked to authenticated;
grant all on public.chat_actions_checked to service_role;
