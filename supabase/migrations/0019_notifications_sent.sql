-- Phase 10e (2026-12-02): a log of every notification the app sends, so the
-- coach can see what each client was told and whether it reached them.
-- (notification_log only remembers "already sent once" keys; this keeps the
-- message and the result.) Coach-only.

create table if not exists public.notifications_sent (
  id bigserial primary key,
  user_id uuid references auth.users (id) on delete set null,
  client_id uuid references public.clients (id) on delete cascade,  -- null when the coach was notified
  kind text not null,             -- messages / new_week / reminders
  title text not null,
  body text,
  url text,
  devices int not null default 0, -- phones/browsers with notifications on
  delivered int not null default 0,
  emailed boolean not null default false,
  outcome text not null check (outcome in ('push', 'email', 'no_device', 'failed', 'off')),
  error text,
  created_at timestamptz not null default now()
);
create index if not exists notifications_sent_created on public.notifications_sent (created_at desc);
create index if not exists notifications_sent_client on public.notifications_sent (client_id, created_at desc);

alter table public.notifications_sent enable row level security;
drop policy if exists "coach reads" on public.notifications_sent;
create policy "coach reads" on public.notifications_sent for select using (public.is_coach());

grant select on public.notifications_sent to authenticated;
grant all on public.notifications_sent to service_role;
grant usage, select on sequence public.notifications_sent_id_seq to service_role;
