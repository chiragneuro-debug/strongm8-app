-- One-off (not a migration). Sign-in accounts that match no coach, client or lead.
-- STEP 1: look at the list.
select u.id, u.email, u.created_at, u.last_sign_in_at
from auth.users u
where not exists (select 1 from public.coaches c where c.auth_user_id = u.id or lower(c.email) = lower(u.email))
  and not exists (select 1 from public.coach_logins l where l.auth_user_id = u.id or lower(l.email) = lower(u.email))
  and not exists (select 1 from public.clients c where c.auth_user_id = u.id or lower(c.email) = lower(u.email))
  and not exists (select 1 from public.waitlist_leads w where lower(w.email) = lower(u.email))
order by u.created_at desc;

-- STEP 2: once the list is right, delete them (same conditions).
-- delete from auth.users u
-- where not exists (select 1 from public.coaches c where c.auth_user_id = u.id or lower(c.email) = lower(u.email))
--   and not exists (select 1 from public.coach_logins l where l.auth_user_id = u.id or lower(l.email) = lower(u.email))
--   and not exists (select 1 from public.clients c where c.auth_user_id = u.id or lower(c.email) = lower(u.email))
--   and not exists (select 1 from public.waitlist_leads w where lower(w.email) = lower(u.email));
