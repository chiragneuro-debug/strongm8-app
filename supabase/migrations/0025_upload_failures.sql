-- Phase 10k (2026-12-03): form videos that didn't upload, with what went wrong
-- and on which phone, so "it's not uploading sometimes" can be traced.
-- Safe to re-run.
create table if not exists public.upload_failures (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  created_at timestamptz not null default now(),
  stage text not null check (stage in ('mute', 'upload')),
  message text,
  file_type text,
  file_size bigint,
  tries int,
  online boolean,
  user_agent text
);
create index if not exists upload_failures_created_idx on public.upload_failures (created_at desc);

alter table public.upload_failures enable row level security;

drop policy if exists "client logs own upload failures" on public.upload_failures;
create policy "client logs own upload failures" on public.upload_failures
  for insert with check (client_id = (select public.current_client_id()));

drop policy if exists "coach full access" on public.upload_failures;
create policy "coach full access" on public.upload_failures
  for all using ((select public.is_coach())) with check ((select public.is_coach()));

grant insert on public.upload_failures to authenticated;
grant select, delete on public.upload_failures to authenticated;
