-- Phase 10d (2026-12-01): who is on the app (the beta) and who isn't.
-- A client with app_access = false stays a coaching client (counts toward
-- capacity, keeps their history) but can't sign in, and the app stops
-- expecting app activity from them: no Plans/Today rows, no "needs a push"
-- for not logging, no reminders. Chirag switches it on the client's Details.

alter table public.clients
  add column if not exists app_access boolean not null default true;

-- Sign-in links a login to a client only when they're on the app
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

  update public.clients set auth_user_id = auth.uid()
  where lower(email) = v_email and auth_user_id is null and app_access;

  if exists (select 1 from public.coaches where auth_user_id = auth.uid()) then
    return 'coach';
  elsif exists (select 1 from public.clients where auth_user_id = auth.uid() and app_access) then
    return 'client';
  end if;
  return 'none';
end $$;
