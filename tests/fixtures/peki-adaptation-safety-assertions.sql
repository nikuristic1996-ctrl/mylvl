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
      'fingerprint',(public.peki_read_activity_basis(p_uid, now() - interval '58 days')->>'fingerprint'))));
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
-- An explicit plan replacement as the app performs it: the current plan is archived at the
-- end of the history and the fresh plan becomes current.
CREATE FUNCTION pg_temp.replace_plan(p_uid uuid, p_new jsonb) RETURNS void LANGUAGE sql AS $$
  UPDATE public.peki_coach_state
     SET state = jsonb_set(p_new, '{history}', coalesce(state->'history','[]'::jsonb) || jsonb_build_array(state->'plan'))
   WHERE user_id = p_uid
$$;
CREATE FUNCTION pg_temp.events(p_uid uuid) RETURNS bigint LANGUAGE sql AS $$
  SELECT count(*) FROM public.peki_adaptation_events WHERE user_id = p_uid
$$;

-- 0. Function security: trusted owner, SECURITY settings, fixed search_path and grants.
DO $$
DECLARE
  v_read regprocedure := 'public.peki_read_activity_basis(uuid,timestamp with time zone)'::regprocedure;
  v_apply regprocedure := 'public.peki_apply_adaptation(uuid,jsonb,timestamp with time zone,text,jsonb,jsonb)'::regprocedure;
  v_owner name := (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'public.peki_coach_state'::regclass);
BEGIN
  -- Both functions belong to the role that owns the PEKI and activity tables (postgres),
  -- never to an API role.
  IF (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid = v_read) IS DISTINCT FROM 'postgres'
     OR (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid = v_apply) IS DISTINCT FROM 'postgres'
     OR v_owner IS DISTINCT FROM 'postgres'
     OR (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'public.activities'::regclass) IS DISTINCT FROM 'postgres'
     OR (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'public.garmin_activity_imports'::regclass) IS DISTINCT FROM 'postgres' THEN
    RAISE EXCEPTION 'functions and tables must be owned by postgres';
  END IF;
  -- The apply step stays SECURITY DEFINER; the read is SECURITY INVOKER (RLS decides),
  -- both with an empty search_path; the read also pins its time zone for a stable hash.
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_apply)
     OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid = v_apply) THEN
    RAISE EXCEPTION 'apply must stay SECURITY DEFINER with an empty search_path';
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid = v_read)
     OR NOT (SELECT proconfig @> ARRAY['search_path=""','TimeZone=UTC'] FROM pg_proc WHERE oid = v_read)
     OR (SELECT provolatile FROM pg_proc WHERE oid = v_read) <> 's' THEN
    RAISE EXCEPTION 'read must be STABLE SECURITY INVOKER with empty search_path and UTC: %', (SELECT proconfig FROM pg_proc WHERE oid = v_read);
  END IF;
  IF has_function_privilege('anon', v_read, 'EXECUTE') OR has_function_privilege('public', v_read, 'EXECUTE')
     OR has_function_privilege('service_role', v_read, 'EXECUTE') OR NOT has_function_privilege('authenticated', v_read, 'EXECUTE') THEN
    RAISE EXCEPTION 'read EXECUTE must be authenticated only';
  END IF;
  IF has_function_privilege('anon', v_apply, 'EXECUTE') OR has_function_privilege('authenticated', v_apply, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_apply, 'EXECUTE') THEN
    RAISE EXCEPTION 'apply grants changed';
  END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname IN ('peki_apply_adaptation','peki_read_activity_basis')) <> 2
     OR EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'peki_activity_basis_fingerprint') THEN
    RAISE EXCEPTION 'exactly one overload each; no separate fingerprint function (no bypass path)';
  END IF;
  -- The production-like grants of the read-path fixture are unchanged: the service role
  -- still cannot read activities, the API roles cannot write them.
  IF has_table_privilege('service_role', 'public.activities', 'SELECT')
     OR has_table_privilege('authenticated', 'public.activities', 'INSERT')
     OR has_table_privilege('authenticated', 'public.garmin_activity_imports', 'UPDATE') THEN
    RAISE EXCEPTION 'table grants changed';
  END IF;
END $$;

-- 0b. User isolation of the read: own rows only, foreign ids refused, anon and service role denied.
INSERT INTO auth.users(id) VALUES ('aabbccdd-0000-4000-8000-0000000000d4'), ('aabbccdd-0000-4000-8000-0000000000d5');
INSERT INTO public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km)
VALUES ('d4d4d4d4-0000-4000-8000-000000000001','aabbccdd-0000-4000-8000-0000000000d4','running','verified',now()-interval '2 days',40,7),
       ('d5d5d5d5-0000-4000-8000-000000000001','aabbccdd-0000-4000-8000-0000000000d5','running','verified',now()-interval '2 days',40,7);
INSERT INTO public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality)
VALUES ('aabbccdd-0000-4000-8000-0000000000d4','iso-g1','running',now()-interval '3 days',2400,6000,'complete'),
       ('aabbccdd-0000-4000-8000-0000000000d5','iso-g2','running',now()-interval '3 days',2400,6000,'complete');
CREATE TEMP TABLE read_as_user(result jsonb);
GRANT ALL ON read_as_user TO authenticated;
SELECT set_config('request.jwt.claim.sub', 'aabbccdd-0000-4000-8000-0000000000d4', false);
SET ROLE authenticated;
INSERT INTO read_as_user SELECT public.peki_read_activity_basis('aabbccdd-0000-4000-8000-0000000000d4', now() - interval '58 days');
DO $$
BEGIN
  PERFORM public.peki_read_activity_basis('aabbccdd-0000-4000-8000-0000000000d5', now() - interval '58 days');
  RAISE EXCEPTION 'a foreign user id was accepted' USING errcode = 'P0001';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', false);
DO $$
DECLARE r jsonb := (SELECT result FROM read_as_user);
BEGIN
  IF jsonb_array_length(r->'activities') <> 1 OR r #>> '{activities,0,id}' <> 'd4d4d4d4-0000-4000-8000-000000000001'
     OR jsonb_array_length(r->'imports') <> 1 OR r #>> '{imports,0,provider_activity_id}' <> 'iso-g1' THEN
    RAISE EXCEPTION 'read did not return exactly the caller''s own rows: %', r;
  END IF;
  -- The fingerprint describes exactly the rows delivered with it (same statement).
  IF r->>'fingerprint' IS DISTINCT FROM 'v2:' || encode(sha256(convert_to((r->'activities')::text || '#' || (r->'imports')::text, 'UTF8')), 'hex') THEN
    RAISE EXCEPTION 'fingerprint is not the hash of the delivered rows';
  END IF;
  -- RLS run as the user and the owner run inside apply see the same rows: same fingerprint.
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  IF r->>'fingerprint' IS DISTINCT FROM public.peki_read_activity_basis('aabbccdd-0000-4000-8000-0000000000d4', (r->>'since')::timestamptz)->>'fingerprint' THEN
    RAISE EXCEPTION 'user read and server recomputation differ';
  END IF;
END $$;
SET ROLE anon;
DO $$
BEGIN
  PERFORM public.peki_read_activity_basis('aabbccdd-0000-4000-8000-0000000000d4', now() - interval '1 day');
  RAISE EXCEPTION 'anon could read the activity basis' USING errcode = 'P0001';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET ROLE;
SET ROLE service_role;
DO $$
BEGIN
  PERFORM public.peki_read_activity_basis('aabbccdd-0000-4000-8000-0000000000d4', now() - interval '1 day');
  RAISE EXCEPTION 'service_role could read activities through the basis function' USING errcode = 'P0001';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET ROLE;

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

  -- an explicitly replaced plan (legacy identity: new createdAt) is a new plan: the same workout id may be adapted again
  PERFORM pg_temp.replace_plan(v_uid, pg_temp.plan_state(jsonb_build_array(pg_temp.workout('a', 3)), '2026-12-10T08:00:00Z'));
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
  v_fp := public.peki_read_activity_basis(v_uid, now() - interval '58 days')->>'fingerprint';
  IF v_fp NOT LIKE 'v2:%' OR length(v_fp) <> 67 OR v_fp IS DISTINCT FROM public.peki_read_activity_basis(v_uid, now() - interval '58 days')->>'fingerprint' THEN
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

-- 4. ABA (Codex P1): A → B → analysis of B → back to A → apply. The analysis receives B
--    together with B's fingerprint from one read; the database holds A again → stale.
--    B → C → B: the analysed data equals the current data again → applied (decision on current data).
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000d6';
  v_read jsonb;
  r record;
BEGIN
  INSERT INTO auth.users(id) VALUES (v_uid);
  INSERT INTO public.peki_coach_state(user_id,state)
  VALUES (v_uid, pg_temp.plan_state(jsonb_build_array(pg_temp.workout('a', 3), pg_temp.workout('b', 5))));
  INSERT INTO public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km)
  VALUES ('d6d6d6d6-0000-4000-8000-000000000001', v_uid, 'running', 'verified', now() - interval '2 days', 40, 7);   -- state A
  PERFORM set_config('request.jwt.claim.role','service_role',true);

  UPDATE public.activities SET distance_km = 14 WHERE id = 'd6d6d6d6-0000-4000-8000-000000000001';                 -- A → B
  v_read := public.peki_read_activity_basis(v_uid, now() - interval '58 days');                                     -- analysis reads B
  IF (v_read #>> '{activities,0,distance_km}')::numeric <> 14 THEN RAISE EXCEPTION 'analysis did not see B'; END IF;
  UPDATE public.activities SET distance_km = 7 WHERE id = 'd6d6d6d6-0000-4000-8000-000000000001';                  -- B → A
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:aba:000000000000000001', 'reduce_effort',
    jsonb_build_object('since', v_read->>'since', 'fingerprint', v_read->>'fingerprint'));
  PERFORM pg_temp.expect('ABA A→B→A', pg_temp.apply(v_uid, r), 'stale');
  IF pg_temp.events(v_uid) <> 0 THEN RAISE EXCEPTION 'ABA wrote an audit row'; END IF;
  -- repeated: the same request again is still refused
  PERFORM pg_temp.expect('ABA repeated', pg_temp.apply(v_uid, r), 'stale');

  UPDATE public.activities SET distance_km = 14 WHERE id = 'd6d6d6d6-0000-4000-8000-000000000001';                 -- A → B
  v_read := public.peki_read_activity_basis(v_uid, now() - interval '58 days');
  UPDATE public.activities SET distance_km = 21 WHERE id = 'd6d6d6d6-0000-4000-8000-000000000001';                 -- B → C
  UPDATE public.activities SET distance_km = 14 WHERE id = 'd6d6d6d6-0000-4000-8000-000000000001';                 -- C → B
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:aba:000000000000000002', 'reduce_effort',
    jsonb_build_object('since', v_read->>'since', 'fingerprint', v_read->>'fingerprint'));
  PERFORM pg_temp.expect('B→C→B (content equal to the analysed data)', pg_temp.apply(v_uid, r), 'applied');
END $$;

-- 5. The fingerprint does not depend on the caller's session time zone.
DO $$
DECLARE v_utc text; v_ny text; v_since timestamptz := now() - interval '58 days';
BEGIN
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  PERFORM set_config('TimeZone','UTC',true);
  v_utc := public.peki_read_activity_basis('aabbccdd-0000-4000-8000-0000000000d6', v_since)->>'fingerprint';
  PERFORM set_config('TimeZone','America/New_York',true);
  v_ny := public.peki_read_activity_basis('aabbccdd-0000-4000-8000-0000000000d6', v_since)->>'fingerprint';
  IF v_utc IS DISTINCT FROM v_ny THEN RAISE EXCEPTION 'fingerprint depends on the session time zone'; END IF;
END $$;

-- 6. Row limit (review 2, P3): 999 and 1000 rows are returned completely; 1001 and far larger
--    data sets are an explicit error for read and apply, never a silently cut history.
CREATE FUNCTION pg_temp.limit_case(p_uid uuid, p_table text, p_rows integer) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v jsonb;
BEGIN
  DELETE FROM public.activities WHERE user_id = p_uid;
  DELETE FROM public.garmin_activity_imports WHERE user_id = p_uid;
  IF p_table = 'activities' THEN
    INSERT INTO public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km)
    SELECT gen_random_uuid(), p_uid, 'walking', 'verified', now() - (n || ' minutes')::interval, 10, 1 FROM generate_series(1, p_rows) n;
  ELSE
    INSERT INTO public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality)
    SELECT p_uid, 'limit-' || n, 'walking', now() - (n || ' minutes')::interval, 600, 1000, 'complete' FROM generate_series(1, p_rows) n;
  END IF;
  BEGIN
    v := public.peki_read_activity_basis(p_uid, now() - interval '58 days');
  EXCEPTION WHEN SQLSTATE '54000' THEN RETURN 'limit_error';
  END;
  IF p_table = 'activities' THEN RETURN jsonb_array_length(v->'activities')::text; END IF;
  RETURN jsonb_array_length(v->'imports')::text;
END $$;
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000d7';
  v_table text;
  v_failed boolean;
  r record;
BEGIN
  INSERT INTO auth.users(id) VALUES (v_uid);
  INSERT INTO public.peki_coach_state(user_id,state) VALUES (v_uid, pg_temp.plan_state(jsonb_build_array(pg_temp.workout('a', 3))));
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  FOREACH v_table IN ARRAY ARRAY['activities','garmin_activity_imports'] LOOP
    IF pg_temp.limit_case(v_uid, v_table, 999) <> '999' THEN RAISE EXCEPTION '% 999 rows not complete', v_table; END IF;
    IF pg_temp.limit_case(v_uid, v_table, 1000) <> '1000' THEN RAISE EXCEPTION '% 1000 rows not complete', v_table; END IF;
    IF pg_temp.limit_case(v_uid, v_table, 1001) <> 'limit_error' THEN RAISE EXCEPTION '% 1001 rows not refused', v_table; END IF;
    IF pg_temp.limit_case(v_uid, v_table, 25000) <> 'limit_error' THEN RAISE EXCEPTION '% 25000 rows not refused', v_table; END IF;
  END LOOP;
  -- the apply step refuses as well (it recomputes with the same function), nothing is written
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:limit:00000000000000001',
    'reduce_effort', jsonb_build_object('since', (now() - interval '58 days')::text, 'fingerprint', 'v2:unknown-basis'));
  v_failed := false;
  BEGIN PERFORM pg_temp.apply(v_uid, r);
  EXCEPTION WHEN SQLSTATE '54000' THEN v_failed := true; END;
  IF NOT v_failed OR pg_temp.events(v_uid) <> 0 THEN RAISE EXCEPTION 'apply above the limit did not fail'; END IF;
  DELETE FROM public.garmin_activity_imports WHERE user_id = v_uid;
END $$;

-- 7. Plan identity (Codex P2): planId wins over createdAt; plans without planId keep createdAt.
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000d8';
  v_plan jsonb := pg_temp.plan_state(jsonb_build_array(pg_temp.workout('a', 3)), '2026-12-10T08:00:00Z');
  v_result jsonb;
  v_failed boolean;
  r record;
BEGIN
  INSERT INTO auth.users(id) VALUES (v_uid);
  INSERT INTO public.peki_coach_state(user_id,state) VALUES (v_uid, jsonb_set(v_plan, '{plan,planId}', '"11111111-1111-4111-8111-111111111111"'));
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:plan:0000000000000001');
  v_result := pg_temp.apply(v_uid, r);
  PERFORM pg_temp.expect('apply with planId', v_result, 'applied');
  IF (SELECT state #>> '{plan,planId}' FROM public.peki_coach_state WHERE user_id = v_uid) <> '11111111-1111-4111-8111-111111111111' THEN
    RAISE EXCEPTION 'adaptation changed planId';
  END IF;
  PERFORM pg_temp.expect('undo', public.peki_revert_adaptation(v_uid, (v_result->>'eventId')::uuid), 'reverted');
  -- editing an identity field is refused at the table, so the undo protection cannot be escaped
  v_failed := false;
  BEGIN
    UPDATE public.peki_coach_state SET state = jsonb_set(state, '{plan,createdAt}', '"2026-12-10T09:00:00Z"') WHERE user_id = v_uid;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_failed := true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'createdAt edit was accepted'; END IF;
  v_failed := false;
  BEGIN
    UPDATE public.peki_coach_state SET state = jsonb_set(state, '{plan,planId}', '"33333333-3333-4333-8333-333333333333"') WHERE user_id = v_uid;
  EXCEPTION WHEN SQLSTATE '22023' THEN v_failed := true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'planId edit was accepted'; END IF;
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:plan:0000000000000002');
  PERFORM pg_temp.expect('undo protection still holds', pg_temp.apply(v_uid, r), 'reverted_by_user');
  -- a different plan with an identical createdAt and the same workout id, created explicitly, is not confused with it
  PERFORM pg_temp.replace_plan(v_uid, jsonb_set(v_plan, '{plan,planId}', '"22222222-2222-4222-8222-222222222222"'));
  SELECT * INTO r FROM pg_temp.request(v_uid, 0, 'peki-adapt:safety:plan:0000000000000003');
  PERFORM pg_temp.expect('other planId, identical createdAt', pg_temp.apply(v_uid, r), 'applied');
END $$;

-- 8. Plan identity at the table (review 2, P2): planId and createdAt cannot change in a normal
--    save on ANY write path (save RPC, direct UPDATE and upsert under RLS, completion RPC,
--    server apply); they change only in an explicit plan replacement.
INSERT INTO auth.users(id) VALUES ('aabbccdd-0000-4000-8000-0000000000d9'), ('aabbccdd-0000-4000-8000-0000000000da');
INSERT INTO public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km)
VALUES ('d9d9d9d9-0000-4000-8000-000000000001','aabbccdd-0000-4000-8000-0000000000d9','running','verified',now()-interval '1 day',40,8);
INSERT INTO public.peki_coach_state(user_id,state) VALUES
  ('aabbccdd-0000-4000-8000-0000000000d9', jsonb_set(pg_temp.plan_state(jsonb_build_array(pg_temp.workout('a', 3), pg_temp.workout('b', 5)), '2026-12-10T07:00:00Z'),
     '{plan,planId}', '"44444444-4444-4444-8444-444444444444"')),
  ('aabbccdd-0000-4000-8000-0000000000da', pg_temp.plan_state(jsonb_build_array(pg_temp.workout('a', 3)), '2026-11-01T07:00:00Z'));
-- Runs one statement and returns 'ok' or its SQLSTATE.
CREATE FUNCTION pg_temp.try(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE;
END $$;
CREATE FUNCTION pg_temp.save(p_new jsonb, p_expected jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.try(format('SELECT public.peki_save_coach_state(%L::jsonb, %L::jsonb)', p_new, p_expected))
$$;
CREATE FUNCTION pg_temp.check(p_label text, p_actual text, p_expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_actual IS DISTINCT FROM p_expected THEN RAISE EXCEPTION '%: expected %, got %', p_label, p_expected, p_actual; END IF;
END $$;
-- A fresh plan for a replacement: old plan archived at the end of the history.
CREATE FUNCTION pg_temp.replacement(p_current jsonb, p_plan jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('schemaVersion',1,
    'history', coalesce(p_current->'history','[]'::jsonb) || jsonb_build_array(p_current->'plan'), 'plan', p_plan)
$$;
CREATE FUNCTION pg_temp.fresh_plan(p_id text, p_created text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT CASE WHEN p_id IS NULL THEN p ELSE jsonb_set(p, '{planId}', to_jsonb(p_id)) END
    FROM (SELECT pg_temp.plan_state(jsonb_build_array(pg_temp.workout('a', 3), pg_temp.workout('b', 6)), p_created)->'plan' AS p) s
$$;

SELECT set_config('request.jwt.claim.sub', 'aabbccdd-0000-4000-8000-0000000000d9', false);
SET ROLE authenticated;
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000d9';
  s jsonb := (SELECT state FROM public.peki_coach_state WHERE user_id = v_uid);
  v_new jsonb;
BEGIN
  -- a normal save keeps the identity and works
  v_new := jsonb_set(s, '{plan,profile,eventName}', '"Edited"');
  PERFORM pg_temp.check('normal save', pg_temp.save(v_new, s), 'ok');
  s := v_new;
  -- manipulated identity through the save RPC
  PERFORM pg_temp.check('save: planId changed', pg_temp.save(jsonb_set(s, '{plan,planId}', '"55555555-5555-4555-8555-555555555555"'), s), '22023');
  PERFORM pg_temp.check('save: createdAt changed', pg_temp.save(jsonb_set(s, '{plan,createdAt}', '"2026-12-10T07:00:01Z"'), s), '22023');
  PERFORM pg_temp.check('save: planId removed', pg_temp.save(s #- '{plan,planId}', s), '22023');
  PERFORM pg_temp.check('save: planId emptied', pg_temp.save(jsonb_set(s, '{plan,planId}', '""'), s), '22023');
  PERFORM pg_temp.check('save: plan removed', pg_temp.save(s - 'plan', s), '22023');
  -- manipulated identity bypassing the RPC
  PERFORM pg_temp.check('direct update', pg_temp.try(format(
    'UPDATE public.peki_coach_state SET state = jsonb_set(state, ''{plan,planId}'', ''"55555555-5555-4555-8555-555555555555"'') WHERE user_id = %L', v_uid)), '22023');
  PERFORM pg_temp.check('upsert', pg_temp.try(format(
    'INSERT INTO public.peki_coach_state(user_id, state) VALUES (%L, %L::jsonb) ON CONFLICT (user_id) DO UPDATE SET state = excluded.state',
    v_uid, jsonb_set(s, '{plan,createdAt}', '"2027-01-01T00:00:00Z"'))), '22023');
  -- not a valid replacement
  PERFORM pg_temp.check('replacement: old plan not archived',
    pg_temp.save(jsonb_set(s, '{plan}', pg_temp.fresh_plan('55555555-5555-4555-8555-555555555555', '2026-12-10T10:00:00Z')), s), '22023');
  PERFORM pg_temp.check('replacement: archived plan altered',
    pg_temp.save(jsonb_set(pg_temp.replacement(s, pg_temp.fresh_plan('55555555-5555-4555-8555-555555555555', '2026-12-10T10:00:00Z')),
      '{history,0,profile,eventName}', '"Other"'), s), '22023');
  PERFORM pg_temp.check('replacement: carries adjustments',
    pg_temp.save(pg_temp.replacement(s, jsonb_set(pg_temp.fresh_plan('55555555-5555-4555-8555-555555555555', '2026-12-10T10:00:00Z'),
      '{adjustments}', '[{"id":"x"}]')), s), '22023');
  PERFORM pg_temp.check('replacement: completed workout',
    pg_temp.save(pg_temp.replacement(s, jsonb_set(pg_temp.fresh_plan('55555555-5555-4555-8555-555555555555', '2026-12-10T10:00:00Z'),
      '{weeks,0,workouts,0,status}', '"completed"')), s), '22023');
  PERFORM pg_temp.check('replacement: linked workout',
    pg_temp.save(pg_temp.replacement(s, jsonb_set(pg_temp.fresh_plan('55555555-5555-4555-8555-555555555555', '2026-12-10T10:00:00Z'),
      '{weeks,0,workouts,0,linkedActivityId}', '"d9d9d9d9-0000-4000-8000-000000000001"')), s), '22023');
  PERFORM pg_temp.check('replacement: reused planId',
    pg_temp.save(pg_temp.replacement(s, pg_temp.fresh_plan('44444444-4444-4444-8444-444444444444', '2026-12-10T10:00:00Z')), s), '22023');
  PERFORM pg_temp.check('replacement: planId not a uuid',
    pg_temp.save(pg_temp.replacement(s, pg_temp.fresh_plan('not-a-uuid', '2026-12-10T10:00:00Z')), s), '22023');
  -- the completion RPC (security definer) changes only the workout and keeps working
  PERFORM pg_temp.check('complete linked workout', pg_temp.try(
    'SELECT public.peki_complete_linked_workout(''d9d9d9d9-0000-4000-8000-000000000001'', ''a'', ''{"rpe":5,"recovery":"normal","pain":"none"}''::jsonb)'), 'ok');
  s := (SELECT state FROM public.peki_coach_state WHERE user_id = v_uid);
  PERFORM pg_temp.check('completion keeps planId', s #>> '{plan,planId}', '44444444-4444-4444-8444-444444444444');
  PERFORM pg_temp.check('completion done', s #>> '{plan,weeks,0,workouts,0,status}', 'completed');
  -- an explicit replacement works and archives the previous plan
  PERFORM pg_temp.check('explicit replacement',
    pg_temp.save(pg_temp.replacement(s, pg_temp.fresh_plan('55555555-5555-4555-8555-555555555555', '2026-12-10T10:00:00Z')), s), 'ok');
  IF (SELECT state #> '{history,-1}' FROM public.peki_coach_state WHERE user_id = v_uid) IS DISTINCT FROM s->'plan'
     OR (SELECT state #>> '{plan,planId}' FROM public.peki_coach_state WHERE user_id = v_uid) <> '55555555-5555-4555-8555-555555555555' THEN
    RAISE EXCEPTION 'replacement did not archive the previous plan';
  END IF;
  -- a stale expected state is still rejected (identity untouched)
  PERFORM pg_temp.check('stale save', pg_temp.save(jsonb_set(s, '{plan,profile,eventName}', '"Late"'), s), '40001');
END $$;
SELECT set_config('request.jwt.claim.sub', 'aabbccdd-0000-4000-8000-0000000000da', false);
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000da';
  s jsonb := (SELECT state FROM public.peki_coach_state WHERE user_id = v_uid);
  v_new jsonb;
BEGIN
  -- plans saved before planId existed: normal saves keep working, identity stays createdAt
  v_new := jsonb_set(s, '{plan,profile,eventName}', '"Legacy edited"');
  PERFORM pg_temp.check('legacy normal save', pg_temp.save(v_new, s), 'ok');
  s := v_new;
  PERFORM pg_temp.check('legacy: planId added', pg_temp.save(jsonb_set(s, '{plan,planId}', '"66666666-6666-4666-8666-666666666666"'), s), '22023');
  PERFORM pg_temp.check('legacy: createdAt changed', pg_temp.save(jsonb_set(s, '{plan,createdAt}', '"2026-11-02T07:00:00Z"'), s), '22023');
  -- a replacement by the currently deployed app (no planId yet, new createdAt) stays possible
  PERFORM pg_temp.check('legacy replacement',
    pg_temp.save(pg_temp.replacement(s, pg_temp.fresh_plan(NULL, '2026-12-10T11:00:00Z')), s), 'ok');
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', false);
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000d9';
  r record;
  v_count bigint;
BEGIN
  -- the server apply cannot change planId either (validation and trigger), nothing is written
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  SELECT * INTO r FROM pg_temp.request(v_uid, 1, 'peki-adapt:safety:ident:00000000000000001');
  r.next_state := jsonb_set(r.next_state, '{plan,planId}', '"77777777-7777-4777-8777-777777777777"');
  v_count := pg_temp.events(v_uid);
  IF pg_temp.try(format('SELECT public.peki_apply_adaptation(%L, %L::jsonb, %L::timestamptz, %L, %L::jsonb, %L::jsonb)',
       v_uid, r.state, r.updated, r.event->>'idempotencyKey', r.next_state, r.event)) = 'ok'
     AND (SELECT state #>> '{plan,planId}' FROM public.peki_coach_state WHERE user_id = v_uid) <> '55555555-5555-4555-8555-555555555555' THEN
    RAISE EXCEPTION 'apply changed planId';
  END IF;
  IF (SELECT state #>> '{plan,planId}' FROM public.peki_coach_state WHERE user_id = v_uid) <> '55555555-5555-4555-8555-555555555555'
     OR pg_temp.events(v_uid) <> v_count THEN
    RAISE EXCEPTION 'apply with a changed planId wrote something';
  END IF;
  -- the trigger also binds the table owner and the server: a direct identity edit fails
  PERFORM pg_temp.check('owner direct update', pg_temp.try(format(
    'UPDATE public.peki_coach_state SET state = jsonb_set(state, ''{plan,createdAt}'', ''"2030-01-01T00:00:00Z"'') WHERE user_id = %L', v_uid)), '22023');
  -- trigger and trigger function: trusted owner, enabled, nobody may call the function
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.peki_coach_state'::regclass
                   AND t.tgname = 'peki_coach_state_guard_plan_identity' AND t.tgenabled = 'O' AND NOT t.tgisinternal) THEN
    RAISE EXCEPTION 'identity trigger missing or disabled';
  END IF;
  IF (SELECT pg_get_userbyid(p.proowner) FROM pg_proc p WHERE p.oid = 'public.peki_guard_plan_identity()'::regprocedure) <> 'postgres'
     OR has_function_privilege('anon', 'public.peki_guard_plan_identity()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.peki_guard_plan_identity()', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.peki_guard_plan_identity()', 'EXECUTE') THEN
    RAISE EXCEPTION 'identity trigger function owner or grants wrong';
  END IF;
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
