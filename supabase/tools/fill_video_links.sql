-- Exercise video links (2026-12-01). The sheet importer only read links set on
-- a whole cell, not links on the text inside it, so about 3 in 4 imported
-- exercises came in without a video, and drafts copied that forward.
-- This fills the gaps: first from the Exercise Library (same name), then from
-- the same exercise in another week that does have a link. Names are compared
-- loosely ("Romanian Deadlifts" = "romanian deadlift"). Nothing that already
-- has a link is changed.

-- 1. Preview: how many would be filled, and from where
with norm as (
  select ep.id, ep.video_link,
         regexp_replace(trim(regexp_replace(lower(ep.exercise_name), '[^a-z0-9]+', ' ', 'g')), 's\y', '', 'g') as k
  from public.exercise_prescriptions ep
),
lib as (
  select distinct on (k) k, video_url from (
    select regexp_replace(trim(regexp_replace(lower(name), '[^a-z0-9]+', ' ', 'g')), 's\y', '', 'g') as k, video_url
    from public.exercise_library where video_url is not null
  ) x order by k
),
other as (
  select k, mode() within group (order by video_link) as video_url
  from norm where video_link is not null group by k
)
select
  count(*) filter (where n.video_link is null) as missing_now,
  count(*) filter (where n.video_link is null and l.video_url is not null) as from_library,
  count(*) filter (where n.video_link is null and l.video_url is null and o.video_url is not null) as from_other_weeks,
  count(*) filter (where n.video_link is null and l.video_url is null and o.video_url is null) as still_missing
from norm n left join lib l on l.k = n.k left join other o on o.k = n.k;

-- 2. Fill them
with norm as (
  select ep.id, ep.video_link,
         regexp_replace(trim(regexp_replace(lower(ep.exercise_name), '[^a-z0-9]+', ' ', 'g')), 's\y', '', 'g') as k
  from public.exercise_prescriptions ep
),
lib as (
  select distinct on (k) k, video_url from (
    select regexp_replace(trim(regexp_replace(lower(name), '[^a-z0-9]+', ' ', 'g')), 's\y', '', 'g') as k, video_url
    from public.exercise_library where video_url is not null
  ) x order by k
),
other as (
  select k, mode() within group (order by video_link) as video_url
  from norm where video_link is not null group by k
)
update public.exercise_prescriptions ep
set video_link = coalesce(l.video_url, o.video_url)
from norm n left join lib l on l.k = n.k left join other o on o.k = n.k
where ep.id = n.id and ep.video_link is null and coalesce(l.video_url, o.video_url) is not null;

-- 3. The same for mobility drills
with norm as (
  select mp.id, mp.video_link,
         regexp_replace(trim(regexp_replace(lower(mp.exercise_name), '[^a-z0-9]+', ' ', 'g')), 's\y', '', 'g') as k
  from public.mobility_prescriptions mp
),
lib as (
  select distinct on (k) k, video_url from (
    select regexp_replace(trim(regexp_replace(lower(name), '[^a-z0-9]+', ' ', 'g')), 's\y', '', 'g') as k, video_url
    from public.exercise_library where video_url is not null
  ) x order by k
),
other as (
  select k, mode() within group (order by video_link) as video_url
  from norm where video_link is not null group by k
)
update public.mobility_prescriptions mp
set video_link = coalesce(l.video_url, o.video_url)
from norm n left join lib l on l.k = n.k left join other o on o.k = n.k
where mp.id = n.id and mp.video_link is null and coalesce(l.video_url, o.video_url) is not null;

-- 4. What's still without a video (add these to the Exercise Library, or link them in the week editor)
select ep.exercise_name, count(*) as times
from public.exercise_prescriptions ep
join public.sessions s on s.id = ep.session_id
join public.weeks w on w.id = s.week_id
where ep.video_link is null and not ep.added_by_client and (w.status = 'draft' or w.start_date >= current_date - 28)
group by ep.exercise_name order by times desc;
