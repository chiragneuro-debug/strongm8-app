-- 2026-12-09: only known emails can create an account (stops bot sign-ups).
-- Used as Supabase's "Before User Created" auth hook. After running this, switch
-- it on: Dashboard > Authentication > Hooks > Before User Created > Postgres
-- function > public.hook_before_user_created.
-- Allowed: a coach, a coach's extra login, a client on the app, or a lead who has
-- been approved / has had an invite (so the "window closed" page still works).
-- Existing users are unaffected. Safe to re-run.

create or replace function public.hook_before_user_created(event jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(coalesce(event -> 'user' ->> 'email', '')));
begin
  if v_email <> '' and (
    exists (select 1 from public.coaches where lower(email) = v_email)
    or exists (select 1 from public.coach_logins where lower(email) = v_email)
    or exists (select 1 from public.clients where lower(email) = v_email and app_access)
    or exists (select 1 from public.waitlist_leads where lower(email) = v_email and status in ('approved', 'expired', 'accepted'))
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'This email isn''t set up for StrongM8 yet. Join the waitlist at app.strongm8.com/join.'
  ));
end $$;

grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_before_user_created(jsonb) from authenticated, anon, public;
