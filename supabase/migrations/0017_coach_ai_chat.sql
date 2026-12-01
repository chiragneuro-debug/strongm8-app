-- Phase 10c (2026-12-01): "Ask AI", a chat between Chirag and the app's AI.
-- It can look up any client and change DRAFT weeks only (exercises, check-in
-- questions, the "New this week" note), add coach notes and life events.
-- Coach-only. Every request's cost is logged so the monthly cap holds.

create table if not exists public.coach_ai_chats (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'New chat',
  client_id uuid references public.clients (id) on delete set null, -- the client it started from, if any
  messages jsonb not null default '[]'::jsonb,  -- the full API conversation, replayed unchanged
  display jsonb not null default '[]'::jsonb,   -- what the chat page shows: [{role, text, actions?, at}]
  cost_usd numeric(10, 4) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists coach_ai_chats_updated on public.coach_ai_chats (updated_at desc);

create table if not exists public.coach_ai_usage (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid references public.coach_ai_chats (id) on delete set null,
  usage jsonb not null,
  cost_usd numeric(10, 4) not null,
  created_at timestamptz not null default now()
);
create index if not exists coach_ai_usage_created on public.coach_ai_usage (created_at);

alter table public.coach_ai_chats enable row level security;
alter table public.coach_ai_usage enable row level security;

drop policy if exists "coach full access" on public.coach_ai_chats;
create policy "coach full access" on public.coach_ai_chats
  for all using (public.is_coach()) with check (public.is_coach());
drop policy if exists "coach reads usage" on public.coach_ai_usage;
create policy "coach reads usage" on public.coach_ai_usage
  for select using (public.is_coach());

grant select, insert, update, delete on public.coach_ai_chats to authenticated;
grant select on public.coach_ai_usage to authenticated;
grant all on public.coach_ai_chats, public.coach_ai_usage to service_role;
