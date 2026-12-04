-- Delete my account (required by the App Store and Google Play).
--
-- What the Privacy Policy (2 Dec 2026) promises: on request, a client's data is
-- erased, except payment and invoice records, which are kept for 8 years
-- (tax and company law).
--
-- So the client row stays as the payments' owner, with only what an invoice
-- needs (name, email, country, currency) and everything else blanked. Every
-- other row that points at the client is deleted: programs and weeks, logs,
-- check-ins, chat, form videos, notes, assessments, bookings, AI drafts and so
-- on. Kept: payments and subscriptions.
--
-- The tables are found from the foreign keys, so a table added later is
-- erased too unless it's added to the keep list below.
-- Photos and videos in Storage and the sign-in itself are removed by the app
-- (app/actions/account.ts), which calls this function.

alter table public.clients add column if not exists deleted_at timestamptz;

create or replace function public.erase_client(p_client uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
  keep regclass[] := array['public.payments'::regclass, 'public.subscriptions'::regclass];
begin
  if not exists (select 1 from public.clients where id = p_client) then
    raise exception 'No such client';
  end if;

  for r in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f'
      and c.confrelid = 'public.clients'::regclass
      and array_length(c.conkey, 1) = 1
      and not (c.conrelid = any (keep))
  loop
    execute format('delete from %s where %I = $1', r.tbl, r.col) using p_client;
  end loop;

  update public.clients set
    auth_user_id = null,
    phone = null,
    date_of_birth = null,
    sex = null,
    location = null,
    profession = null,
    restrictions = null,
    main_goal = null,
    target_weight = null,
    nutrition_phase = null,
    phase = null,
    training_status = null,
    clickup_task_id = null,
    start_date = null,
    current_week = null,
    app_access = false,
    status = 'cancelled',
    subscription_status = 'Cancelled',
    deleted_at = now(),
    updated_at = now()
  where id = p_client;
end $$;

-- Only the server (service role) may run it
revoke all on function public.erase_client(uuid) from public, anon, authenticated;
grant execute on function public.erase_client(uuid) to service_role;
