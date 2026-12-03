-- Phase 10j (2026-12-03): every planned exercise comes from the exercise library.
-- Safe to re-run.
--
-- 1. exercise_key(): names compared loosely, the same as lib/video.ts videoKey
--    ("Romanian Deadlifts" = "romanian deadlift", "Pull-Ups" = "pull up").
create or replace function public.exercise_key(name text)
returns text language sql immutable as $$
  select regexp_replace(trim(regexp_replace(lower(coalesce(name, '')), '[^a-z0-9]+', ' ', 'g')), 's\y', '', 'g')
$$;

-- 2. Names Chirag chose to leave out of the library ("Ignore" on the Library
--    page), so they stop showing under "Needs a decision".
create table if not exists public.exercise_name_reviews (
  key text primary key,
  name text not null,
  decision text not null default 'ignored' check (decision in ('ignored')),
  decided_at timestamptz not null default now()
);
alter table public.exercise_name_reviews enable row level security;
drop policy if exists "coach full access" on public.exercise_name_reviews;
create policy "coach full access" on public.exercise_name_reviews
  for all using ((select public.is_coach())) with check ((select public.is_coach()));

-- 3. link_to_library(): every planned exercise whose name matches a library
--    exercise (loosely) takes the library's name, link and video. Mobility
--    drills keep their own wording (it often holds a cue) but get the link and
--    a missing video. Runs as the coach from the app, or from the SQL editor.
create or replace function public.link_to_library()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is not null and not public.is_coach() then raise exception 'coach only'; end if;
  with lib as (
    select distinct on (public.exercise_key(name)) public.exercise_key(name) as k, id, name, video_url, pattern
    from public.exercise_library
    order by public.exercise_key(name), (video_url is null), name
  )
  update public.exercise_prescriptions ep
  set exercise_library_id = lib.id, exercise_name = lib.name,
      video_link = coalesce(lib.video_url, ep.video_link), pattern = coalesce(ep.pattern, lib.pattern)
  from lib
  where public.exercise_key(ep.exercise_name) = lib.k and ep.exercise_name <> ''
    and (ep.exercise_library_id is null or ep.exercise_library_id <> lib.id or ep.exercise_name <> lib.name
         or (lib.video_url is not null and ep.video_link is distinct from lib.video_url));
  get diagnostics n = row_count;
  with lib as (
    select distinct on (public.exercise_key(name)) public.exercise_key(name) as k, id, video_url
    from public.exercise_library
    order by public.exercise_key(name), (video_url is null), name
  )
  update public.mobility_prescriptions mp
  set exercise_library_id = lib.id, video_link = coalesce(mp.video_link, lib.video_url)
  from lib
  where public.exercise_key(mp.exercise_name) = lib.k and mp.exercise_library_id is null;
  return n;
end $$;

-- 4. map_exercise_name(): Chirag decided an unlisted name is a library
--    exercise ("Same as ..." or "Add to library"). Every planned exercise with
--    that name takes the library exercise's name, link and video.
create or replace function public.map_exercise_name(p_key text, p_library_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare n int; l record;
begin
  if auth.uid() is not null and not public.is_coach() then raise exception 'coach only'; end if;
  select id, name, video_url, pattern into l from public.exercise_library where id = p_library_id;
  if l.id is null then raise exception 'No such library exercise'; end if;
  update public.exercise_prescriptions ep
  set exercise_library_id = l.id, exercise_name = l.name,
      video_link = coalesce(l.video_url, ep.video_link), pattern = coalesce(ep.pattern, l.pattern)
  where public.exercise_key(ep.exercise_name) = p_key and ep.exercise_library_id is null;
  get diagnostics n = row_count;
  update public.mobility_prescriptions
  set exercise_library_id = l.id, video_link = coalesce(video_link, l.video_url)
  where public.exercise_key(exercise_name) = p_key and exercise_library_id is null;
  delete from public.exercise_name_reviews where key = p_key;
  return n;
end $$;

revoke all on function public.link_to_library() from public, anon;
revoke all on function public.map_exercise_name(text, uuid) from public, anon;
grant execute on function public.link_to_library() to authenticated;
grant execute on function public.map_exercise_name(text, uuid) to authenticated;

-- 5. Apply it now to every client's weeks
select public.link_to_library() as exercises_linked;
