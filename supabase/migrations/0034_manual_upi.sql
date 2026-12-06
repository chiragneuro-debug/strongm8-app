-- Clients who pay Chirag by UPI themselves each week instead of a Razorpay
-- subscription. Chirag records each payment on the Payments page and it moves
-- their Paid Till on; Razorpay's status for any old subscription of theirs is
-- ignored. Clients are switched on the Payments page ("Pays by UPI by hand").
alter table public.clients
  add column if not exists billing_mode text not null default 'razorpay' check (billing_mode in ('razorpay', 'manual'));
alter table public.payments add column if not exists note text;
