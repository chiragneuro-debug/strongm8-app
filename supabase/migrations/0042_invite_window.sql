-- 2026-12-09: a 48-hour sign-up window for approved waitlist leads.
--  * invited_at: when Chirag marked the WhatsApp invite as sent (the clock starts here)
--  * invite_expires_at: invited_at + 48 hours (+24 hours per extension)
--  * signed_up_at: their first sign-in (set by link_account)
--  * status 'expired': the window ended without a sign-in; the client record is switched off
--  * outcome_notified_at: Chirag was told they signed up / the window closed
--  * invite_reminded_at: the "24 hours left" email went out
--  * waitlist_settings: how many invites can be open at once, and an optional
--    "days per spot" used for the wait estimate until there's enough history
-- Safe to re-run.

alter table public.waitlist_leads
  add column if not exists invited_at timestamptz,
  add column if not exists invite_expires_at timestamptz,
  add column if not exists signed_up_at timestamptz,
  add column if not exists invite_reminded_at timestamptz,
  add column if not exists outcome_notified_at timestamptz,
  add column if not exists expired_at timestamptz;

alter table public.waitlist_leads drop constraint if exists waitlist_leads_status_check;
alter table public.waitlist_leads add constraint waitlist_leads_status_check check (status in ('new', 'approved', 'declined', 'expired'));

-- Everyone approved before this existed is grandfathered: no window, not "open"
update public.waitlist_leads set signed_up_at = coalesce(decided_at, created_at), outcome_notified_at = now()
 where status = 'approved' and signed_up_at is null and invite_expires_at is null;

create table if not exists public.waitlist_settings (
  id boolean primary key default true check (id),
  max_open_invites smallint not null default 1 check (max_open_invites between 1 and 10),
  days_per_spot numeric check (days_per_spot is null or days_per_spot > 0)
);
insert into public.waitlist_settings (id) values (true) on conflict do nothing;
alter table public.waitlist_settings enable row level security;
drop policy if exists "coach full access" on public.waitlist_settings;
create policy "coach full access" on public.waitlist_settings for all using ((select public.is_coach())) with check ((select public.is_coach()));

-- Sign-in links a login to a client only when they're on the app, and, for an
-- approved lead, only inside their sign-up window. A first sign-in marks the lead as signed up.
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

  if exists (select 1 from public.coaches where auth_user_id = auth.uid()) then
    return 'coach';
  elsif exists (select 1 from public.clients where auth_user_id = auth.uid() and app_access) then
    return 'client';
  end if;
  return 'none';
end $$;
