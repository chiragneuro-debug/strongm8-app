-- Finances (2026-12-08): replaces the "2026 Neuroxis Invoices" Google Sheet.
--
-- * invoices: one per captured payment, made automatically by a trigger on
--   payments (Razorpay webhook, manual UPI, onboarding fee). Numbered from 1
--   each month, like the sheet. GST is 18% included in the price for INR:
--   CGST 9% + SGST 9% for Karnataka, IGST 18% for other states; other
--   currencies are exports with no GST. "Week" numbers count the client's paid
--   weeks (1, 2, 3 ...), carrying on from the sheet's numbers.
-- * expenses: typed in on the Finances page (all in rupees).
-- * clients.billing_state: the state (or country) printed on invoices.
-- Coach only. The sheet's history is loaded by a one-off SQL file.

alter table public.clients add column if not exists billing_state text;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_month date not null,                 -- first day of the month
  invoice_no int not null,
  issued_on date not null,
  client_id uuid references public.clients (id) on delete set null,
  client_name text not null,
  service text not null,
  week_from int,
  week_to int,
  client_state text,
  currency text not null,
  taxable numeric(12, 2),
  cgst numeric(12, 2),
  sgst numeric(12, 2),
  igst numeric(12, 2),
  total numeric(12, 2) not null,
  razorpay_payment_id text,
  payment_id uuid unique references public.payments (id) on delete cascade,
  source text not null default 'app' check (source in ('app', 'sheet')),
  created_at timestamptz not null default now()
);
-- The sheet has a few numbers used twice in a month (kept as they were);
-- numbers the app gives are unique.
create unique index if not exists invoices_app_no_idx on public.invoices (invoice_month, invoice_no) where source = 'app';
create index if not exists invoices_month_no_idx on public.invoices (invoice_month, invoice_no);
create index if not exists invoices_issued_idx on public.invoices (issued_on);
create index if not exists invoices_client_idx on public.invoices (client_id);
create index if not exists invoices_name_idx on public.invoices (lower(client_name));

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  company text,
  product text not null,
  cost numeric(12, 2) not null check (cost >= 0),
  card_fee numeric(12, 2) not null default 0 check (card_fee >= 0),
  category text not null default 'Uncategorised',
  created_at timestamptz not null default now()
);
create index if not exists expenses_spent_idx on public.expenses (spent_on);

alter table public.invoices enable row level security;
alter table public.expenses enable row level security;
drop policy if exists "coach full access" on public.invoices;
create policy "coach full access" on public.invoices for all using ((select public.is_coach())) with check ((select public.is_coach()));
drop policy if exists "coach full access" on public.expenses;
create policy "coach full access" on public.expenses for all using ((select public.is_coach())) with check ((select public.is_coach()));
grant select, insert, update, delete on public.invoices, public.expenses to authenticated;
grant all on public.invoices, public.expenses to service_role;

-- GST split of a GST-inclusive total. Returns taxable, cgst, sgst, igst.
create or replace function public.gst_split(p_total numeric, p_currency text, p_state text,
  out taxable numeric, out cgst numeric, out sgst numeric, out igst numeric)
language plpgsql immutable as $$
declare tax numeric;
begin
  if p_currency <> 'INR' then
    taxable := p_total; return;
  end if;
  taxable := round(p_total / 1.18, 2);
  tax := p_total - taxable;
  if lower(coalesce(p_state, '')) = 'karnataka' then
    cgst := round(tax / 2, 2);
    sgst := tax - cgst;
  else
    igst := tax;
  end if;
end $$;

-- Makes the invoice for a payment (once). Safe to call again.
create or replace function public.issue_invoice(p_payment_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  p record; c record; inv uuid; mon date; num int; day date; prev int; nweeks int; svc text; wf int; wt int; tot numeric; g record;
begin
  select id into inv from invoices where payment_id = p_payment_id;
  if found then return inv; end if;
  select * into p from payments where id = p_payment_id;
  if not found or p.status <> 'captured' then return null; end if;
  -- Already on an invoice from the sheet (same Razorpay payment)
  if p.razorpay_payment_id is not null then
    update invoices set payment_id = p.id where razorpay_payment_id = p.razorpay_payment_id and payment_id is null returning id into inv;
    if inv is not null then return inv; end if;
  end if;
  select id, name, billing_state into c from clients where id = p.client_id;

  perform pg_advisory_xact_lock(hashtext('strongm8:invoice_no'));
  day := (coalesce(p.paid_at, p.created_at) at time zone 'Asia/Kolkata')::date;
  mon := date_trunc('month', day)::date;
  select coalesce(max(invoice_no), 0) + 1 into num from invoices where invoice_month = mon;
  tot := p.amount_minor / 100.0;

  if coalesce(p.purpose, 'subscription') = 'onboarding' then
    svc := 'Onboarding Fee';
  else
    select max(week_to) into prev from invoices
      where (client_id = c.id or (client_id is null and lower(client_name) = lower(c.name))) and week_to is not null;
    nweeks := greatest(1, coalesce(round(((p.covers_to - p.covers_from) + 1) / 7.0)::int, 1));
    wf := coalesce(prev, 0) + 1;
    wt := wf + nweeks - 1;
    svc := case when wf = wt then format('Training (Week %s)', wf) else format('Training (Weeks %s-%s)', wf, wt) end;
  end if;

  select * into g from gst_split(tot, p.currency, c.billing_state);
  insert into invoices (invoice_month, invoice_no, issued_on, client_id, client_name, service, week_from, week_to, client_state, currency,
                        taxable, cgst, sgst, igst, total, razorpay_payment_id, payment_id, source)
  values (mon, num, day, c.id, c.name, svc, wf, wt, c.billing_state, p.currency,
          g.taxable, g.cgst, g.sgst, g.igst, tot, p.razorpay_payment_id, p.id, 'app')
  returning id into inv;
  return inv;
end $$;
revoke all on function public.issue_invoice(uuid) from public, anon, authenticated;
grant execute on function public.issue_invoice(uuid) to service_role;

create or replace function public.payments_issue_invoice()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'captured' then
    perform issue_invoice(new.id);
  end if;
  return new;
end $$;

drop trigger if exists payments_issue_invoice on public.payments;
create trigger payments_issue_invoice after insert or update of status on public.payments
  for each row execute function public.payments_issue_invoice();
