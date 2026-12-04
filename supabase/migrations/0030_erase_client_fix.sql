-- Fix for 0029: erase_client set clients.restrictions, a column dropped back in
-- 0002 (restrictions moved to health_restrictions). Postgres only checks that
-- when the function runs, so every "Delete my account" failed. Same function
-- otherwise. Safe to re-run.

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

revoke all on function public.erase_client(uuid) from public, anon, authenticated;
grant execute on function public.erase_client(uuid) to service_role;
