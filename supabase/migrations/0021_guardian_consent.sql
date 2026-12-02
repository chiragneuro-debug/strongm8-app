-- Phase 10g (2026-12-02): clients under 18 need a parent or legal guardian to
-- agree to the Terms of Use and Privacy Policy for them and consent to their
-- data being processed (strongm8.com terms B.2, privacy policy "Children").
-- The guardian gets a one-time link; Chirag can also record consent he took
-- himself (e.g. on a video call). A new terms version asks the guardian again.

alter table public.clients
  add column if not exists guardian_consent_version text,
  add column if not exists guardian_consent_at timestamptz;

-- One-time links sent to a guardian. Only a hash of the token is kept.
create table if not exists public.guardian_requests (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  client_id uuid not null references public.clients (id) on delete cascade,
  guardian_name text not null,
  guardian_email text,
  relationship text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index if not exists guardian_requests_client on public.guardian_requests (client_id, created_at desc);
alter table public.guardian_requests enable row level security;  -- server only
grant all on public.guardian_requests to service_role;

-- Every consent given, kept as the record.
create table if not exists public.guardian_consents (
  id bigserial primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  version text not null,
  guardian_name text not null,
  guardian_email text,
  relationship text not null,
  method text not null check (method in ('link', 'coach')),
  note text,               -- how Chirag verified it, when he recorded it himself
  ip text,
  user_agent text,
  recorded_by uuid references auth.users (id) on delete set null,
  consented_at timestamptz not null default now()
);
create index if not exists guardian_consents_client on public.guardian_consents (client_id, consented_at desc);
alter table public.guardian_consents enable row level security;
drop policy if exists "coach reads" on public.guardian_consents;
create policy "coach reads" on public.guardian_consents for select using (public.is_coach());
grant select on public.guardian_consents to authenticated;
grant all on public.guardian_consents to service_role;
grant usage, select on sequence public.guardian_consents_id_seq to service_role;
