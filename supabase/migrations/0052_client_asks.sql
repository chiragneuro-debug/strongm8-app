-- Chirag, 2026-12-10.
-- Ask the client: an action item on Today can be turned into a tile on that
-- client's home page. The client either types a reply or uploads a file (a
-- blood report, say). The answer reaches Chirag as a normal chat message, and
-- the item on his Today page shows "Client answered" until he ticks it done.
--   ask_kind        null = not asked · 'reply' · 'upload'
--   ask_text        what the client sees on the tile (Chirag can edit it)
--   answered_at     when the client replied or uploaded
--   answer          their typed reply (or the file name for an upload)
-- Safe to re-run.

alter table public.coach_action_items
  add column if not exists ask_kind text check (ask_kind in ('reply', 'upload')),
  add column if not exists ask_text text,
  add column if not exists asked_at timestamptz,
  add column if not exists answered_at timestamptz,
  add column if not exists answer text;

create index if not exists coach_action_items_asks on public.coach_action_items (client_id)
  where ask_kind is not null and answered_at is null and status <> 'done';
