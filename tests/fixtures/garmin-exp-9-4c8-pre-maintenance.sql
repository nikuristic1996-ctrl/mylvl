-- Phase 9.4c.8: bookings made BEFORE the EXP maintenance phase (supabase/proposals/exp_award_maintenance_9_4c8.sql) and
-- before the time-zone migration (supabase/proposals/garmin_exp_awards_9_4c2.sql), with the deployed RPCs while every
-- profile still uses UTC. Runs on the full CI chain after garmin-exp-9-4c4-pre-migration.sql. Synthetic data only.
select set_config('request.jwt.claim.role','service_role',false);
alter table public.experience_transactions add column if not exists metadata jsonb not null default '{}'::jsonb;

insert into auth.users(id, created_at) values
  ('c9480000-0000-4000-8000-000000000001', '2024-01-01T00:00:00Z'),  -- A: Codex P1 (20 km + two open 10 km)
  ('c9480000-0000-4000-8000-000000000002', '2024-01-01T00:00:00Z'),  -- B: Codex P1 (25 km, 10 km after the switch)
  ('c9480000-0000-4000-8000-000000000003', '2024-01-01T00:00:00Z'),  -- C: open reservation across the time-zone switch
  ('c9480000-0000-4000-8000-000000000004', '2024-01-01T00:00:00Z'),  -- D: camera + Nose Counter, windows expired
  ('c9480000-0000-4000-8000-000000000005', '2024-01-01T00:00:00Z'),  -- E: open Garmin reservation (old Edge)
  ('c9480000-0000-4000-8000-000000000006', '2024-01-01T00:00:00Z'),  -- F: new bookings during maintenance, intruder
  ('c9480000-0000-4000-8000-000000000007', '2024-01-01T00:00:00Z')   -- G: normal booking with the maintenance state open
on conflict (id) do nothing;
insert into public.profiles(id, username, timezone)
select u.id, 'ci948 ' || right(u.id::text, 1), 'UTC' from auth.users u where u.id::text like 'c9480000-%'
on conflict (id) do update set timezone = 'UTC';

-- Helpers (dropped at the end of garmin-exp-9-4c8-assertions.sql).
create or replace function public.ci948_xp(p_km numeric, p_before numeric) returns integer language sql immutable as $$
  -- Running rule of the EXP engine: 100 EXP/km up to 30 km per day, then x0.5.
  select round(least(p_km, greatest(0, 30 - p_before)) * 100 + (p_km - least(p_km, greatest(0, 30 - p_before))) * 50)::integer
$$;
-- Finalizes a running reservation like the Edge Function: EXP from the snapshot the reservation returned.
create or replace function public.ci948_book(p_user uuid, r jsonb) returns jsonb language plpgsql as $$
begin
  if r->>'status' <> 'pending' then raise exception 'ci948: reservation is not pending: %', r; end if;
  return public.finalize_activity_award(p_user, (coalesce(r->>'request_key', r->'activity'->>'request_key'))::uuid,
    'eligible', public.ci948_xp((r->'activity'->>'distance_km')::numeric, coalesce((r->>'daily_metric_before')::numeric, 0)),
    'user_confirmed', '1.0.0', jsonb_build_object('metric','distanceKm'));
end $$;
create or replace function public.ci948_shot_payload(p_key uuid, p_at timestamptz, p_km numeric) returns jsonb language sql as $$
  select jsonb_build_object('activity_type','Running','activity_date',p_at,'duration_minutes',round(p_km*5.5),
    'distance_km',p_km,'distance_meters',p_km*1000,'source','screenshot','source_key','ci948:' || p_key::text,
    'screenshot_confirmed',true,'validation_status','user_confirmed')
$$;
create or replace function public.ci948_shot(p_user uuid, p_key uuid, p_at timestamptz, p_km numeric) returns jsonb language sql as $$
  select public.reserve_screenshot_activity_award(p_user, p_key, public.ci948_shot_payload(p_key, p_at, p_km))
$$;
create or replace function public.ci948_row(p_id text, p_at timestamptz, p_km numeric) returns jsonb language sql as $$
  select jsonb_build_object('provider_activity_id',p_id,'activity_type','running','started_at',p_at,
    'duration_seconds',round(p_km*330),'elapsed_duration_seconds',round(p_km*330),'moving_duration_seconds',round(p_km*330),
    'distance_meters',p_km*1000,'average_heart_rate_bpm',150,'maximum_heart_rate_bpm',175,'calories_kcal',400,
    'elevation_gain_meters',10,'average_cadence_steps_per_minute',170,'data_quality','complete',
    'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
    'possible_duplicate_count',0,'updated_at',clock_timestamp())
$$;
create or replace function public.ci948_camera_payload(p_session uuid, p_at timestamptz, p_reported integer default 15)
returns jsonb language sql as $$
  select jsonb_build_object('activity_type','squats','source','camera','source_key',p_session::text,'activity_date',p_at,
    'exercise_validation', jsonb_build_object('sessionId',p_session::text,
      'exerciseType','squats','metricType','repetitions','reportedReps',p_reported,'detectedReps',14,
      'confidence',0.85,'recordingDurationSeconds',35,'usableFrames',420,'usableRatio',0.8,
      'totalFrames',525,'missingPoseFrames',80,'frozenFrames',3,'medianFrameIntervalMs',66.7,'p95InferenceMs',48.5,
      'detectedPerspective','diagonal','poseDelegate','CPU',
      'modelVersion','pose_landmarker_lite_float16_v1','validationVersion','mylvl-pose-v3'))
$$;
create or replace function public.ci948_nose_payload(p_key uuid, p_at timestamptz, p_reps integer default 10)
returns jsonb language sql as $$
  select jsonb_build_object('activity_type','pushups','source','nose_counter','source_key',p_key::text,
    'activity_date',p_at,'duration_minutes',2,'repetitions',p_reps,'nose_counter_confirmed',true)
$$;
-- Runs p_sql and requires it to fail with SQLSTATE p_code (and nothing to be written by it).
create or replace function public.ci948_expect(p_sql text, p_code text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate <> p_code then raise exception 'ci948: expected % but got % (%) for %', p_code, sqlstate, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'ci948: expected % but the call succeeded: %', p_code, p_sql;
end $$;
drop table if exists public.ci948_state;
create table public.ci948_state(key text primary key, at timestamptz);

do $$
declare
  ua uuid := 'c9480000-0000-4000-8000-000000000001';
  ub uuid := 'c9480000-0000-4000-8000-000000000002';
  ud uuid := 'c9480000-0000-4000-8000-000000000004';
  ue uuid := 'c9480000-0000-4000-8000-000000000005';
  r jsonb;
  v_token uuid;
  v_camera timestamptz := now() - interval '20 minutes';   -- older than the 15-minute camera window
  v_nose timestamptz := now() - interval '4 hours';        -- older than the 3-hour Nose Counter window
begin
  -- A (Codex P1 reproduction): 20 km awarded, then two 10 km runs reserved one after the other on the same day (the same
  -- day in UTC and in Zurich). The reservations hold 20 and 30: each counts what was reserved before it, never itself.
  perform public.ci948_book(ua, public.ci948_shot(ua, 'c9480000-0000-4000-8000-0000000001a0', '2025-03-10T08:00:00Z', 20));
  r := public.ci948_shot(ua, 'c9480000-0000-4000-8000-0000000001a1', '2025-03-10T10:00:00Z', 10);
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 20 then raise exception 'ci948: A1 %', r; end if;
  r := public.ci948_shot(ua, 'c9480000-0000-4000-8000-0000000001a2', '2025-03-10T12:00:00Z', 10);
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 30 then raise exception 'ci948: A2 %', r; end if;

  -- B (Codex P1 reproduction): 25 km on 14 Jan 23:30 UTC (= 00:30 Zurich on 15 Jan) awarded. The 10 km run of 15 Jan
  -- 00:30 UTC is booked only after the time-zone switch (garmin-exp-9-4c8-assertions.sql).
  perform public.ci948_book(ub, public.ci948_shot(ub, 'c9480000-0000-4000-8000-0000000002a0', '2025-01-14T23:30:00Z', 25));

  -- D: camera and Nose Counter reservations through the real RPCs, open when the maintenance phase starts and only retried
  -- after their windows. The RPCs accept only "now", so the reservations are made now and then aged: activity time moved
  -- back, the attempt's UTC day follows it (the shape the RPCs would have stored at that time).
  r := public.reserve_camera_exercise_award(ud, 'c9480000-0000-4000-8000-0000000004a1',
    public.ci948_camera_payload('c9480000-0000-4000-8000-0000000004a1', now()));
  if r->>'status' <> 'pending' then raise exception 'ci948: D camera %', r; end if;
  r := public.reserve_nose_counter_award(ud, 'c9480000-0000-4000-8000-0000000004a2',
    public.ci948_nose_payload('c9480000-0000-4000-8000-0000000004a2', now()));
  if r->>'status' <> 'pending' then raise exception 'ci948: D nose %', r; end if;
  update public.activities set activity_date = v_camera where user_id = ud and source = 'camera';
  update public.activities set activity_date = v_nose where user_id = ud and source = 'nose_counter';
  update public.activity_award_attempts aa set local_date = (a.activity_date at time zone 'UTC')::date
    from public.activities a where a.id = aa.activity_id and aa.user_id = ud;
  insert into public.ci948_state values ('camera_at', v_camera), ('nose_at', v_nose);

  -- E: Garmin 7 km reserved by the deployed two-argument RPC (old Edge, switches on at that time), not finalized.
  v_token := public.claim_garmin_sync(ue);
  perform public.upsert_garmin_activity_imports(ue, v_token, jsonb_build_array(
    public.ci948_row('ci948-e7', '2025-05-05T10:00:00Z', 7)));
  if public.finish_garmin_sync(ue, v_token, true, null) is not true then raise exception 'ci948: lease not finished'; end if;
  r := public.reserve_garmin_activity_award(ue, 'ci948-e7');
  if r->>'status' <> 'pending' then raise exception 'ci948: E Garmin %', r; end if;
end $$;

-- Reproduction of the Codex P1 finding against the 9.4c.6 re-issue rule (every OTHER open or awarded attempt of the day
-- counted for each open reservation): both open 10 km runs of A would get a snapshot of 30 and only 500 EXP each
-- (1'000 instead of 1'500). Computed read-only from the stored attempts.
do $$
declare v_old integer; v_fair integer;
begin
  select sum(public.ci948_xp(aa.metric_amount, (select sum(o.metric_amount) from public.activity_award_attempts o
           where o.user_id = aa.user_id and o.local_date = aa.local_date and o.activity_type = aa.activity_type
             and o.metric_type = aa.metric_type and o.counts_toward_cap and o.status in ('pending','awarded') and o.id <> aa.id))),
         sum(public.ci948_xp(aa.metric_amount, aa.daily_metric_before))
    into v_old, v_fair
    from public.activity_award_attempts aa
   where aa.user_id = 'c9480000-0000-4000-8000-000000000001' and aa.status = 'pending';
  if v_old <> 1000 or v_fair <> 1500 then
    raise exception 'ci948: reproduction expected 1000 (9.4c.6 rule) and 1500 (reservation snapshots), got % / %', v_old, v_fair;
  end if;
end $$;
