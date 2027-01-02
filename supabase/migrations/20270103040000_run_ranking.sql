-- PREPARED – NOT APPLIED TO PRODUCTION. The version in the file name is provisional (supabase/production-migrations.json, "pending").
-- Apply only after explicit approval with the Supabase MCP tool `apply_migration` (name run_ranking, this unchanged file).
-- Run ranking (order 83625, docs/RUN_RANKING.md). Reads only: no activity, EXP, level, policy or award function changes.
--
-- Visibility is opt-in: nobody is listed until they switch it on themselves. The column is protected by the existing
-- owner-only policy of public.profiles; the only new table right is to update exactly this column of the own row.
alter table public.profiles add column ranking_visible boolean not null default false;
comment on column public.profiles.ranking_visible is
  'Own consent: display name, level, EXP and run distance are shown to signed-in users in the run ranking.';
grant update (ranking_visible) on public.profiles to authenticated;

-- The calculation, for one caller and one moment. Internal: no API role may call it (the caller could choose both).
-- Calendar: Europe/Zurich, weeks Monday to Sunday.
create function public.run_ranking_at(p_caller uuid, p_period text, p_now timestamptz)
returns jsonb language sql stable security definer set search_path = '' set enable_nestloop = off set jit = off as $$
with today as (
  select (p_now at time zone 'Europe/Zurich')::date as day
), bounds as (
  select day as today,
    case p_period when 'week' then date_trunc('week', day::timestamp)::date
      when 'month' then date_trunc('month', day::timestamp)::date end as first_day,
    case p_period when 'week' then (date_trunc('week', day::timestamp) + interval '6 days')::date
      when 'month' then (date_trunc('month', day::timestamp) + interval '1 month - 1 day')::date end as last_day
  from today
), people as materialized (
  -- A sign-up name may be an e-mail address: only the part before the @ is ever shown.
  select p.id, coalesce(nullif(btrim(split_part(p.username, '@', 1)), ''), 'Adventurer') as name,
    coalesce(u.current_level, 1) as level, coalesce(u.total_exp, 0) as total_exp
  from public.profiles p left join public.user_progress u on u.user_id = p.id
  where p.ranking_visible
), stored as (
  -- Booked activities. kind: 0 = from the watch, 1 = confirmed screenshot, 2 = own entry.
  select a.id::text as id, a.user_id, case a.source when 'manual' then 2 when 'screenshot' then 1 else 0 end as kind,
    a.activity_date as started, a.duration_minutes as minutes, coalesce(a.distance_km, a.distance) as km,
    exists (select 1 from public.garmin_activity_imports g where g.user_id = a.user_id and g.linked_activity_id = a.id) as linked,
    '{}'::uuid[] as similar_to
  from public.activities a join people on people.id = a.user_id
  where public.canonical_activity_type(a.activity_type) = 'running'
    and a.validation_status not in ('rejected', 'demo', 'pending_review') and a.metadata->>'demo' is distinct from 'true'
), imported as (
  -- Garmin runs that never became an activity (no EXP booked). A linked or suppressed one is already counted above.
  select 'garmin:' || g.provider_activity_id, g.user_id, 0, g.started_at, g.duration_seconds::numeric / 60, g.distance_meters / 1000, false,
    g.possible_duplicate_activity_ids
  from public.garmin_activity_imports g join people on people.id = g.user_id
  where g.activity_type = 'running' and g.data_quality = 'complete' and g.linked_activity_id is null
    and g.exp_award_status not in ('duplicate_suppressed', 'duplicate_review', 'requires_review')
    and not exists (select 1 from public.activities a where a.user_id = g.user_id and a.source = 'garmin'
      and a.source_key = 'garmin:' || g.provider_activity_id)
), runs as materialized (
  -- The existing plausibility limits for running (shared/domain/exp/activityPlausibility.ts); nothing in the future.
  select r.*, (r.started at time zone 'Europe/Zurich')::date as day
  from (select * from stored union all select * from imported) r cross join today
  where r.km > 0 and r.km <= 250 and r.minutes > 0 and r.minutes <= 2880 and r.minutes * 60 >= 90 * r.km
    and (r.started at time zone 'Europe/Zurich')::date <= today.day
), near_days as (
  select distinct r.id, r.user_id, r.kind, r.started, r.day, r.minutes, r.km, r.linked, ((r.started + shift) at time zone 'Europe/Zurich')::date as near_day
  from runs r cross join unnest(array[interval '-15 minutes', interval '0', interval '15 minutes']) shift
), copies as materialized (
  -- copy = probably the same run as original. Rule of the plan runs (shared/domain/peki/pekiRunEligibility.ts): same day,
  -- distance within 3 % (min. 0.15 km), duration within 5 % (min. 2 min); also within 15 minutes across midnight.
  -- A screenshot is compared with the watch, an own entry with everything. A link confirmed by the user settles the question.
  select c.user_id, c.id as copy, c.kind, o.id as original
  from runs c join near_days o on o.user_id = c.user_id and o.near_day = c.day and o.id <> c.id
  where not c.linked and (o.kind < c.kind or (c.kind = 2 and o.kind = 2 and (o.linked or o.id < c.id)))
    and (o.day = c.day or abs(extract(epoch from o.started - c.started)) <= 900)
    and abs(o.km - c.km) <= greatest(0.15, 0.03 * greatest(o.km, c.km))
    and abs(o.minutes - c.minutes) <= greatest(2, 0.05 * greatest(o.minutes, c.minutes))
  union
  -- Possible duplicates the Garmin import itself has noted.
  select c.user_id, c.id, c.kind, o.id
  from runs o cross join unnest(o.similar_to) hint join runs c on c.user_id = o.user_id and c.id = hint::text
  where not c.linked and c.kind > o.kind
), dropped as (
  select distinct user_id, copy from copies where kind = 2
  union all
  -- One watch run replaces one screenshot: of two screenshots and one watch run, one screenshot still counts.
  select mine.user_id, mine.copy
  from copies mine join copies other on other.user_id = mine.user_id and other.original = mine.original and other.kind = 1
  where mine.kind = 1 group by mine.user_id, mine.copy
  having count(distinct mine.original) >= count(distinct other.copy) filter (where other.copy <= mine.copy)
), totals as (
  select r.user_id, round(sum(r.km), 2) as km
  from runs r cross join bounds b
  where (b.first_day is null or r.day between b.first_day and b.last_day)
    and not exists (select 1 from dropped d where d.user_id = r.user_id and d.copy = r.id)
  group by r.user_id having round(sum(r.km), 2) > 0
), ranked as (
  -- Equal distance, equal rank (1, 1, 3); among them the order is always the same: by name, then by account.
  select rank() over (order by t.km desc) as rank,
    row_number() over (order by t.km desc, lower(p.name), p.id) as place,
    p.name, p.level, p.total_exp, t.km, p.id = p_caller as me
  from totals t join people p on p.id = t.user_id
)
select jsonb_build_object('period', p_period, 'from', b.first_day, 'to', b.last_day,
  'participating', exists (select 1 from people where id = p_caller),
  'entries', coalesce((select jsonb_agg(
      jsonb_build_object('rank', r.rank, 'name', r.name, 'level', r.level, 'distanceKm', r.km, 'me', r.me)
        || case when p_period = 'global' then jsonb_build_object('totalExp', r.total_exp) else '{}'::jsonb end order by r.place)
    from ranked r where r.place <= 100 or r.me), '[]'::jsonb))
from bounds b;
$$;
revoke all on function public.run_ranking_at(uuid, text, timestamptz) from public, anon, authenticated, service_role;

-- The only entrance: signed-in users, their own view, now. Returns no account id, e-mail address or single activity.
create function public.run_ranking(p_period text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign-in required' using errcode = '42501'; end if;
  if p_period is null or p_period not in ('global', 'week', 'month') then raise exception 'unknown period' using errcode = '22023'; end if;
  return public.run_ranking_at(auth.uid(), p_period, now());
end;
$$;
revoke all on function public.run_ranking(text) from public, anon, authenticated, service_role;
grant execute on function public.run_ranking(text) to authenticated;
notify pgrst, 'reload schema';
