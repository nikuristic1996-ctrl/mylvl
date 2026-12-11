-- Phase 6.22a: accept the camera recognizer mylvl-pose-v2 and retire mylvl-pose-v1 on a fixed schedule.
-- Prepared migration: replaces one RPC and adds a small, private version policy table.
-- It does not alter existing activities, EXP rules, award attempts, the 10 % estimate limit,
-- confidence or frame minimums, or any RLS policy of existing tables.
--
-- Rollout: apply together with the Edge Function and the frontend (same day). mylvl-pose-v1 stays
-- accepted for 14 days after this migration runs so cached PWA bundles keep working, then expires
-- automatically. Extending or ending that window is a separate, approved data change.
begin;

create table if not exists public.camera_validation_versions (
  validation_version text primary key check (validation_version ~ '^mylvl-pose-v[0-9]+$'),
  model_version text not null check (model_version <> ''),
  accepted_until timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.camera_validation_versions is
  'Accepted camera recognizer versions for reserve_camera_exercise_award. accepted_until null = current version.';
alter table public.camera_validation_versions enable row level security;
revoke all on table public.camera_validation_versions from public, anon, authenticated, service_role;

insert into public.camera_validation_versions(validation_version, model_version, accepted_until) values
  ('mylvl-pose-v2', 'pose_landmarker_lite_float16_v1', null),
  ('mylvl-pose-v1', 'pose_landmarker_lite_float16_v1', now() + interval '14 days')
on conflict (validation_version) do nothing;

create or replace function public.reserve_camera_exercise_award(
  p_user_id uuid,
  p_request_key uuid,
  p_activity jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text := public.canonical_activity_type(p_activity ->> 'activity_type');
  v_session uuid := nullif(p_activity ->> 'source_key','')::uuid;
  v_validation jsonb := p_activity -> 'exercise_validation';
  v_reported integer := nullif(v_validation ->> 'reportedReps','')::integer;
  v_detected integer := nullif(v_validation ->> 'detectedReps','')::integer;
  v_reported_hold numeric := nullif(v_validation ->> 'reportedHoldSeconds','')::numeric;
  v_detected_hold numeric := nullif(v_validation ->> 'detectedHoldSeconds','')::numeric;
  v_reported_amount numeric;
  v_detected_amount numeric;
  v_confidence numeric := nullif(v_validation ->> 'confidence','')::numeric;
  v_duration numeric := nullif(v_validation ->> 'recordingDurationSeconds','')::numeric;
  v_usable_frames integer := nullif(v_validation ->> 'usableFrames','')::integer;
  v_usable_ratio numeric := nullif(v_validation ->> 'usableRatio','')::numeric;
  v_validation_version text := coalesce(v_validation ->> 'validationVersion','');
  v_model_version text := coalesce(v_validation ->> 'modelVersion','');
  v_accepted_until timestamptz;
  v_total_frames integer;
  v_missing_frames integer;
  v_frozen_frames integer;
  v_median_interval numeric;
  v_p95_inference numeric;
  v_date timestamptz := nullif(p_activity ->> 'activity_date','')::timestamptz;
  v_timezone text;
  v_local_date date;
  v_metric_type text;
  v_metric_amount numeric(12,3);
  v_deviation numeric;
  v_daily_before numeric(12,3) := 0;
  v_season_id uuid;
  v_activity_id uuid;
  v_activity public.activities%rowtype;
  v_attempt public.activity_award_attempts%rowtype;
begin
  if p_user_id is null or p_request_key is null or v_session is null or v_session <> p_request_key then
    raise exception 'A matching camera session and idempotency key are required';
  end if;
  if coalesce(p_activity ->> 'source','') <> 'camera'
    or v_type not in ('pushups','squats','situps','plank')
    or coalesce(v_validation ->> 'exerciseType',v_type) <> v_type
    or coalesce(v_validation ->> 'metricType',case when v_type='plank' then 'hold_seconds' else 'repetitions' end)
      <> (case when v_type='plank' then 'hold_seconds' else 'repetitions' end) then
    raise exception 'Camera awards support only matching push-ups, squats, sit-ups or plank sessions';
  end if;

  if v_type = 'plank' then
    v_metric_type := 'holdSeconds';
    v_reported_amount := v_reported_hold;
    v_detected_amount := v_detected_hold;
    if v_reported_hold is null or v_detected_hold is null
      or v_reported_hold <= 0 or v_reported_hold > 90
      or v_detected_hold <= 0 or v_detected_hold > 90 then
      raise exception 'Plank duration must be greater than 0 and no more than 90 validated seconds';
    end if;
  else
    v_metric_type := 'repetitions';
    v_reported_amount := v_reported;
    v_detected_amount := v_detected;
    if v_reported is null or v_detected is null
      or v_reported not between 1 and 500 or v_detected not between 1 and 500 then
      raise exception 'Reported and detected repetitions must be between 1 and 500';
    end if;
  end if;

  if v_usable_frames is null or v_usable_frames < 12
    or v_confidence is null or v_confidence < 0.60 or v_confidence > 1
    or v_usable_ratio is null or v_usable_ratio < 0.65 or v_usable_ratio > 1
    or v_duration is null or v_duration < 2 or v_duration > 90
    or abs(v_reported_amount - v_detected_amount)::numeric / greatest(1,v_reported_amount,v_detected_amount) > 0.10 then
    raise exception 'Camera exercise validation did not meet the required limits (maximum estimate difference is 10 percent)';
  end if;
  -- Only listed recognizer versions are accepted; a version with accepted_until in the past
  -- (mylvl-pose-v1 after its rollout window) is rejected, so it cannot be used as a bypass.
  select accepted_until into v_accepted_until from public.camera_validation_versions
    where validation_version = v_validation_version and model_version = v_model_version;
  if not found or (v_accepted_until is not null and v_accepted_until <= now()) then
    raise exception 'Camera model and validation versions are required';
  end if;
  if v_validation_version = 'mylvl-pose-v2' then
    -- Server-checkable consistency only: frame counts, ratio, tracking ranges and duration plausibility.
    v_total_frames := nullif(v_validation ->> 'totalFrames','')::integer;
    v_missing_frames := nullif(v_validation ->> 'missingPoseFrames','')::integer;
    v_frozen_frames := nullif(v_validation ->> 'frozenFrames','')::integer;
    v_median_interval := nullif(v_validation ->> 'medianFrameIntervalMs','')::numeric;
    v_p95_inference := nullif(v_validation ->> 'p95InferenceMs','')::numeric;
    if v_total_frames is null or v_missing_frames is null or v_frozen_frames is null
      or v_total_frames < v_usable_frames or v_missing_frames < 0 or v_frozen_frames < 0
      or v_missing_frames + v_frozen_frames > v_total_frames - v_usable_frames
      or abs(v_usable_frames::numeric / v_total_frames - v_usable_ratio) > 0.001
      or v_median_interval is null or v_median_interval <= 0 or v_median_interval > 2000
      or v_p95_inference is null or v_p95_inference < 0 or v_p95_inference > 10000 then
      raise exception 'Camera tracking quality values are missing or inconsistent';
    end if;
    if (v_type = 'plank' and v_detected_hold > v_duration + 0.05)
      or (v_type <> 'plank' and v_detected > floor(v_duration / 0.3) + 1) then
      raise exception 'Camera result is not plausible for the recording duration';
    end if;
  end if;
  if v_date is null or abs(extract(epoch from (now() - v_date))) > 900 then
    raise exception 'Camera exercise session timestamp is not recent';
  end if;
  v_metric_amount := v_detected_amount;
  v_deviation := abs(v_reported_amount-v_detected_amount) / greatest(1,v_reported_amount,v_detected_amount) * 100;
  v_date := coalesce(v_date, now());

  -- Idempotency is enforced by both request key and unique session source key.
  select * into v_attempt from public.activity_award_attempts
    where user_id = p_user_id and request_key = p_request_key;
  if found then
    select * into v_activity from public.activities where id = v_attempt.activity_id;
    return jsonb_build_object('duplicate',true,'attempt_id',v_attempt.id,'activity_id',v_attempt.activity_id,
      'status',v_attempt.status,'xp',v_attempt.result_xp,'daily_metric_before',v_attempt.daily_metric_before,'activity',to_jsonb(v_activity));
  end if;
  select id into v_activity_id from public.activities where user_id=p_user_id and source='camera' and source_key=v_session::text;
  if found then
    select * into v_attempt from public.activity_award_attempts where activity_id=v_activity_id;
    select * into v_activity from public.activities where id=v_activity_id;
    return jsonb_build_object('duplicate',true,'attempt_id',v_attempt.id,'activity_id',v_activity_id,
      'status',coalesce(v_attempt.status,v_activity.validation_status),'xp',coalesce(v_attempt.result_xp,0),'activity',to_jsonb(v_activity));
  end if;

  select timezone into v_timezone from public.profiles where id=p_user_id;
  if v_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=v_timezone) then v_timezone := 'UTC'; end if;
  v_local_date := (v_date at time zone v_timezone)::date;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text || ':' || v_local_date::text || ':' || v_type,0));
  select coalesce(sum(metric_amount),0) into v_daily_before from public.activity_award_attempts
    where user_id=p_user_id and local_date=v_local_date and activity_type=v_type and metric_type=v_metric_type
      and counts_toward_cap and status in ('pending','awarded');
  select id into v_season_id from public.seasons where starts_at <= now() and now() < ends_at order by starts_at desc limit 1;

  insert into public.activities(
    user_id,activity_type,duration,duration_minutes,activity_date,source,source_key,notes,metadata,
    validation_status,validation_method,validation_confidence,validation_deviation_percent,request_key,repetitions,hold_seconds
  ) values (
    p_user_id,v_type,greatest(1,ceil(v_duration / 60)::integer),round(v_duration / 60,2),v_date,'camera',v_session::text,
    left(nullif(p_activity ->> 'notes',''),500),
    jsonb_build_object('demo',false,'exercise_validation',v_validation),
    'pose_validated','local_pose_landmarks',v_confidence,round(v_deviation,3),p_request_key,
    case when v_metric_type='repetitions' then v_detected else null end,
    case when v_metric_type='holdSeconds' then v_detected_amount else null end
  ) on conflict do nothing returning id into v_activity_id;
  if v_activity_id is null then
    select * into v_activity from public.activities where user_id=p_user_id and (request_key=p_request_key or (source='camera' and source_key=v_session::text));
    select * into v_attempt from public.activity_award_attempts where activity_id=v_activity.id;
    return jsonb_build_object('duplicate',true,'attempt_id',v_attempt.id,'activity_id',v_activity.id,
      'status',coalesce(v_attempt.status,v_activity.validation_status),'xp',coalesce(v_attempt.result_xp,0),'activity',to_jsonb(v_activity));
  end if;
  select * into v_activity from public.activities where id=v_activity_id;
  insert into public.activity_award_attempts(
    user_id,activity_id,request_key,activity_type,metric_type,local_date,metric_amount,daily_metric_before,
    counts_toward_cap,season_id,status,result_metadata
  ) values (
    p_user_id,v_activity_id,p_request_key,v_type,v_metric_type,v_local_date,v_metric_amount,v_daily_before,
    true,v_season_id,'pending',jsonb_build_object('validation_method','local_pose_landmarks','metric_type',v_metric_type)
  ) returning * into v_attempt;
  return jsonb_build_object('duplicate',false,'attempt_id',v_attempt.id,'activity_id',v_activity_id,'status','pending',
    'xp',0,'daily_metric_before',v_daily_before,'activity',to_jsonb(v_activity));
end;
$$;

revoke all on function public.reserve_camera_exercise_award(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_camera_exercise_award(uuid,uuid,jsonb) to service_role;

commit;
