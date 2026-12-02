-- Phase 10f (2026-12-02): clients agree to the Terms of Use, Privacy Policy and
-- Refund Policy (strongm8.com) before using the app: on first sign-in, and
-- existing clients the next time they open it. A new terms version asks again.
-- The latest acceptance sits on the client; every acceptance is kept.

alter table public.clients
  add column if not exists terms_version text,
  add column if not exists terms_accepted_at timestamptz;

create table if not exists public.terms_acceptances (
  id bigserial primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  version text not null,
  accepted_at timestamptz not null default now(),
  user_agent text
);
create index if not exists terms_acceptances_client on public.terms_acceptances (client_id, accepted_at desc);

alter table public.terms_acceptances enable row level security;
drop policy if exists "coach reads" on public.terms_acceptances;
create policy "coach reads" on public.terms_acceptances for select using (public.is_coach());
drop policy if exists "client reads own" on public.terms_acceptances;
create policy "client reads own" on public.terms_acceptances for select using (client_id = public.current_client_id());

grant select on public.terms_acceptances to authenticated;
grant all on public.terms_acceptances to service_role;
grant usage, select on sequence public.terms_acceptances_id_seq to service_role;
