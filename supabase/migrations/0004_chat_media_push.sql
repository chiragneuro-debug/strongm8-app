-- StrongM8 app — Phase 4: chat, form videos, physique photos, notifications
-- Run after 0003. Safe to re-run.
--
-- The messages and media_uploads tables, their RLS and the private
-- client-media bucket already exist (0002). This adds:
--   * a video/photo link on messages, so the coach's reply about a form video
--     shows in chat under that video
--   * set number, pose and date on media uploads
--   * push subscriptions (one per phone/browser) and notification settings
--   * a log so each reminder is sent once
--   * a coach inbox view: one row per client with the last message and unread count

-- ---------------------------------------------------------------------------
-- Messages and media
-- ---------------------------------------------------------------------------
alter table public.media_uploads
  add column if not exists set_number int,
  add column if not exists pose text check (pose in ('front', 'side', 'back', 'other')),
  add column if not exists taken_on date;

create index if not exists media_uploads_client_idx on public.media_uploads (client_id, created_at desc);
create index if not exists media_uploads_to_review_idx on public.media_uploads (created_at)
  where kind = 'form_video' and reviewed_at is null;

alter table public.messages
  add column if not exists reply_to_media_id uuid references public.media_uploads (id) on delete set null,
  add column if not exists emailed_at timestamptz;

create index if not exists messages_unread_idx on public.messages (client_id, sender) where read_at is null;

-- A client may mark their own uploads, but only the coach marks a video reviewed.
create or replace function public.media_review_guard() returns trigger
language plpgsql as $$
begin
  if not public.is_coach() then
    new.reviewed_at := old.reviewed_at;
  end if;
  return new;
end $$;
drop trigger if exists media_review_guard on public.media_uploads;
create trigger media_review_guard before update on public.media_uploads
  for each row execute function public.media_review_guard();

-- Clients can only send messages about their own videos.
drop policy if exists "client sends in own thread" on public.messages;
create policy "client sends in own thread" on public.messages
  for insert with check (
    client_id = public.current_client_id() and sender = 'client' and sender_user_id = auth.uid()
    and (media_upload_id is null or media_upload_id in (select id from public.media_uploads where client_id = public.current_client_id()))
    and reply_to_media_id is null
  );

-- ---------------------------------------------------------------------------
-- Push notifications
-- ---------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_success_at timestamptz
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists "own push subscriptions" on public.push_subscriptions;
create policy "own push subscriptions" on public.push_subscriptions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Saving a subscription: a shared phone may already have one for another
-- login, so the old row is replaced (security definer to get past RLS).
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> auth.uid();
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
end $$;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

create table if not exists public.notification_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  messages boolean not null default true,   -- new chat messages and video replies
  new_week boolean not null default true,   -- a new week is live
  reminders boolean not null default true,  -- log weight/calories, weekly feedback due
  email boolean not null default true,      -- email when push isn't set up
  reminder_hour int not null default 19 check (reminder_hour between 0 and 23),  -- client's local time
  updated_at timestamptz not null default now()
);
alter table public.notification_settings enable row level security;
drop policy if exists "own notification settings" on public.notification_settings;
create policy "own notification settings" on public.notification_settings
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Written by the server only (no policies: signed-in users can't read or write it).
create table if not exists public.notification_log (
  id bigserial primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,      -- reminder / new_week / message
  ref text not null,       -- e.g. the local date or week id
  channel text not null check (channel in ('push', 'email')),
  sent_at timestamptz not null default now(),
  unique (user_id, kind, ref, channel)
);
alter table public.notification_log enable row level security;

-- ---------------------------------------------------------------------------
-- Coach inbox: one row per client thread. Runs with the caller's rights, so
-- only the coach sees every row.
-- ---------------------------------------------------------------------------
create or replace view public.coach_threads with (security_invoker = true) as
select
  c.id as client_id,
  c.name,
  c.status,
  last.body as last_body,
  last.sender as last_sender,
  last.media_upload_id is not null as last_has_media,
  last.created_at as last_at,
  (select count(*) from public.messages m where m.client_id = c.id and m.sender = 'client' and m.read_at is null) as unread,
  (select count(*) from public.media_uploads u where u.client_id = c.id and u.kind = 'form_video' and u.reviewed_at is null) as videos_to_review
from public.clients c
join lateral (
  select m.body, m.sender, m.media_upload_id, m.created_at
  from public.messages m where m.client_id = c.id
  order by m.created_at desc limit 1
) last on true;

grant select on public.coach_threads to authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.notification_settings to authenticated;
