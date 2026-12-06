-- A tick on a draft week: when Chirag publishes it, the client is asked to
-- book a follow-up call (push or email), and their Today screen says so.
alter table public.weeks add column if not exists ask_to_book boolean not null default false;
