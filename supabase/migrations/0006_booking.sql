-- StrongM8 app — Phase 5: booking calls from the coach's Google Calendar
-- Run after 0005. Safe to re-run.
--
-- Clients book inside the coach's "Available" events on chirag@strongm8.com.
-- The app keeps its own bookings table, and two bookings can never overlap
-- (enforced by the database, so two clients can't grab the same slot).

-- ---------------------------------------------------------------------------
-- Call types: match the titles already used on the calendar, and say who may book
-- ---------------------------------------------------------------------------
alter table public.call_types
  add column if not exists client_statuses text[] not null default '{in_progress,at_risk}',
  add column if not exists cancel_notice_hours int not null default 12,
  add column if not exists sort_order int not null default 0;

update public.call_types set calendar_title = 'Onboarding Call ({name})' where code = 'onboarding' and calendar_title = 'Onboarding ({name})';
update public.call_types set calendar_title = 'Assessment Call ({name})' where code = 'assessment' and calendar_title = 'Assessment ({name})';
update public.call_types set client_statuses = '{in_progress,at_risk}', sort_order = 1 where code = 'weekly_follow_up' and sort_order = 0;
update public.call_types set client_statuses = '{to_do}', sort_order = 2 where code = 'onboarding' and sort_order = 0;
update public.call_types set client_statuses = '{to_do,in_progress,at_risk}', sort_order = 3 where code = 'assessment' and sort_order = 0;

-- ---------------------------------------------------------------------------
-- Booking settings (one row)
-- ---------------------------------------------------------------------------
create table if not exists public.booking_settings (
  id boolean primary key default true check (id),
  available_title text not null default 'Available',  -- events with this title are bookable time
  slot_step_minutes int not null default 10 check (slot_step_minutes between 5 and 60),
  max_days_ahead int not null default 14 check (max_days_ahead between 1 and 60),
  updated_at timestamptz not null default now()
);
insert into public.booking_settings (id) values (true) on conflict (id) do nothing;

alter table public.booking_settings enable row level security;
drop policy if exists "signed-in reads booking settings" on public.booking_settings;
drop policy if exists "coach full access" on public.booking_settings;
create policy "signed-in reads booking settings" on public.booking_settings for select using (auth.uid() is not null);
create policy "coach full access" on public.booking_settings for all using (public.is_coach()) with check (public.is_coach());

-- ---------------------------------------------------------------------------
-- The coach's Google connection. Server only: no policies, so signed-in users
-- can't read the token; the server reads it with the secret key.
-- ---------------------------------------------------------------------------
create table if not exists public.google_connections (
  id boolean primary key default true check (id),
  email text not null,
  refresh_token text not null,
  scope text,
  calendar_timezone text,
  connected_at timestamptz not null default now()
);
alter table public.google_connections enable row level security;
revoke all on public.google_connections from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------
alter table public.bookings
  add column if not exists title text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by text check (cancelled_by in ('client', 'coach', 'calendar')),
  add column if not exists updated_at timestamptz not null default now();

create index if not exists bookings_upcoming_idx on public.bookings (starts_at) where status = 'booked';
create index if not exists bookings_client_idx on public.bookings (client_id, starts_at desc);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bookings_no_overlap') then
    alter table public.bookings add constraint bookings_no_overlap
      exclude using gist (tstzrange(starts_at, ends_at, '[)') with &&) where (status = 'booked');
  end if;
end $$;

grant select on public.booking_settings to authenticated;
