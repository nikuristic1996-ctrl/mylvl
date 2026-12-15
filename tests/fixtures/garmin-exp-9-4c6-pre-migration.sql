-- Phase 9.4c.6: open reservations and in-flight bookings across supabase/proposals/garmin_exp_awards_9_4c2.sql.
-- Runs on the full CI chain BEFORE the proposal (profiles still UTC), before garmin-exp-9-4c4-pre-migration.sql.
-- Every reservation goes through the real (pre-migration) RPCs. Synthetic data only.
select set_config('request.jwt.claim.role','service_role',false);
alter table public.experience_transactions add column if not exists metadata jsonb not null default '{}'::jsonb;

insert into auth.users(id, created_at) values
  ('c9460000-0000-4000-8000-000000000001', '2024-01-01T00:00:00Z'),  -- screenshot reproduction
  ('c9460000-0000-4000-8000-000000000002', '2024-01-01T00:00:00Z'),  -- Garmin reproduction (old Edge reservation)
  ('c9460000-0000-4000-8000-000000000003', '2024-01-01T00:00:00Z'),  -- camera + Nose Counter (real RPCs, "now")
  ('c9460000-0000-4000-8000-000000000004', '2024-01-01T00:00:00Z'),  -- manual entry
  ('c9460000-0000-4000-8000-000000000005', '2024-01-01T00:00:00Z'),  -- open reservation with an unchanged snapshot
  ('c9460000-0000-4000-8000-000000000006', '2024-01-01T00:00:00Z')   -- completed booking, finalized again later
on conflict (id) do nothing;
insert into public.profiles(id, username, timezone)
select u.id, 'ci946 ' || right(u.id::text, 1), 'UTC'
  from auth.users u where u.id::text like 'c9460000-%'
on conflict (id) do update set timezone = 'UTC';

-- Helpers (dropped at the end of garmin-exp-9-4c6-assertions.sql).
create or replace function public.ci946_xp(p_km numeric, p_before numeric) returns integer language sql immutable as $$
  -- Running rule of the EXP engine: 100 EXP/km up to 30 km per Zurich day, then x0.5.
  select round(least(p_km, greatest(0, 30 - p_before)) * 100 + (p_km - least(p_km, greatest(0, 30 - p_before))) * 50)::integer
$$;
-- Finalizes like an Edge Function: p_echo = true is the updated Edge (confirms the snapshot it computed with), false the
-- Edge Functions deployed today (no snapshot in the metadata).
create or replace function public.ci946_finalize(p_user uuid, p_key uuid, p_xp integer, p_before numeric, p_echo boolean)
returns jsonb language sql as $$
  select public.finalize_activity_award(p_user, p_key, 'eligible', p_xp, 'user_confirmed', '1.0.0',
    jsonb_build_object('metric','distanceKm') || case when p_echo then jsonb_build_object('daily_metric_before', p_before)
      else '{}'::jsonb end)
$$;
create or replace function public.ci946_shot_payload(p_key uuid, p_at timestamptz, p_km numeric) returns jsonb language sql as $$
  select jsonb_build_object('activity_type','Running','activity_date',p_at,'duration_minutes',round(p_km*5.5),
    'distance_km',p_km,'distance_meters',p_km*1000,'source','screenshot','source_key','ci946:' || p_key::text,
    'screenshot_confirmed',true,'validation_status','user_confirmed')
$$;
create or replace function public.ci946_row(p_id text, p_at timestamptz, p_km numeric) returns jsonb language sql as $$
  select jsonb_build_object('provider_activity_id',p_id,'activity_type','running','started_at',p_at,
    'duration_seconds',round(p_km*330),'elapsed_duration_seconds',round(p_km*330),'moving_duration_seconds',round(p_km*330),
    'distance_meters',p_km*1000,'average_heart_rate_bpm',150,'maximum_heart_rate_bpm',175,'calories_kcal',400,
    'elevation_gain_meters',10,'average_cadence_steps_per_minute',170,'data_quality','complete',
    'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
    'possible_duplicate_count',0,'updated_at',clock_timestamp())
$$;
create or replace function public.ci946_camera_payload(p_session uuid, p_at timestamptz) returns jsonb language sql as $$
  select jsonb_build_object('activity_type','pushups','source','camera','source_key',p_session::text,'activity_date',p_at::text,
    'exercise_validation', jsonb_build_object(
      'exerciseType','pushups','metricType','repetitions','reportedReps',15,'detectedReps',14,
      'confidence',0.85,'recordingDurationSeconds',35,'usableFrames',420,'usableRatio',0.8,
      'totalFrames',525,'missingPoseFrames',80,'frozenFrames',3,'medianFrameIntervalMs',66.7,'p95InferenceMs',48.5,
      'detectedPerspective','diagonal','poseDelegate','CPU',
      'modelVersion','pose_landmarker_lite_float16_v1','validationVersion','mylvl-pose-v3'))
$$;
create or replace function public.ci946_nose_payload(p_key uuid, p_at timestamptz) returns jsonb language sql as $$
  select jsonb_build_object('activity_type','pushups','source','nose_counter','source_key',p_key::text,
    'activity_date',p_at::text,'duration_minutes',2,'repetitions',10,'nose_counter_confirmed',true)
$$;
-- Values the assertions need again (the camera and Nose Counter retries must repeat the original payload).
drop table if exists public.ci946_state;
create table public.ci946_state(key text primary key, at timestamptz);

do $$
declare
  u1 uuid := 'c9460000-0000-4000-8000-000000000001';
  u2 uuid := 'c9460000-0000-4000-8000-000000000002';
  u3 uuid := 'c9460000-0000-4000-8000-000000000003';
  u4 uuid := 'c9460000-0000-4000-8000-000000000004';
  u5 uuid := 'c9460000-0000-4000-8000-000000000005';
  u6 uuid := 'c9460000-0000-4000-8000-000000000006';
  r jsonb;
  v_token uuid;
  v_now timestamptz := now();
  v_zurich_day date := (now() at time zone 'Europe/Zurich')::date;
  v_shift timestamptz;
  v_activity uuid;
begin
  -- U1 (Codex reproduction): 25 km on 14 Jan 23:30 UTC (= 00:30 Zurich, 15 Jan) awarded; 10 km on 15 Jan 00:30 UTC
  -- (= 01:30 Zurich, 15 Jan) reserved but not finalized. In UTC they are different days: stored snapshot 0.
  r := public.reserve_screenshot_activity_award(u1, 'c9460000-0000-4000-8000-0000000001a1',
    public.ci946_shot_payload('c9460000-0000-4000-8000-0000000001a1', '2025-01-14T23:30:00Z', 25));
  perform public.ci946_finalize(u1, 'c9460000-0000-4000-8000-0000000001a1', public.ci946_xp(25, 0), 0, false);
  r := public.reserve_screenshot_activity_award(u1, 'c9460000-0000-4000-8000-0000000001a2',
    public.ci946_shot_payload('c9460000-0000-4000-8000-0000000001a2', '2025-01-15T00:30:00Z', 10));
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 0 then
    raise exception 'ci946: U1 open reservation must hold the UTC snapshot 0: %', r;
  end if;

  -- U2 (same days, Garmin): screenshot 25 km awarded; Garmin 10 km reserved by the deployed two-argument RPC (old Edge).
  r := public.reserve_screenshot_activity_award(u2, 'c9460000-0000-4000-8000-0000000002a1',
    public.ci946_shot_payload('c9460000-0000-4000-8000-0000000002a1', '2025-01-14T23:30:00Z', 25));
  perform public.ci946_finalize(u2, 'c9460000-0000-4000-8000-0000000002a1', public.ci946_xp(25, 0), 0, false);
  v_token := public.claim_garmin_sync(u2);
  perform public.upsert_garmin_activity_imports(u2, v_token, jsonb_build_array(
    public.ci946_row('ci946-g10', '2025-01-15T00:30:00Z', 10),
    public.ci946_row('ci946-g5', '2025-01-16T10:00:00Z', 5)));
  if public.finish_garmin_sync(u2, v_token, true, null) is not true then raise exception 'ci946: lease not finished'; end if;
  r := public.reserve_garmin_activity_award(u2, 'ci946-g10');
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 0 then
    raise exception 'ci946: U2 Garmin reservation must hold the UTC snapshot 0: %', r;
  end if;
  -- A second old Garmin reservation whose snapshot does not change (alone on its Zurich day).
  r := public.reserve_garmin_activity_award(u2, 'ci946-g5');
  if r->>'status' <> 'pending' then raise exception 'ci946: U2 second Garmin reservation failed: %', r; end if;

  -- U3 camera + Nose Counter through the real RPCs (they only accept "now"). An awarded push-up attempt dated on today's
  -- Zurich day but another UTC day joins their Zurich day only after the migration (works at any time of day).
  v_shift := case when (v_now at time zone 'UTC')::date = v_zurich_day
    then (v_zurich_day::timestamp + interval '15 minutes') at time zone 'Europe/Zurich'    -- previous UTC day
    else (v_zurich_day::timestamp + interval '23 hours 30 minutes') at time zone 'Europe/Zurich' end;  -- next UTC day
  insert into public.activities(user_id, activity_type, duration, duration_minutes, activity_date, source, source_key,
    repetitions, validation_status, metadata)
  values (u3, 'pushups', 2, 2, v_shift, 'nose_counter', 'ci946:shifted', 40, 'user_confirmed', '{}')
  returning id into v_activity;
  insert into public.activity_award_attempts(user_id, activity_id, request_key, activity_type, metric_type, local_date,
    metric_amount, daily_metric_before, counts_toward_cap, status, result_xp, finalized_at)
  values (u3, v_activity, 'c9460000-0000-4000-8000-0000000003a0', 'pushups', 'repetitions',
    (v_shift at time zone 'UTC')::date, 40, 0, true, 'awarded', 0, now());
  insert into public.ci946_state values ('now', v_now);
  r := public.reserve_nose_counter_award(u3, 'c9460000-0000-4000-8000-0000000003a1',
    public.ci946_nose_payload('c9460000-0000-4000-8000-0000000003a1', v_now));
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 0 then
    raise exception 'ci946: U3 Nose Counter reservation: %', r;
  end if;
  r := public.reserve_camera_exercise_award(u3, 'c9460000-0000-4000-8000-0000000003a2',
    public.ci946_camera_payload('c9460000-0000-4000-8000-0000000003a2', v_now));
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 10 then
    raise exception 'ci946: U3 camera reservation: %', r;
  end if;

  -- U4 manual entry (never counts toward a cap; the reservation is final immediately).
  r := public.reserve_activity_award(u4, 'c9460000-0000-4000-8000-0000000004a1', jsonb_build_object('activity_type','Running',
    'activity_date','2025-01-14T23:40:00Z','duration_minutes',20,'distance_km',3,'source','manual','source_key','ci946:manual'));
  if r->>'status' <> 'ineligible' then raise exception 'ci946: manual reservation: %', r; end if;

  -- U5 open reservation whose snapshot stays valid (alone on its day in UTC and in Zurich).
  r := public.reserve_screenshot_activity_award(u5, 'c9460000-0000-4000-8000-0000000005a1',
    public.ci946_shot_payload('c9460000-0000-4000-8000-0000000005a1', '2025-03-05T10:00:00Z', 5));
  if r->>'status' <> 'pending' then raise exception 'ci946: U5 reservation: %', r; end if;

  -- U6 completed booking (finalized before the migration; must never be booked again). It is finalized the way the
  -- updated award-activity Edge does (snapshot confirmed in the metadata): deploying that Edge before the migration is
  -- compatible with the deployed database, which ignores the extra metadata field.
  r := public.reserve_screenshot_activity_award(u6, 'c9460000-0000-4000-8000-0000000006a1',
    public.ci946_shot_payload('c9460000-0000-4000-8000-0000000006a1', '2025-01-14T23:30:00Z', 12));
  r := public.ci946_finalize(u6, 'c9460000-0000-4000-8000-0000000006a1', public.ci946_xp(12, 0), 0, true);
  if r->>'status' <> 'awarded' or (r->>'xp')::integer <> 1200 then
    raise exception 'ci946: updated Edge semantics must work against the deployed database: %', r;
  end if;
end $$;

-- Reproduction of the Codex finding WITHOUT the 9.4c.6 correction: switch U1 to Europe/Zurich and re-date its attempts
-- exactly like the 9.4c.4 proposal did, then let the deployed finalize_activity_award book the stale snapshot.
-- Runs in a sub-transaction that is rolled back; it only proves the defect (1000 instead of 750 EXP).
do $$
declare
  u1 uuid := 'c9460000-0000-4000-8000-000000000001';
  v_xp text;
begin
  begin
    update public.profiles set timezone = 'Europe/Zurich' where id = u1;
    update public.activity_award_attempts aa set local_date = (a.activity_date at time zone 'Europe/Zurich')::date
      from public.activities a where a.id = aa.activity_id and aa.user_id = u1;
    if (select count(distinct local_date) from public.activity_award_attempts where user_id = u1) <> 1 then
      raise exception 'ci946: both runs must share the Zurich day in the reproduction';
    end if;
    -- The old Edge computes from the snapshot it received (0 km): 10 km at the full rate.
    perform public.ci946_finalize(u1, 'c9460000-0000-4000-8000-0000000001a2', public.ci946_xp(10, 0), 0, false);
    select string_agg(et.exp_amount::text, ',' order by et.created_at) into v_xp
      from public.experience_transactions et where et.user_id = u1;
    raise exception using errcode = 'P0001', message = 'ci946-reproduction', detail = v_xp;
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_xp = pg_exception_detail;
    if sqlerrm <> 'ci946-reproduction' then raise; end if;
  end;
  if v_xp is distinct from '2500,1000' then
    raise exception 'ci946: reproduction expected 2500 + 1000 EXP without the correction, got %', v_xp;
  end if;
  if public.ci946_xp(10, 25) <> 750 or public.ci946_xp(10, 0) <> 1000 then raise exception 'ci946: EXP rule changed'; end if;
  -- Rolled back: U1 is unchanged (still UTC, 10 km still open).
  if (select timezone from public.profiles where id = u1) <> 'UTC'
     or (select status from public.activity_award_attempts where request_key = 'c9460000-0000-4000-8000-0000000001a2') <> 'pending'
     or (select count(*) from public.experience_transactions where user_id = u1) <> 1 then
    raise exception 'ci946: reproduction was not rolled back';
  end if;
end $$;

-- Snapshot of all completed EXP state before the migration (compared after it ran twice).
drop table if exists public.ci946_snapshot;
create table public.ci946_snapshot as
  select 'tx' as kind, et.id::text as key,
         concat_ws('|', et.user_id, et.activity_id, et.exp_amount, et.transaction_type, et.created_at, et.idempotency_key, et.season_id) as value
    from public.experience_transactions et
  union all select 'progress', up.user_id::text, concat_ws('|', up.total_exp, up.current_level) from public.user_progress up
  union all select 'season', sp.user_id::text || ':' || sp.season_id::text, concat_ws('|', sp.season_exp, sp.season_level)
    from public.season_progress sp
  union all select 'final_attempt', aa.id::text,
         concat_ws('|', aa.status, aa.result_xp, aa.transaction_id, aa.daily_metric_before, aa.metric_amount, aa.season_id)
    from public.activity_award_attempts aa where aa.status <> 'pending'
  union all select 'open_attempt', aa.id::text, aa.daily_metric_before::text
    from public.activity_award_attempts aa where aa.status = 'pending';
