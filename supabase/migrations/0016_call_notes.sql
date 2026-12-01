-- Phase 10b (2026-12-01): Google Meet call notes ("Notes by Gemini").
-- Gemini attaches its notes Doc to the call's Calendar event. The app finds
-- those events (weekly follow-ups, onboarding and assessment calls), matches
-- each to a client by attendee email, title "(Name)" or the booking, and keeps
-- the notes text here. Coach-only. The AI reads them before reviewing a
-- client's draft, preparing a call or writing a progress note.

create table if not exists public.call_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  event_id text not null,
  doc_id text not null,
  call_title text,
  call_at timestamptz not null,
  body text not null,
  fetched_at timestamptz not null default now(),
  unique (event_id, doc_id)
);
create index if not exists call_notes_client on public.call_notes (client_id, call_at desc);

alter table public.call_notes enable row level security;

drop policy if exists "coach full access" on public.call_notes;
create policy "coach full access" on public.call_notes
  for all using (public.is_coach()) with check (public.is_coach());

grant select, insert, update, delete on public.call_notes to authenticated;
grant all on public.call_notes to service_role;
