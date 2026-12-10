\set ON_ERROR_STOP on
-- Phase 6.18: database safety of the automatic PEKI adaptation (migration
-- 20261210120000_peki_adaptation_safety.sql). Runs on the disposable CI database
-- after peki-adaptive-read-path-assertions.sql has created the production-like
-- activities / garmin_activity_imports shapes and grants. Synthetic data only.

CREATE FUNCTION pg_temp.plan_state(p_workouts jsonb, p_created text DEFAULT '2026-10-01T00:00:00Z') RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_build_object('schemaVersion',1,'history','[]'::jsonb,'plan',jsonb_build_object(
    'engineVersion','1.1','createdAt',p_created,
    'profile',jsonb_build_object('eventName','Synthetic','eventDate',(current_date + 60)::text,'automaticAdaptationEnabled',true),
    'adjustments','[]'::jsonb,
    'weeks',jsonb_build_array(jsonb_build_object(
      'number',1,'startsOn',(current_date - 3)::text,'endsOn',(current_date + 10)::text,'phase','base','plannedKm',
      (SELECT coalesce(sum((w->>'distanceKm')::numeric),0) FROM jsonb_array_elements(p_workouts) w),
      'objective','Base','workouts',p_workouts))))
$$;
CREATE FUNCTION pg_temp.workout(p_id text, p_offset integer) RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_build_object('id',p_id,'date',(current_date + p_offset)::text,'week',1,'kind','quality','title','Synthetic',
    'distanceKm',8,'durationMinutes',40,'structure','Intervals','effort','Hard','purpose','Training','status','planned')
$$;
-- 8 km/40 min → 6.8 km/34 min easy for workout p_index; valid for reduce_effort and hold_for_pain.
CREATE FUNCTION pg_temp.request(p_uid uuid, p_index integer, p_key text, p_action text DEFAULT 'reduce_effort',
  p_basis jsonb DEFAULT NULL, OUT state jsonb, OUT updated timestamptz, OUT next_state jsonb, OUT event jsonb)
LANGUAGE plpgsql AS $$
DECLARE v_old jsonb; v_new jsonb;
BEGIN
  SELECT s.state, s.updated_at INTO state, updated FROM public.peki_coach_state s WHERE s.user_id = p_uid;
  v_old := state #> ARRAY['plan','weeks','0','workouts',p_index::text];
  v_new := v_old || jsonb_build_object('distanceKm',6.8,'durationMinutes',34,'effort','Easy');
  next_state := jsonb_set(state, ARRAY['plan','weeks','0','workouts',p_index::text], v_new, false);
  next_state := jsonb_set(next_state,'{plan,weeks,0,plannedKm}', to_jsonb((state #>> '{plan,weeks,0,plannedKm}')::numeric - 1.2),false);
  next_state := jsonb_set(next_state,'{plan,adjustments}',
    (state #> '{plan,adjustments}') || jsonb_build_array(jsonb_build_object('id',p_key,'createdAt',now(),'reason','synthetic','change','{}')),false);
  event := jsonb_build_object(
    'idempotencyKey',p_key,'ruleVersion','6.10.9.2','trigger','workout_feedback','action',p_action,
    'targetWorkoutId',v_old->>'id','reasonKey','synthetic safety','confidence','moderate',
    'before',jsonb_build_object('date',v_old->>'date','distanceKm',8,'durationMinutes',40,'effort','Hard'),
    'after',jsonb_build_object('date',v_new->>'date','distanceKm',6.8,'durationMinutes',34,'effort','Easy'),
    'dataBasisKeys',jsonb_build_array('synthetic'),'heuristicKeys',jsonb_build_array('synthetic'),
    'evidenceClaimIds','[]'::jsonb,'basePlanFingerprint','synthetic',
    'activityBasis',coalesce(p_basis, jsonb_build_object('since',(now() - interval '58 days')::text,
      'fingerprint',public.peki_activity_basis_fingerprint(p_uid, now() - interval '58 days'))));
END $$;
CREATE FUNCTION pg_temp.apply(p_uid uuid, r record) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.peki_apply_adaptation(p_uid, r.state, r.updated, r.event->>'idempotencyKey', r.next_state, r.event);
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_actual jsonb, p_status text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_actual->>'status' IS DISTINCT FROM p_status THEN
    RAISE EXCEPTION '%: expected status %, got %', p_label, p_status, p_actual;
  END IF;
END $$;
CREATE FUNCTION pg_temp.events(p_uid uuid) RETURNS bigint LANGUAGE sql AS $$
  SELECT count(*) FROM public.peki_adaptation_events WHERE user_id = p_uid
$$;

-- 0. Function security: SECURITY DEFINER, fixed search_path, service_role only.
DO $$
DECLARE v_fn regprocedure := 'public.peki_activity_basis_fingerprint(uuid,timestamp with time zone)'::regprocedure;
BEGIN
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_fn)
     OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid = v_fn) THEN
    RAISE EXCEPTION 'fingerprint function must be SECURITY DEFINER with an empty search_path';
  END IF;
  IF has_function_privilege('anon', v_fn, 'EXECUTE') OR has_function_privilege('authenticated', v_fn, 'EXECUTE')
     OR has_function_privilege('public', v_fn, 'EXECUTE') OR NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'fingerprint function EXECUTE must be service_role only';
  END IF;
  IF has_function_privilege('anon', 'public.peki_apply_adaptation(uuid,jsonb,timestamp with time zone,text,jsonb,jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.peki_apply_adaptation(uuid,jsonb,timestamp with time zone,text,jsonb,jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.peki_apply_adaptation(uuid,jsonb,timestamp with time zone,text,jsonb,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'apply grants changed';
  END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'peki_apply_adaptation') <> 1 THEN
    RAISE EXCEPTION 'exactly one peki_apply_adaptation overload must exist (no bypass path)';
  END IF;
  -- Even with EXECUTE (superuser here), a caller without the server role claim is refused.
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  BEGIN
    PERFORM public.peki_activity_basis_fingerprint(gen_random_uuid(), now() - interval '1 day');
    RAISE EXCEPTION 'fingerprint without server role was not refused' USING errcode = 'P0001';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SELECT set_config('request.jwt.claim.sub', 'aabbccdd-0000-4000-8000-0000000000d1', false);
SET ROLE authenticated;
DO $$
BEGIN
  PERFORM public.peki_activity_basis_fingerprint('aabbccdd-0000-4000-8000-0000000000d1', now() - interval '1 day');
  RAISE EXCEPTION 'authenticated could call the fingerprint function' USING errcode = 'P0001';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', false);

-- 1. Revert protection.
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000d1';
  v_result jsonb;
  v_first uuid;
  r record;
BEGIN
  INSERT INTO auth.users(id) VALUES (v_uid);
  INSERT INTO public.peki_coach_state(user_id,state)
  VALUES (v_uid, pg_temp.plan_state(jsonb_build_array(pg_temp.workout('a', 3), pg_temp.workout('b', 5), pg_temp.workout('c', 7))));
  PERFORM set_config('request.jwt.claim.role','service_role',true);

  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:revert:0000000000000001');
  v_result := pg_temp.apply(v_uid, r);
  PERFORM pg_temp.expect('first apply', v_result, 'applied');
  v_first := (v_result->>'eventId')::uuid;
  PERFORM pg_temp.expect('undo', public.peki_revert_adaptation(v_uid, v_first), 'reverted');

  -- original key → duplicate; changed key → reverted_by_user; repeated trigger → reverted_by_user
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:revert:0000000000000001');
  PERFORM pg_temp.expect('original key', pg_temp.apply(v_uid, r), 'duplicate');
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:revert:0000000000000002');
  PERFORM pg_temp.expect('changed key', pg_temp.apply(v_uid, r), 'reverted_by_user');
  PERFORM pg_temp.expect('changed key again', pg_temp.apply(v_uid, r), 'reverted_by_user');
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:revert:0000000000000003');
  PERFORM pg_temp.expect('third key', pg_temp.apply(v_uid, r), 'reverted_by_user');
  IF pg_temp.events(v_uid) <> 1 OR (SELECT state #>> '{plan,weeks,0,workouts,0,distanceKm}' FROM public.peki_coach_state WHERE user_id = v_uid) <> '8' THEN
    RAISE EXCEPTION 'undone adaptation was written again';
  END IF;

  -- not blocked: another action on the same workout, the same action on another workout
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:revert:0000000000000004', 'hold_for_pain');
  PERFORM pg_temp.expect('other action, same workout', pg_temp.apply(v_uid, r), 'applied');
  SELECT * INTO r FROM pg_temp.request(v_uid, 1, 'peki-adapt:safety:revert:0000000000000005');
  PERFORM pg_temp.expect('same action, other workout', pg_temp.apply(v_uid, r), 'applied');
  -- the existing 14-day cooldown is unchanged for adaptations that were not undone
  SELECT * INTO r FROM pg_temp.request(v_uid, 1, 'peki-adapt:safety:revert:0000000000000006');
  PERFORM pg_temp.expect('cooldown unchanged', pg_temp.apply(v_uid, r), 'cooldown');

  -- a newly confirmed plan (new createdAt) is a new plan: the same workout id may be adapted again
  UPDATE public.peki_coach_state
     SET state = pg_temp.plan_state(jsonb_build_array(pg_temp.workout('a', 3)), '2026-12-10T08:00:00Z')
   WHERE user_id = v_uid;
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:revert:0000000000000007');
  PERFORM pg_temp.expect('new plan, same workout id', pg_temp.apply(v_uid, r), 'applied');
END $$;

-- 2. Activity basis.
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000d2';
  v_other uuid := 'aabbccdd-0000-4000-8000-0000000000d3';
  v_fp text;
  v_failed boolean;
  r record;
BEGIN
  INSERT INTO auth.users(id) VALUES (v_uid), (v_other);
  INSERT INTO public.peki_coach_state(user_id,state)
  VALUES (v_uid, pg_temp.plan_state(jsonb_build_array(pg_temp.workout('a', 3), pg_temp.workout('b', 4), pg_temp.workout('c', 5),
    pg_temp.workout('d', 6), pg_temp.workout('e', 7), pg_temp.workout('f', 8), pg_temp.workout('g', 9))));
  INSERT INTO public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km,source,source_key,metadata)
  VALUES ('d2d2d2d2-0000-4000-8000-000000000001', v_uid, 'running', 'verified', now() - interval '3 days', 40, 7.5, 'manual', null, '{}'),
         ('d2d2d2d2-0000-4000-8000-000000000002', v_uid, 'running', 'verified', now() - interval '90 days', 40, 7.5, 'manual', null, '{}'),
         ('d3d3d3d3-0000-4000-8000-000000000001', v_other, 'running', 'verified', now() - interval '2 days', 30, 5, 'manual', null, '{}');
  INSERT INTO public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality)
  VALUES (v_uid, 'safety-g1', 'running', now() - interval '4 days', 2400, 6000, 'complete');
  PERFORM set_config('request.jwt.claim.role','service_role',true);

  -- deterministic, versioned hash
  v_fp := public.peki_activity_basis_fingerprint(v_uid, now() - interval '58 days');
  IF v_fp NOT LIKE 'v1:%' OR length(v_fp) <> 67 OR v_fp IS DISTINCT FROM public.peki_activity_basis_fingerprint(v_uid, now() - interval '58 days') THEN
    RAISE EXCEPTION 'fingerprint is not a stable v1 hash: %', v_fp;
  END IF;

  -- an older caller without activityBasis is refused outright
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:basis:00000000000000001');
  v_failed := false;
  BEGIN PERFORM public.peki_apply_adaptation(v_uid, r.state, r.updated, r.event->>'idempotencyKey', r.next_state, r.event - 'activityBasis');
  EXCEPTION WHEN SQLSTATE '22023' THEN v_failed := true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'event without activityBasis was accepted'; END IF;
  -- malformed or out-of-range window start
  FOREACH v_fp IN ARRAY ARRAY['not-a-time', (now() + interval '1 day')::text, (now() - interval '200 days')::text] LOOP
    v_failed := false;
    BEGIN PERFORM public.peki_apply_adaptation(v_uid, r.state, r.updated, r.event->>'idempotencyKey', r.next_state,
      jsonb_set(r.event, '{activityBasis,since}', to_jsonb(v_fp)));
    EXCEPTION WHEN SQLSTATE '22023' THEN v_failed := true; END;
    IF NOT v_failed THEN RAISE EXCEPTION 'invalid activity window % was accepted', v_fp; END IF;
  END LOOP;

  -- a wrong fingerprint → stale, nothing written
  PERFORM pg_temp.expect('wrong fingerprint', public.peki_apply_adaptation(v_uid, r.state, r.updated, r.event->>'idempotencyKey', r.next_state,
    jsonb_set(r.event, '{activityBasis,fingerprint}', '"v1:0000000000000000000000000000000000000000000000000000000000000000"')), 'stale');

  -- relevant changes after the fingerprint was taken → stale (each restores afterwards)
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:basis:00000000000000002');
  INSERT INTO public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km)
  VALUES ('d2d2d2d2-0000-4000-8000-000000000003', v_uid, 'running', 'verified', now() - interval '1 hour', 50, 10);
  PERFORM pg_temp.expect('new activity', pg_temp.apply(v_uid, r), 'stale');
  DELETE FROM public.activities WHERE id = 'd2d2d2d2-0000-4000-8000-000000000003';

  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:basis:00000000000000003');
  UPDATE public.activities SET distance_km = 9.5 WHERE id = 'd2d2d2d2-0000-4000-8000-000000000001';
  PERFORM pg_temp.expect('edited distance', pg_temp.apply(v_uid, r), 'stale');
  UPDATE public.activities SET distance_km = 7.5 WHERE id = 'd2d2d2d2-0000-4000-8000-000000000001';

  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:basis:00000000000000004');
  UPDATE public.activities SET validation_status = 'rejected' WHERE id = 'd2d2d2d2-0000-4000-8000-000000000001';
  PERFORM pg_temp.expect('changed validation', pg_temp.apply(v_uid, r), 'stale');
  UPDATE public.activities SET validation_status = 'verified' WHERE id = 'd2d2d2d2-0000-4000-8000-000000000001';

  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:basis:00000000000000005');
  DELETE FROM public.activities WHERE id = 'd2d2d2d2-0000-4000-8000-000000000001';
  PERFORM pg_temp.expect('deleted activity', pg_temp.apply(v_uid, r), 'stale');
  INSERT INTO public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km,source,source_key,metadata)
  SELECT 'd2d2d2d2-0000-4000-8000-000000000001', v_uid, 'running', 'verified', now() - interval '3 days', 40, 7.5, 'manual', null, '{}';

  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:basis:00000000000000006');
  INSERT INTO public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality)
  VALUES (v_uid, 'safety-g2', 'running', now() - interval '2 hours', 3600, 12000, 'complete');
  PERFORM pg_temp.expect('new Garmin import', pg_temp.apply(v_uid, r), 'stale');
  DELETE FROM public.garmin_activity_imports WHERE user_id = v_uid AND provider_activity_id = 'safety-g2';

  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:basis:00000000000000007');
  UPDATE public.garmin_activity_imports SET linked_activity_id = 'd2d2d2d2-0000-4000-8000-000000000001' WHERE user_id = v_uid AND provider_activity_id = 'safety-g1';
  PERFORM pg_temp.expect('changed Garmin link', pg_temp.apply(v_uid, r), 'stale');
  UPDATE public.garmin_activity_imports SET linked_activity_id = null WHERE user_id = v_uid AND provider_activity_id = 'safety-g1';

  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:basis:00000000000000008');
  UPDATE public.garmin_activity_imports SET possible_duplicate_count = 1 WHERE user_id = v_uid AND provider_activity_id = 'safety-g1';
  PERFORM pg_temp.expect('Garmin duplicate flag', pg_temp.apply(v_uid, r), 'stale');
  UPDATE public.garmin_activity_imports SET possible_duplicate_count = 0 WHERE user_id = v_uid AND provider_activity_id = 'safety-g1';
  IF pg_temp.events(v_uid) <> 0 THEN RAISE EXCEPTION 'a stale request wrote an audit row'; END IF;

  -- irrelevant changes do not block: outside the window, other users, unread columns
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:basis:00000000000000009');
  UPDATE public.activities SET distance_km = 21 WHERE id = 'd2d2d2d2-0000-4000-8000-000000000002';           -- 90 days old
  UPDATE public.activities SET distance_km = 42 WHERE id = 'd3d3d3d3-0000-4000-8000-000000000001';           -- other user
  INSERT INTO public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km)
  VALUES ('d3d3d3d3-0000-4000-8000-000000000002', v_other, 'running', 'verified', now() - interval '1 hour', 30, 5);
  PERFORM pg_temp.expect('irrelevant changes', pg_temp.apply(v_uid, r), 'applied');
  IF pg_temp.events(v_uid) <> 1 THEN RAISE EXCEPTION 'expected one audit row after the irrelevant changes'; END IF;
END $$;

-- 3. Existing rows from before the migration (written by earlier fixtures with the old
--    function) remain readable and keep their meaning; the migration changed no data.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.peki_adaptation_events WHERE before_state IS NULL OR applied_state IS NULL) THEN
    RAISE EXCEPTION 'audit rows lost their snapshots';
  END IF;
END $$;

SELECT 'PEKI adaptation safety assertions passed' AS result;
