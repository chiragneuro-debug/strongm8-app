-- "Discuss with AI" on a draft week: the Ask AI chat remembers which draft it
-- was opened from, so the conversation is there when Chirag comes back.
alter table public.coach_ai_chats add column if not exists week_id uuid references public.weeks (id) on delete set null;
create index if not exists coach_ai_chats_week on public.coach_ai_chats (week_id, updated_at desc);
