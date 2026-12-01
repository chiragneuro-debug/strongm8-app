-- 1. What the AI drafted in the last 3 days (read-only)
select d.created_at at time zone 'Asia/Kolkata' as made_ist, c.name, d.kind, w.week_number, d.status,
       (select count(*) from public.weekly_notes n where n.client_id = d.client_id and n.week_id = d.week_id) as note_published
from public.ai_drafts d
join public.clients c on c.id = d.client_id
left join public.weeks w on w.id = d.week_id
where d.kind in ('weekly_summary', 'profile') and d.created_at > now() - interval '3 days'
order by d.created_at desc;

-- 2. Clean-up: duplicate unreviewed drafts. Keeps the newest per client + week + kind,
--    and closes drafts for weeks whose note is already published.
update public.ai_drafts d set status = 'rejected', decided_at = now()
where d.status = 'proposed' and d.kind in ('weekly_summary', 'profile')
  and (
    exists (select 1 from public.ai_drafts n
            where n.client_id = d.client_id and n.kind = d.kind and n.week_id is not distinct from d.week_id
              and n.status in ('proposed', 'approved') and n.created_at > d.created_at)
    or (d.kind = 'weekly_summary' and exists (select 1 from public.weekly_notes n where n.client_id = d.client_id and n.week_id = d.week_id))
  );
