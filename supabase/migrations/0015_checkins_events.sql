-- Phase 10a (2026-12-01)
--  1. Personal check-in questions: 2-4 questions per client per week, under
--     the 9 standard WEEKLY FEEDBACK questions ("YOUR CHECK-IN THIS WEEK").
--     They live on the week (so they carry into next week's draft and the
--     coach edits them with the rest of the plan); the answers live on the
--     client's check-in.
--  2. Life events: travel, illness, festivals, procedures... with dates.
--     Coach-only. Shown on the coach's weight and strength charts and given
--     to the AI. The AI can suggest them (status 'suggested') from chat,
--     check-ins and notes; the coach confirms or dismisses.

-- 1. Check-in questions -------------------------------------------------------
-- [{ "id": "q_x1", "text": "How was your knee on squats? (0 = no pain, 10 = worst)", "kind": "pain" | "yesno" | "text" }]
alter table public.weeks
  add column if not exists checkin_questions jsonb not null default '[]'::jsonb;

-- { "q_x1": { "value": 3, "exercise": "Goblet squat", "comment": "only on the last set" } }
alter table public.weekly_feedback
  add column if not exists checkin_answers jsonb not null default '{}'::jsonb;

-- 2. Life events --------------------------------------------------------------
create table if not exists public.life_events (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  kind text not null check (kind in ('travel', 'illness', 'injury', 'festival', 'procedure', 'work', 'moved', 'other')),
  label text not null,
  starts_on date not null,
  ends_on date,
  status text not null default 'confirmed' check (status in ('confirmed', 'suggested', 'dismissed')),
  source text,                       -- 'coach' or where the AI found it ("chat 28 Nov")
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index if not exists life_events_client on public.life_events (client_id, starts_on);

alter table public.life_events enable row level security;

drop policy if exists "coach full access" on public.life_events;
create policy "coach full access" on public.life_events
  for all using (public.is_coach()) with check (public.is_coach());

grant select, insert, update, delete on public.life_events to authenticated;
grant all on public.life_events to service_role;
