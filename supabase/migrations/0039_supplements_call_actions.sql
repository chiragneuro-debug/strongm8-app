-- Chirag, 2026-12-08.
--  1. Weekly check-in: "Did you take your prescribed supplements this week?"
--     for every client (yes / partly / no, or none = nothing prescribed).
--  2. Action items from call notes: once a call's Gemini notes arrive, a cheap
--     AI model lists only the things Chirag has to do; they show on his Today
--     page until he ticks them done (or hands them to Ask AI). Coach-only.
-- Safe to re-run.

-- 1. Supplements -------------------------------------------------------------
alter table public.weekly_feedback
  add column if not exists supplements_taken text check (supplements_taken in ('yes', 'partly', 'no', 'none')),
  add column if not exists supplements_comment text;

-- 2. Call action items ---------------------------------------------------------
-- When the AI looked at this call's notes for action items (null = not yet)
alter table public.call_notes
  add column if not exists actions_checked_at timestamptz;

create table if not exists public.coach_action_items (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  call_note_id uuid references public.call_notes (id) on delete set null,
  text text not null,
  why text,
  -- open: on Today · with_ai: sent to Ask AI, still on Today until ticked · done
  status text not null default 'open' check (status in ('open', 'with_ai', 'done')),
  ai_chat_id uuid references public.coach_ai_chats (id) on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists coach_action_items_open on public.coach_action_items (status, created_at) where status <> 'done';
create index if not exists coach_action_items_client on public.coach_action_items (client_id);
create index if not exists coach_action_items_note on public.coach_action_items (call_note_id);

alter table public.coach_action_items enable row level security;
drop policy if exists "coach full access" on public.coach_action_items;
create policy "coach full access" on public.coach_action_items
  for all using ((select public.is_coach())) with check ((select public.is_coach()));

grant select, insert, update, delete on public.coach_action_items to authenticated;
grant all on public.coach_action_items to service_role;
