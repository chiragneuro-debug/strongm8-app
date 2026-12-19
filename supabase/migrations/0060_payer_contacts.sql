-- Someone else pays for a client who pays by hand (19 December 2026: a friend
-- pays a client's weekly fee through a Razorpay payment link).
-- payer_contacts holds those people's phone numbers or emails. A payment
-- that isn't a subscription charge or an onboarding fee and comes from one of
-- these, or from the client's own phone or email, is recorded for that client
-- and moves their Paid Till on (app/api/razorpay/webhook, lib/manual-pay.ts).
alter table public.clients
  add column if not exists payer_contacts text[] not null default '{}';
