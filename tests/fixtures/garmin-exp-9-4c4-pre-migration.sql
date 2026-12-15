-- Phase 9.4c.4 (P1): award attempts written BEFORE supabase/proposals/garmin_exp_awards_9_4c2.sql, while the profile
-- still used UTC. Runs on the full CI chain without the proposal. Synthetic data only.
-- Screenshot, manual and Garmin attempts are created through the real (pre-migration) reservation RPCs. Camera and
-- Nose Counter reservations only accept "now" (±15 min / ±3 h), so their legacy attempts are written in the exact
-- shape those RPCs store, dated just after the current Zurich midnight (the previous day in UTC).
select set_config('request.jwt.claim.role','service_role',false);
alter table public.experience_transactions add column if not exists metadata jsonb not null default '{}'::jsonb;

insert into auth.users(id, created_at) values
  ('c9440000-0000-4000-8000-000000000001', '2024-01-01T00:00:00Z'),
  ('c9440000-0000-4000-8000-000000000002', '2024-01-01T00:00:00Z')
on conflict (id) do nothing;
insert into public.profiles(id, username, timezone) values
  ('c9440000-0000-4000-8000-000000000001', 'ci944 legacy UTC', 'UTC'),
  ('c9440000-0000-4000-8000-000000000002', 'ci944 legacy UTC race', 'UTC')
on conflict (id) do update set timezone = 'UTC';

-- Helpers shared with garmin-exp-9-4c4-assertions.sql (dropped there).
create or replace function public.ci944_sync(p_user uuid, p_rows jsonb) returns void language plpgsql as $$
declare v_token uuid;
begin
  v_token := public.claim_garmin_sync(p_user);
  if v_token is null then raise exception 'ci944: lease unavailable'; end if;
  perform public.upsert_garmin_activity_imports(p_user, v_token, p_rows);
  if public.finish_garmin_sync(p_user, v_token, true, null) is not true then raise exception 'ci944: lease not finished'; end if;
end $$;
create or replace function public.ci944_row(p_id text, p_at timestamptz, p_km numeric) returns jsonb language sql as $$
  select jsonb_build_object('provider_activity_id',p_id,'activity_type','running','started_at',p_at,
    'duration_seconds',round(p_km*330),'elapsed_duration_seconds',round(p_km*330),'moving_duration_seconds',round(p_km*330),
    'distance_meters',p_km*1000,'average_heart_rate_bpm',150,'maximum_heart_rate_bpm',175,'calories_kcal',400,
    'elevation_gain_meters',10,'average_cadence_steps_per_minute',170,'data_quality','complete',
    'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
    'possible_duplicate_count',0,'updated_at',clock_timestamp())
$$;
-- Finalizes a pending running reservation with the engine rule (100 EXP/km up to 30 km per day, then x0.5).
create or replace function public.ci944_finalize(p_user uuid, r jsonb, p_key uuid default null) returns jsonb language plpgsql as $$
declare km numeric; before numeric; full_km numeric; xp integer;
begin
  if r->>'status' <> 'pending' then raise exception 'ci944: reservation is not pending: %', r; end if;
  km := (r->'activity'->>'distance_km')::numeric;
  before := coalesce((r->>'daily_metric_before')::numeric, 0);
  full_km := least(km, greatest(0, 30 - before));
  xp := round(full_km * 100 + (km - full_km) * 50);
  return public.finalize_activity_award(p_user, coalesce(p_key, (r->>'request_key')::uuid), 'eligible', xp, 'user_confirmed', '1.0.0',
    jsonb_build_object('metric','distanceKm','measured_amount',km));
end $$;
create or replace function public.ci944_shot(p_user uuid, p_key uuid, p_at timestamptz, p_km numeric, p_finalize boolean default true)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := public.reserve_screenshot_activity_award(p_user, p_key, jsonb_build_object('activity_type','Running',
    'activity_date',p_at,'duration_minutes',round(p_km*5.5),'distance_km',p_km,'distance_meters',p_km*1000,
    'source','screenshot','source_key','ci944:' || p_key::text,'screenshot_confirmed',true,'validation_status','user_confirmed'));
  if p_finalize then return public.ci944_finalize(p_user, r, p_key); end if;
  return r;
end $$;

-- Legacy attempts (profile UTC). Comments: UTC instant -> Zurich wall clock -> expected Zurich day after migration.
do $$
declare
  u uuid := 'c9440000-0000-4000-8000-000000000001';
  r jsonb;
  v_midnight timestamptz := (date_trunc('day', now() at time zone 'Europe/Zurich')) at time zone 'Europe/Zurich';
  v_activity uuid;
begin
  -- L1 winter, before Zurich midnight: 22:30Z = 23:30 Zurich, 14 Jan -> stays 14 Jan.
  perform public.ci944_shot(u, 'c9440000-0000-4000-8000-0000000000a1', '2025-01-14T22:30:00Z', 5);
  -- L2 winter, after Zurich midnight: 23:30Z = 00:30 Zurich 15 Jan, stored as 14 Jan (UTC) -> 15 Jan.
  perform public.ci944_shot(u, 'c9440000-0000-4000-8000-0000000000a2', '2025-01-14T23:30:00Z', 25);
  -- L3 summer, after Zurich midnight: 22:30Z = 00:30 Zurich 11 Jul -> 11 Jul.
  perform public.ci944_shot(u, 'c9440000-0000-4000-8000-0000000000a3', '2025-07-10T22:30:00Z', 6);
  -- L4 summer, before Zurich midnight: 21:30Z = 23:30 Zurich 10 Jul -> stays 10 Jul.
  perform public.ci944_shot(u, 'c9440000-0000-4000-8000-0000000000a4', '2025-07-10T21:30:00Z', 4);
  -- L8 open reservation (never finalized): 23:30Z 1 Feb = 00:30 Zurich 2 Feb -> 2 Feb, still pending.
  perform public.ci944_shot(u, 'c9440000-0000-4000-8000-0000000000a8', '2025-02-01T23:30:00Z', 12, false);
  -- L9 exhausts the Zurich day: 23:00Z 4 Apr = 01:00 Zurich 5 Apr (CEST), 30 km -> 5 Apr.
  perform public.ci944_shot(u, 'c9440000-0000-4000-8000-0000000000a9', '2025-04-04T23:00:00Z', 30);
  -- L13 manual entry (never counts toward a cap): 23:40Z 14 Jan = 00:40 Zurich 15 Jan -> 15 Jan, still not counted.
  r := public.reserve_activity_award(u, 'c9440000-0000-4000-8000-0000000000ad', jsonb_build_object('activity_type','Running',
    'activity_date','2025-01-14T23:40:00Z','duration_minutes',20,'distance_km',3,'source','manual',
    'source_key','ci944:manual'));

  -- Garmin (old two-argument RPC, as deployed before the proposal).
  perform public.ci944_sync(u, jsonb_build_array(
    -- L5 year change: 23:30Z 31 Dec 2024 = 00:30 Zurich 1 Jan 2025 -> 2025-01-01.
    public.ci944_row('ci944-l5-new-year', '2024-12-31T23:30:00Z', 8),
    -- L6 spring DST day: 23:30Z 29 Mar = 00:30 Zurich 30 Mar (CET, before the switch) -> 30 Mar.
    public.ci944_row('ci944-l6-dst-spring', '2025-03-29T23:30:00Z', 7),
    -- L7 autumn DST day: 22:30Z 25 Oct = 00:30 Zurich 26 Oct (CEST, before the switch) -> 26 Oct.
    public.ci944_row('ci944-l7-dst-autumn', '2025-10-25T22:30:00Z', 9),
    -- L10 Garmin day later shared with a screenshot: 22:40Z 20 Aug = 00:40 Zurich 21 Aug -> 21 Aug.
    public.ci944_row('ci944-l10-garmin-shot', '2025-08-20T22:40:00Z', 10)));
  perform public.ci944_finalize(u, public.reserve_garmin_activity_award(u, 'ci944-l5-new-year'));
  perform public.ci944_finalize(u, public.reserve_garmin_activity_award(u, 'ci944-l6-dst-spring'));
  perform public.ci944_finalize(u, public.reserve_garmin_activity_award(u, 'ci944-l7-dst-autumn'));
  perform public.ci944_finalize(u, public.reserve_garmin_activity_award(u, 'ci944-l10-garmin-shot'));

  -- L11/L12 Nose Counter and camera push-ups, 15 and 20 minutes after today's Zurich midnight (yesterday in UTC).
  insert into public.activities(user_id, activity_type, duration, duration_minutes, activity_date, source, source_key,
    repetitions, validation_status, metadata)
  values (u, 'pushups', 2, 2, v_midnight + interval '15 minutes', 'nose_counter', 'ci944:nose', 40, 'user_confirmed', '{}')
  returning id into v_activity;
  insert into public.activity_award_attempts(user_id, activity_id, request_key, activity_type, metric_type, local_date,
    metric_amount, daily_metric_before, counts_toward_cap, status, result_xp, finalized_at)
  values (u, v_activity, 'c9440000-0000-4000-8000-0000000000b1', 'pushups', 'repetitions',
    ((v_midnight + interval '15 minutes') at time zone 'UTC')::date, 40, 0, true, 'awarded', 0, now());
  insert into public.activities(user_id, activity_type, duration, duration_minutes, activity_date, source, source_key,
    repetitions, validation_status, metadata)
  values (u, 'pushups', 2, 2, v_midnight + interval '20 minutes', 'camera', 'ci944:camera', 30, 'user_confirmed', '{}')
  returning id into v_activity;
  insert into public.activity_award_attempts(user_id, activity_id, request_key, activity_type, metric_type, local_date,
    metric_amount, daily_metric_before, counts_toward_cap, status, result_xp, finalized_at)
  values (u, v_activity, 'c9440000-0000-4000-8000-0000000000b2', 'pushups', 'repetitions',
    ((v_midnight + interval '20 minutes') at time zone 'UTC')::date, 30, 40, true, 'awarded', 0, now());
end $$;

-- Race user: 20 km just after Zurich midnight on 15 Jan (stored as 14 Jan in UTC); two Garmin imports later that day.
do $$
declare u uuid := 'c9440000-0000-4000-8000-000000000002';
begin
  perform public.ci944_shot(u, 'c9440000-0000-4000-8000-0000000000c1', '2025-01-14T23:20:00Z', 20);
end $$;

-- Pre-migration evidence: the UTC dates the old functions stored, and a snapshot of all EXP state.
do $$ begin
  if (select array_agg(local_date order by activity_date) from public.activity_award_attempts aa
        join public.activities a on a.id = aa.activity_id
       where aa.user_id = 'c9440000-0000-4000-8000-000000000001' and a.source in ('screenshot','manual','garmin')
         and a.activity_date < '2026-01-01')
     <> array['2024-12-31','2025-01-14','2025-01-14','2025-01-14','2025-02-01','2025-03-29','2025-04-04',
              '2025-07-10','2025-07-10','2025-08-20','2025-10-25']::date[] then
    raise exception 'ci944: unexpected pre-migration UTC dates';
  end if;
end $$;
drop table if exists public.ci944_snapshot;
create table public.ci944_snapshot as
select 'tx' as kind, et.id::text as key,
       concat_ws('|', et.user_id, et.activity_id, et.transaction_type, et.exp_amount, et.created_at, et.idempotency_key) as value
  from public.experience_transactions et
union all select 'progress', up.user_id::text, concat_ws('|', up.total_exp, up.current_level) from public.user_progress up
union all select 'season', sp.user_id::text || ':' || sp.season_id::text, concat_ws('|', sp.season_exp, sp.season_level)
  from public.season_progress sp
union all select 'activity', a.id::text, concat_ws('|', a.user_id, a.activity_type, a.activity_date, a.distance_km, a.source)
  from public.activities a
union all select 'attempt', aa.id::text,
       concat_ws('|', aa.user_id, aa.activity_id, aa.request_key, aa.status, aa.metric_amount, aa.daily_metric_before,
         aa.result_xp, aa.counts_toward_cap, aa.season_id, aa.transaction_id)
  from public.activity_award_attempts aa
union all select 'attempt_date', aa.id::text, aa.local_date::text from public.activity_award_attempts aa;
