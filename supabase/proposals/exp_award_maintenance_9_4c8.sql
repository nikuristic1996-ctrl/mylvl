-- PROPOSAL ONLY (Phase 9.4c.8) – NOT A MIGRATION, NOT APPLIED.
-- Controlled maintenance phase for EXP bookings. Applied BEFORE supabase/proposals/garmin_exp_awards_9_4c2.sql and only
-- after separate Product-Owner approval (then moved to supabase/migrations/ with its timestamp and recorded in
-- supabase/production-migrations.json). Order and gates: docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md section 6.
--
-- Applying it changes nothing for users: the state starts as 'open' and every guard below is inactive in 'open'. It does
-- not change EXP formulas, daily limits, EXP transactions, activities, attempts, level or season progress.
--   1. A single server-side state (exp_award_maintenance): open -> draining -> frozen -> open. Only the database owner can
--      change it (set_exp_award_maintenance); no API role (anon, authenticated, service_role) can read or write it.
--   2. Triggers on the two tables every EXP booking path writes, so they apply to every function version and every Edge
--      Function version (old and new), including a call that started before the state changed (triggers are resolved per
--      statement and read the state with a fresh snapshot):
--        * activity_award_attempts INSERT = every reservation of every source (Garmin, screenshot, manual, camera, Nose
--          Counter): refused in 'draining' and 'frozen';
--        * activity_award_attempts status pending -> final = every finalization (only finalize_activity_award does it):
--          refused in 'frozen'; in 'draining' refused for a reservation whose daily-limit day would change with the
--          time-zone switch (it stays open for a Product-Owner decision, it is never booked on a basis that changes);
--        * experience_transactions INSERT = every EXP booking (activities; no other EXP writer exists, the table
--          daily_step_settlements has no writer): refused in 'frozen'; in 'draining' only as part of a finalization.
--      Refusals raise MP503 / MP412 (never SQLSTATE class 40, so PostgREST does not retry them). They abort the whole
--      transaction: nothing is written, an open reservation stays open and can be retried after the maintenance phase.
--   3. Retries that must be able to finish while new reservations are blocked: a screenshot retry returns its own stored
--      reservation, camera and Nose Counter retries of an existing reservation are accepted after their time window when
--      they match the originally validated session exactly (owner, request key, stored validation).
--   4. exp_award_maintenance_status(): read-only evidence for the rollout gates G2/G3 (open reservations by source and
--      handling, other sessions holding locks on the booking tables, state).
-- Transactional and idempotent (safe to run twice; an existing state is kept).
begin;
set local lock_timeout = '15s';

-- 1. State.
create table if not exists public.exp_award_maintenance (
  id boolean primary key default true check (id),
  state text not null default 'open' check (state in ('open','draining','frozen')),
  changed_at timestamptz not null default now(),
  reason text
);
comment on table public.exp_award_maintenance is
  'Phase 9.4c.8: EXP booking maintenance state (single row). open: normal; draining: no new reservations, open ones may finish; frozen: no reservation, finalization or EXP booking.';
insert into public.exp_award_maintenance(id, state, reason) values (true, 'open', 'initial') on conflict (id) do nothing;
alter table public.exp_award_maintenance enable row level security;
revoke all on public.exp_award_maintenance from public, anon, authenticated, service_role;

-- Missing state row: treated as frozen (fail-closed).
create or replace function public.exp_award_maintenance_state()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select m.state from public.exp_award_maintenance m where m.id), 'frozen')
$$;
revoke all on function public.exp_award_maintenance_state() from public, anon, authenticated, service_role;

-- Owner-only state change with explicit transitions and a reason. There is no automatic transition anywhere: a failed
-- migration leaves the state as it is (frozen) until the owner decides.
create or replace function public.set_exp_award_maintenance(p_state text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current text;
begin
  if p_state is null or p_state not in ('open','draining','frozen') then
    raise exception 'Unknown EXP maintenance state' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'A reason is required for every EXP maintenance change' using errcode = '22023';
  end if;
  select m.state into v_current from public.exp_award_maintenance m where m.id for update;
  if not found then raise exception 'EXP maintenance state is missing' using errcode = 'MP412'; end if;
  if v_current = p_state then
    return public.exp_award_maintenance_status();
  end if;
  if not ((v_current = 'open' and p_state = 'draining')
       or (v_current = 'draining' and p_state in ('frozen','open'))
       or (v_current = 'frozen' and p_state in ('draining','open'))) then
    raise exception 'EXP maintenance cannot change from % to %', v_current, p_state using errcode = '22023';
  end if;
  update public.exp_award_maintenance set state = p_state, changed_at = now(), reason = left(btrim(p_reason), 500)
   where id;
  return public.exp_award_maintenance_status();
end;
$$;

-- A pending reservation whose daily-limit snapshot depends on the calendar: some other limit-relevant booking of the same
-- user and type shares its recorded day but not its Europe/Zurich day, or the other way round. Its snapshot would differ
-- after the time-zone switch, so it must not be booked while draining. The data sources are exactly those of the daily-limit
-- calculation that produced the snapshot (Phase 9.4c.10):
--   (1) every reservation function counts other attempts of the same user, local day, type and metric with
--       counts_toward_cap and status pending or awarded (their recorded day is local_date);
--   (2) the Garmin reservation (reserve_garmin_activity_award, deployed and proposed) additionally counts historical
--       activities of the same user and canonical type WITHOUT any attempt that have a positive 'activity' EXP transaction,
--       on their activity day in the profile time zone (invalid or missing time zone: UTC). Activities with an attempt are
--       covered by (1) only, so nothing is counted twice. Screenshot, manual, camera and Nose Counter snapshots never
--       include them, so such activities cannot change those snapshots.
-- Only bookings that add to the daily metric are relevant (metric > 0). For (2) the recorded calendar must reproduce the
-- reservation's own recorded day; if it does not (the time zone changed after the reservation), the result is unknown and
-- the reservation counts as shifted (fail-closed).
create or replace function public.exp_award_attempt_calendar_shifted(p_attempt_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with p as (
    select aa.id, aa.user_id, aa.activity_type, aa.metric_type, aa.local_date, pa.source, pa.activity_date,
           (pa.activity_date at time zone 'Europe/Zurich')::date as zurich_day,
           case when pr.timezone is not null
                 and exists (select 1 from pg_catalog.pg_timezone_names z where z.name = pr.timezone)
                then pr.timezone else 'UTC' end as recorded_timezone
      from public.activity_award_attempts aa
      join public.activities pa on pa.id = aa.activity_id and pa.user_id = aa.user_id
      left join public.profiles pr on pr.id = aa.user_id
     where aa.id = p_attempt_id and aa.counts_toward_cap
  )
  select exists (
    select 1
      from p
      join public.activity_award_attempts o
        on o.user_id = p.user_id and o.id <> p.id and o.activity_type = p.activity_type
       and o.metric_type = p.metric_type and o.counts_toward_cap and o.status in ('pending','awarded')
       and o.metric_amount > 0
      join public.activities oa on oa.id = o.activity_id and oa.user_id = o.user_id
     where (o.local_date = p.local_date) is distinct from
           ((oa.activity_date at time zone 'Europe/Zurich')::date = p.zurich_day)
  ) or exists (
    select 1
      from p
      join public.activities la on la.user_id = p.user_id
       and public.canonical_activity_type(la.activity_type) = p.activity_type
     where p.source = 'garmin'
       and coalesce(case p.activity_type
             when 'swimming' then coalesce(la.distance_meters, la.distance_km * 1000, la.distance * 1000)
             else coalesce(la.distance_km, la.distance, la.distance_meters / 1000) end, 0) > 0
       and exists (select 1 from public.experience_transactions et
         where et.user_id = la.user_id and et.activity_id = la.id
           and et.transaction_type = 'activity' and et.exp_amount > 0)
       and not exists (select 1 from public.activity_award_attempts old_attempt
         where old_attempt.user_id = la.user_id and old_attempt.activity_id = la.id)
       and (((la.activity_date at time zone p.recorded_timezone)::date = p.local_date) is distinct from
            ((la.activity_date at time zone 'Europe/Zurich')::date = p.zurich_day)
            or (p.activity_date at time zone p.recorded_timezone)::date is distinct from p.local_date)
  )
$$;
revoke all on function public.exp_award_attempt_calendar_shifted(uuid) from public, anon, authenticated, service_role;

-- 2. Guards.
create or replace function public.exp_award_maintenance_reserve_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text := public.exp_award_maintenance_state();
begin
  if v_state <> 'open' then
    raise exception 'EXP bookings are paused for maintenance (%); try again later', v_state using errcode = 'MP503';
  end if;
  return new;
end;
$$;
revoke all on function public.exp_award_maintenance_reserve_guard() from public, anon, authenticated, service_role;
drop trigger if exists exp_award_maintenance_reserve_guard on public.activity_award_attempts;
create trigger exp_award_maintenance_reserve_guard
  before insert on public.activity_award_attempts
  for each row execute function public.exp_award_maintenance_reserve_guard();

create or replace function public.exp_award_maintenance_finalize_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text := public.exp_award_maintenance_state();
begin
  if v_state = 'frozen' then
    raise exception 'EXP bookings are paused for maintenance (frozen); try again later' using errcode = 'MP503';
  end if;
  if v_state = 'draining' and public.exp_award_attempt_calendar_shifted(old.id) then
    raise exception 'This reservation depends on the time-zone switch and is held for review' using errcode = 'MP412';
  end if;
  return new;
end;
$$;
revoke all on function public.exp_award_maintenance_finalize_guard() from public, anon, authenticated, service_role;
drop trigger if exists exp_award_maintenance_finalize_guard on public.activity_award_attempts;
create trigger exp_award_maintenance_finalize_guard
  before update of status on public.activity_award_attempts
  for each row when (old.status = 'pending' and new.status is distinct from 'pending')
  execute function public.exp_award_maintenance_finalize_guard();

create or replace function public.exp_award_maintenance_transaction_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text := public.exp_award_maintenance_state();
begin
  if v_state = 'frozen'
     or (v_state = 'draining' and not exists (select 1 from public.activity_award_attempts aa
           where aa.user_id = new.user_id and aa.activity_id = new.activity_id and aa.status = 'pending')) then
    raise exception 'EXP bookings are paused for maintenance (%); try again later', v_state using errcode = 'MP503';
  end if;
  return new;
end;
$$;
revoke all on function public.exp_award_maintenance_transaction_guard() from public, anon, authenticated, service_role;
drop trigger if exists exp_award_maintenance_transaction_guard on public.experience_transactions;
create trigger exp_award_maintenance_transaction_guard
  before insert on public.experience_transactions
  for each row execute function public.exp_award_maintenance_transaction_guard();

-- 3. Retries that finish open reservations.
-- 3a. Screenshot / manual: body of 20261205021012 unchanged except the early return for the caller's own request key.
create or replace function public.reserve_screenshot_activity_award(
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
  v_source text := coalesce(p_activity ->> 'source','manual');
  v_date timestamptz := nullif(p_activity ->> 'activity_date','')::timestamptz;
  v_duration numeric := nullif(p_activity ->> 'duration_minutes','')::numeric;
  v_distance numeric := nullif(p_activity ->> 'distance_km','')::numeric;
  v_timezone text;
  v_local_date date;
  v_activity public.activities%rowtype;
  v_attempt public.activity_award_attempts%rowtype;
begin
  if p_user_id is null or p_request_key is null then raise exception 'User and idempotency key are required'; end if;
  -- Phase 9.4c.8: a retry of the caller's own reservation returns that reservation with its stored snapshot (idempotent
  -- branch of reserve_activity_award). Before, the duplicate guard below matched the caller's own activity and answered
  -- without daily_metric_before (status pending), so the Edge Function computed the retry with a snapshot of 0.
  if exists (select 1 from public.activity_award_attempts where user_id=p_user_id and request_key=p_request_key) then
    return public.reserve_activity_award(p_user_id,p_request_key,p_activity);
  end if;
  if v_source not in ('screenshot','manual')
    or (v_source='screenshot' and coalesce((p_activity ->> 'screenshot_confirmed')::boolean,false) is not true)
  then return public.reserve_activity_award(p_user_id,p_request_key,p_activity); end if;
  if v_type is null or v_date is null or v_duration is null or v_duration <= 0 then raise exception 'Activity data is invalid'; end if;

  select timezone into v_timezone from public.profiles where id=p_user_id;
  if v_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=v_timezone) then v_timezone := 'UTC'; end if;
  v_local_date := (v_date at time zone v_timezone)::date;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text || ':' || v_local_date::text || ':' || v_type,0));

  select * into v_activity from public.activities a
   where a.user_id=p_user_id
     and public.canonical_activity_type(a.activity_type)=v_type
     and (
       (a.source='garmin'
        and a.activity_date between v_date - interval '15 minutes' and v_date + interval '15 minutes'
        and abs(a.duration_minutes-v_duration)<=5
        and (v_distance is null or (a.distance_km is not null and abs(a.distance_km-v_distance)<=greatest(0.05,v_distance*0.02))))
       or
       (a.source<>'garmin'
        and a.activity_date between v_date - interval '3 minutes' and v_date + interval '3 minutes'
        and abs(a.duration_minutes-v_duration)<=2
        and (v_distance is null or (a.distance_km is not null and abs(a.distance_km-v_distance)<=0.05))
       )
     )
     and a.metadata ->> 'demo' is distinct from 'true'
   order by abs(extract(epoch from (a.activity_date-v_date))) limit 1;
  if found then
    select * into v_attempt from public.activity_award_attempts where activity_id=v_activity.id;
    return jsonb_build_object('duplicate',true,'possible_match',true,'activity_id',v_activity.id,
      'attempt_id',v_attempt.id,'status',coalesce(v_attempt.status,v_activity.validation_status),
      'xp',coalesce(v_attempt.result_xp,0),'activity',to_jsonb(v_activity));
  end if;
  return public.reserve_activity_award(p_user_id,p_request_key,p_activity);
end;
$$;
revoke all on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) to service_role;

-- 3b. Camera: body of 20261213120000 (mylvl-pose-v3) unchanged except the retry branch after the time window.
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
  -- Phase 9.4c.8: retry of an existing reservation after the +-15 minute window (e.g. after an EXP maintenance phase).
  -- Only the original reservation is returned: same owner, request key (= session id) and exactly the originally
  -- validated session (type, time and the stored exercise_validation). Nothing is re-validated or re-dated, no new
  -- activity or attempt is written; finalize_activity_award books a pending attempt once. Every other late call is
  -- refused below exactly as before (no general extension of the window for new sessions).
  if v_date is not null and abs(extract(epoch from (now() - v_date))) > 900 then
    select * into v_attempt from public.activity_award_attempts
      where user_id = p_user_id and request_key = p_request_key;
    if found then
      select * into v_activity from public.activities where id = v_attempt.activity_id and user_id = p_user_id;
      if not found or v_activity.source is distinct from 'camera'
        or v_activity.source_key is distinct from v_session::text
        or v_activity.request_key is distinct from p_request_key
        or v_activity.activity_date is distinct from v_date
        or v_activity.activity_type is distinct from v_type
        or v_attempt.activity_type is distinct from v_type
        or v_validation is null
        or v_activity.metadata -> 'exercise_validation' is distinct from v_validation then
        raise exception 'Camera retry does not match the originally validated session' using errcode = 'MP422';
      end if;
      return jsonb_build_object('duplicate',true,'attempt_id',v_attempt.id,'activity_id',v_attempt.activity_id,
        'status',v_attempt.status,'xp',v_attempt.result_xp,'daily_metric_before',v_attempt.daily_metric_before,
        'activity',to_jsonb(v_activity));
    end if;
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
  -- (mylvl-pose-v1 / mylvl-pose-v2 after their rollout windows) is rejected, so it cannot be used as a bypass.
  select accepted_until into v_accepted_until from public.camera_validation_versions
    where validation_version = v_validation_version and model_version = v_model_version;
  if not found or (v_accepted_until is not null and v_accepted_until <= now()) then
    raise exception 'Camera model and validation versions are required';
  end if;
  if v_validation_version in ('mylvl-pose-v2','mylvl-pose-v3') then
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

-- 3c. Nose Counter: body of 20261123190000 unchanged except the retry branch after the time window.
create or replace function public.reserve_nose_counter_award(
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
  v_source_key text := nullif(p_activity ->> 'source_key','');
  v_repetitions integer := nullif(p_activity ->> 'repetitions','')::integer;
  v_duration numeric := nullif(p_activity ->> 'duration_minutes','')::numeric;
  v_date timestamptz := nullif(p_activity ->> 'activity_date','')::timestamptz;
  v_timezone text;
  v_local_date date;
  v_daily_before numeric(12,3) := 0;
  v_season_id uuid;
  v_activity_id uuid;
  v_activity public.activities%rowtype;
  v_attempt public.activity_award_attempts%rowtype;
begin
  if p_user_id is null or p_request_key is null then
    raise exception 'User and idempotency key are required';
  end if;
  if coalesce(p_activity ->> 'source','') <> 'nose_counter'
    or coalesce(p_activity ->> 'nose_counter_confirmed','false') <> 'true'
    or v_type <> 'pushups' then
    raise exception 'Nose Counter only accepts explicitly confirmed push-up sets';
  end if;
  if v_repetitions is null or v_repetitions not between 1 and 500 then
    raise exception 'Push-up count must be between 1 and 500';
  end if;
  if v_duration is null or v_duration < 1 or v_duration > 180 then
    raise exception 'Session duration must be between 1 and 180 minutes';
  end if;
  -- Phase 9.4c.8: retry of an existing reservation after the 3-hour window (e.g. after an EXP maintenance phase). Only the
  -- original reservation is returned: same owner, request key (= source key) and exactly the originally confirmed set
  -- (time, push-ups, duration). Nothing is re-dated, no new activity or attempt is written; finalize_activity_award books a
  -- pending attempt once. Every other late call is refused below exactly as before.
  if v_date is not null and abs(extract(epoch from (now() - v_date))) > 10800 then
    select * into v_attempt from public.activity_award_attempts
      where user_id = p_user_id and request_key = p_request_key;
    if found then
      select * into v_activity from public.activities where id = v_attempt.activity_id and user_id = p_user_id;
      if not found or v_activity.source is distinct from 'nose_counter'
        or v_source_key is distinct from p_request_key::text
        or v_activity.source_key is distinct from v_source_key
        or v_activity.request_key is distinct from p_request_key
        or v_activity.activity_date is distinct from v_date
        or v_activity.activity_type is distinct from v_type
        or v_activity.repetitions is distinct from v_repetitions
        or v_activity.duration_minutes is distinct from round(v_duration,2)
        or v_attempt.metric_amount is distinct from v_repetitions::numeric(12,3) then
        raise exception 'Nose Counter retry does not match the originally confirmed set' using errcode = 'MP422';
      end if;
      return jsonb_build_object('duplicate',true,'attempt_id',v_attempt.id,
        'activity_id',v_attempt.activity_id,'status',v_attempt.status,
        'xp',v_attempt.result_xp,'daily_metric_before',v_attempt.daily_metric_before,
        'activity',to_jsonb(v_activity));
    end if;
  end if;
  if v_date is null or abs(extract(epoch from (now() - v_date))) > 10800 then
    raise exception 'Nose Counter session time must be within the last three hours';
  end if;
  if v_source_key is null or v_source_key <> p_request_key::text then
    raise exception 'Nose Counter source and idempotency keys must match';
  end if;

  select * into v_attempt from public.activity_award_attempts
    where user_id=p_user_id and request_key=p_request_key;
  if found then
    select * into v_activity from public.activities where id=v_attempt.activity_id;
    return jsonb_build_object('duplicate',true,'attempt_id',v_attempt.id,
      'activity_id',v_attempt.activity_id,'status',v_attempt.status,
      'xp',v_attempt.result_xp,'daily_metric_before',v_attempt.daily_metric_before,
      'activity',to_jsonb(v_activity));
  end if;

  select timezone into v_timezone from public.profiles where id=p_user_id;
  if v_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=v_timezone) then
    v_timezone := 'UTC';
  end if;
  v_local_date := (v_date at time zone v_timezone)::date;

  -- Same-user same-day push-up sessions serialize before source-key checks and cap aggregation.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text || ':' || v_local_date::text || ':pushups',0)
  );
  select id into v_activity_id from public.activities
    where user_id=p_user_id and source='nose_counter' and source_key=v_source_key;
  if found then
    select * into v_activity from public.activities where id=v_activity_id;
    select * into v_attempt from public.activity_award_attempts where activity_id=v_activity_id;
    return jsonb_build_object('duplicate',true,'attempt_id',v_attempt.id,
      'activity_id',v_activity_id,'status',coalesce(v_attempt.status,v_activity.validation_status),
      'xp',coalesce(v_attempt.result_xp,0),'activity',to_jsonb(v_activity));
  end if;

  select coalesce(sum(metric_amount),0) into v_daily_before
    from public.activity_award_attempts
    where user_id=p_user_id and local_date=v_local_date and activity_type=v_type
      and metric_type='repetitions' and counts_toward_cap and status in ('pending','awarded');
  select id into v_season_id from public.seasons
    where starts_at <= now() and now() < ends_at order by starts_at desc limit 1;

  insert into public.activities(
    user_id,activity_type,duration,duration_minutes,activity_date,source,source_key,
    notes,metadata,validation_status,validation_method,request_key,repetitions
  ) values (
    p_user_id,v_type,greatest(1,ceil(v_duration)::integer),round(v_duration,2),v_date,
    'nose_counter',v_source_key,left(nullif(p_activity ->> 'notes',''),500),
    jsonb_build_object('nose_counter_confirmed',true,'self_reported',true),
    'user_confirmed','nose_touch_self_report',p_request_key,v_repetitions
  ) on conflict do nothing returning id into v_activity_id;

  if v_activity_id is null then
    select * into v_activity from public.activities
      where user_id=p_user_id and (request_key=p_request_key
        or (source='nose_counter' and source_key=v_source_key));
    if not found then raise exception 'Nose Counter activity could not be reserved safely'; end if;
    select * into v_attempt from public.activity_award_attempts where activity_id=v_activity.id;
    return jsonb_build_object('duplicate',true,'attempt_id',v_attempt.id,
      'activity_id',v_activity.id,'status',coalesce(v_attempt.status,v_activity.validation_status),
      'xp',coalesce(v_attempt.result_xp,0),'activity',to_jsonb(v_activity));
  end if;

  select * into v_activity from public.activities where id=v_activity_id;
  insert into public.activity_award_attempts(
    user_id,activity_id,request_key,activity_type,metric_type,local_date,
    metric_amount,daily_metric_before,counts_toward_cap,season_id,status,result_metadata
  ) values (
    p_user_id,v_activity_id,p_request_key,v_type,'repetitions',v_local_date,
    v_repetitions,v_daily_before,true,v_season_id,'pending',
    jsonb_build_object('validation_method','nose_touch_self_report','self_reported',true)
  ) returning * into v_attempt;

  return jsonb_build_object(
    'duplicate',false,'attempt_id',v_attempt.id,'activity_id',v_activity_id,
    'status','pending','xp',0,'daily_metric_before',v_daily_before,
    'activity',to_jsonb(v_activity)
  );
end;
$$;

revoke all on function public.reserve_nose_counter_award(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_nose_counter_award(uuid,uuid,jsonb) to service_role;
-- 4. Read-only evidence for the rollout gates (G2: no unresolved open reservation, G3: safe maintenance state without
--    running reservations or finalizations). Aggregates only; owner-only. "handling" says how an open reservation can be
--    resolved: calendar_shift_review (held, Product-Owner decision; checked first, for every source), retry (the app's retry
--    finishes it while draining), retry_after_window (camera / Nose Counter recovery of section 3), garmin_requires_exp_switch (a Garmin booking needs
--    the Garmin EXP switches, which gate G1 keeps off: Product-Owner decision). Any open reservation blocks the migration.
create or replace function public.exp_award_maintenance_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_state public.exp_award_maintenance%rowtype;
  v_open bigint;
  v_ledger_open bigint := 0;
  v_writers bigint;
  v_by jsonb;
  v_tables oid[];
begin
  select * into v_state from public.exp_award_maintenance m where m.id;
  select count(*) into v_open from public.activity_award_attempts where status = 'pending';
  if pg_catalog.to_regclass('public.garmin_activity_award_ledger') is not null then
    execute 'select count(*) from public.garmin_activity_award_ledger where status = ''pending''' into v_ledger_open;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('source', x.source, 'handling', x.handling, 'count', x.n)
           order by x.source, x.handling), '[]'::jsonb) into v_by
    from (select a.source,
                 case when public.exp_award_attempt_calendar_shifted(aa.id) then 'calendar_shift_review'
                      when a.source = 'garmin' then 'garmin_requires_exp_switch'
                      when a.source = 'camera' and abs(extract(epoch from (now() - a.activity_date))) > 900
                        then 'retry_after_window'
                      when a.source = 'nose_counter' and abs(extract(epoch from (now() - a.activity_date))) > 10800
                        then 'retry_after_window'
                      else 'retry' end as handling,
                 count(*) as n
            from public.activity_award_attempts aa
            join public.activities a on a.id = aa.activity_id
           where aa.status = 'pending'
           group by 1, 2) x;
  v_tables := array_remove(array[pg_catalog.to_regclass('public.activity_award_attempts')::oid,
    pg_catalog.to_regclass('public.experience_transactions')::oid,
    pg_catalog.to_regclass('public.garmin_activity_award_ledger')::oid], null);
  -- Other sessions that hold a write or row lock on a booking table (plain reads excluded).
  select count(distinct l.pid) into v_writers from pg_catalog.pg_locks l
   where l.pid <> pg_catalog.pg_backend_pid() and l.granted and l.locktype = 'relation'
     and l.relation = any(v_tables) and l.mode <> 'AccessShareLock';
  return jsonb_build_object(
    'state', coalesce(v_state.state, 'missing'),
    'changed_at', v_state.changed_at,
    'open_reservations', v_open,
    'open_garmin_ledger_reservations', v_ledger_open,
    'open_reservations_by_handling', v_by,
    'other_sessions_writing_booking_tables', v_writers,
    'timezone_migration_applied', exists (select 1 from pg_catalog.pg_trigger t
      where t.tgname = 'profiles_pin_zurich_timezone' and t.tgrelid = 'public.profiles'::regclass),
    'safe_for_timezone_migration', coalesce(v_state.state = 'frozen', false) and v_open = 0 and v_ledger_open = 0
      and v_writers = 0);
end;
$$;
revoke all on function public.exp_award_maintenance_status() from public, anon, authenticated, service_role;
revoke all on function public.set_exp_award_maintenance(text, text) from public, anon, authenticated, service_role;

commit;
