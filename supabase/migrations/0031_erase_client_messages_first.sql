-- Fix for 0030: erase_client deleted media_uploads before messages, so a photo
-- or video message with no text was left with neither and broke the
-- messages_check constraint ("body or media"). Messages now go first.
-- Safe to re-run.

create or replace function public.erase_client(p_client uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
  keep regclass[] := array['public.payments'::regclass, 'public.subscriptions'::regclass];
begin
  if not exists (select 1 from public.clients where id = p_client) then
    raise exception 'No such client';
  end if;

  -- Messages first: deleting media_uploads sets messages.media_upload_id to
  -- null, and a photo message with no text then breaks the messages check
  -- (body or media required).
  delete from public.messages where client_id = p_client;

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
