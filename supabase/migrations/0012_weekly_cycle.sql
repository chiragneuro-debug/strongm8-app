-- Weekly cycle: a client can mark their week complete ("I'm done with this
-- week"), which lets next week's draft be made straight away instead of at
-- the noon cut-off on the plan day. Written by the server only.
alter table public.weeks add column if not exists client_completed_at timestamptz;
