-- 2026-12-09: Chirag can sign in as coach with a second email (admin@strongm8.com)
-- as well as the one on his coach record.
--  * coach_logins: extra emails that sign in as an existing coach. The first
--    sign-in with one links it (link_account), same as the main email.
--  * is_coach() and link_account() count these logins as the coach.
--  * Notifications still go to the main coach login only (no doubles).
-- Safe to re-run.

create table if not exists public.coach_logins (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches (id) on delete cascade,
  email text not null unique,
  auth_user_id uuid unique references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.coach_logins enable row level security;
drop policy if exists "login reads self" on public.coach_logins;
create policy "login reads self" on public.coach_logins for select using (auth_user_id = (select auth.uid()));

-- The coach record itself is readable from any of the coach's logins
drop policy if exists "coach reads self" on public.coaches;
create policy "coach reads self" on public.coaches for select using (
  auth_user_id = (select auth.uid())
  or id in (select coach_id from public.coach_logins where auth_user_id = (select auth.uid()))
);

create or replace function public.is_coach()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coaches where auth_user_id = auth.uid())
      or exists (select 1 from public.coach_logins where auth_user_id = auth.uid())
$$;

-- Same as 0042, plus linking a coach's extra login
create or replace function public.link_account()
returns text language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(auth.email());
begin
  if auth.uid() is null or v_email is null then
    return 'none';
  end if;

  update public.coaches set auth_user_id = auth.uid()
  where lower(email) = v_email and auth_user_id is null;

  update public.coach_logins set auth_user_id = auth.uid()
  where lower(email) = v_email and auth_user_id is null;

  update public.clients c set auth_user_id = auth.uid()
  where lower(c.email) = v_email and c.auth_user_id is null and c.app_access
    and not exists (
      select 1 from public.waitlist_leads l
       where l.client_id = c.id and l.status in ('approved', 'expired')
         and l.signed_up_at is null and l.invite_expires_at is not null and l.invite_expires_at < now()
    );

  update public.waitlist_leads l set signed_up_at = now()
   where l.status = 'approved' and l.signed_up_at is null
     and l.client_id in (select id from public.clients where auth_user_id = auth.uid());

  if public.is_coach() then
    return 'coach';
  elsif exists (select 1 from public.clients where auth_user_id = auth.uid() and app_access) then
    return 'client';
  end if;
  return 'none';
end $$;

-- admin@strongm8.com signs in as Chirag (the only coach)
insert into public.coach_logins (coach_id, email)
select id, 'admin@strongm8.com' from public.coaches order by created_at limit 1
on conflict (email) do nothing;
