-- 2026-12-09: a waitlist invite counts as taken up only when the person pays
-- the onboarding fee, not when they first sign in. waitlist_leads.signed_up_at
-- therefore now means "paid the onboarding fee" (the app sets it in
-- recordOnboardingFee). Signing in is still allowed inside the 48 hours, so they
-- can reach the payment screen. Safe to re-run.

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

  if exists (select 1 from public.coaches where auth_user_id = auth.uid()) then
    return 'coach';
  elsif exists (select 1 from public.clients where auth_user_id = auth.uid() and app_access) then
    return 'client';
  end if;
  return 'none';
end $$;

-- Invites marked "signed up" by the old rule (a sign-in): reset them to the
-- fee, so they're open again until paid
update public.waitlist_leads l
   set signed_up_at = (select o.fee_paid_at from public.onboarding o where o.client_id = l.client_id),
       outcome_notified_at = case when exists (select 1 from public.onboarding o where o.client_id = l.client_id and o.fee_paid_at is not null) then l.outcome_notified_at else null end
 where l.status = 'approved' and l.invited_at is not null and l.signed_up_at is not null;
