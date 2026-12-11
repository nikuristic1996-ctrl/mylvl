\set ON_ERROR_STOP on
-- Phase 6.17: technical acceptance of the PEKI automation database layer.
-- Synthetic users and plans only; runs against the disposable CI database after
-- the PEKI migrations, including Phase 6.18 (activity basis, revert protection).
-- Each scenario uses its own synthetic user.

CREATE FUNCTION pg_temp.plan_state(p_auto boolean, p_workouts jsonb, p_event_offset integer DEFAULT 60) RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_build_object('schemaVersion',1,'history','[]'::jsonb,'plan',jsonb_build_object(
    'engineVersion','1.1','createdAt','2026-10-01T00:00:00Z',
    'profile',jsonb_build_object('eventName','Synthetic','eventDate',(current_date + p_event_offset)::text,'automaticAdaptationEnabled',p_auto),
    'adjustments','[]'::jsonb,
    'weeks',jsonb_build_array(jsonb_build_object(
      'number',1,'startsOn',(current_date - 3)::text,'endsOn',(current_date + 10)::text,'phase','base','plannedKm',
      (SELECT coalesce(sum((w->>'distanceKm')::numeric),0) FROM jsonb_array_elements(p_workouts) w),
      'objective','Base','workouts',p_workouts))))
$$;
CREATE FUNCTION pg_temp.workout(p_id text, p_offset integer, p_status text DEFAULT 'planned') RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_build_object('id',p_id,'date',(current_date + p_offset)::text,'week',1,'kind','quality','title','Synthetic',
    'distanceKm',8,'durationMinutes',40,'structure','Intervals','effort','Hard','purpose','Training','status',p_status)
$$;
-- A reduce_effort request for workout index p_index of week 0 (8 km/40 min → 6.8 km/34 min, easy).
-- The event carries the current activity basis of p_uid (Phase 6.18), as the Edge Function sends it.
CREATE FUNCTION pg_temp.reduce_request(p_state jsonb, p_index integer, p_key text, p_uid uuid, OUT next_state jsonb, OUT event jsonb)
LANGUAGE plpgsql AS $$
DECLARE
  v_old jsonb := p_state #> ARRAY['plan','weeks','0','workouts',p_index::text];
  v_new jsonb := v_old || jsonb_build_object('distanceKm',6.8,'durationMinutes',34,'effort','Easy');
BEGIN
  next_state := jsonb_set(p_state, ARRAY['plan','weeks','0','workouts',p_index::text], v_new, false);
  next_state := jsonb_set(next_state,'{plan,weeks,0,plannedKm}',
    to_jsonb((p_state #>> '{plan,weeks,0,plannedKm}')::numeric - 1.2),false);
  next_state := jsonb_set(next_state,'{plan,adjustments}',
    (p_state #> '{plan,adjustments}') || jsonb_build_array(jsonb_build_object('id',p_key,'createdAt',now(),'reason','synthetic','change','{}')),false);
  event := jsonb_build_object(
    'idempotencyKey',p_key,'ruleVersion','6.10.9.2','trigger','workout_feedback','action','reduce_effort',
    'targetWorkoutId',v_old->>'id','reasonKey','synthetic acceptance','confidence','moderate',
    'before',jsonb_build_object('date',v_old->>'date','distanceKm',8,'durationMinutes',40,'effort','Hard'),
    'after',jsonb_build_object('date',v_new->>'date','distanceKm',6.8,'durationMinutes',34,'effort','Easy'),
    'dataBasisKeys',jsonb_build_array('synthetic'),'heuristicKeys',jsonb_build_array('synthetic'),
    'evidenceClaimIds','[]'::jsonb,'basePlanFingerprint','synthetic',
    'activityBasis',jsonb_build_object('since',(now() - interval '58 days')::text,
      'fingerprint',(public.peki_read_activity_basis(p_uid, now() - interval '58 days')->>'fingerprint')));
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_actual jsonb, p_status text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF p_actual->>'status' IS DISTINCT FROM p_status THEN
    RAISE EXCEPTION '%: expected status %, got %', p_label, p_status, p_actual;
  END IF;
END $$;

-- 1. Optimistic version check of the user save path: two devices, a stale plan version,
--    and a re-submitted confirmation (all synthetic).
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000c1';
  v_s0 jsonb := pg_temp.plan_state(false, jsonb_build_array(pg_temp.workout('a', 2)));
  v_s1 jsonb;
  v_s2 jsonb;
  v_failed boolean;
BEGIN
  INSERT INTO auth.users(id) VALUES (v_uid);
  PERFORM set_config('request.jwt.claim.sub', v_uid::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.peki_save_coach_state(v_s0, null);
  v_s1 := jsonb_set(v_s0,'{plan,weeks,0,workouts,0,status}','"completed"'::jsonb);
  v_s1 := jsonb_set(v_s1,'{plan,weeks,0,workouts,0,linkedActivityId}','"garmin-import:g1"'::jsonb);
  v_s2 := jsonb_set(v_s0,'{plan,weeks,0,workouts,0,status}','"missed"'::jsonb);
  PERFORM public.peki_save_coach_state(v_s1, v_s0);                 -- device A wins
  v_failed := false;
  BEGIN PERFORM public.peki_save_coach_state(v_s2, v_s0);            -- device B, stale version
  EXCEPTION WHEN SQLSTATE '40001' THEN v_failed := true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'stale second device was not rejected'; END IF;
  v_failed := false;
  BEGIN PERFORM public.peki_save_coach_state(v_s1, v_s0);            -- same confirmation sent twice
  EXCEPTION WHEN SQLSTATE '40001' THEN v_failed := true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'repeated confirmation was not rejected'; END IF;
  RESET ROLE;
  IF (SELECT state FROM public.peki_coach_state WHERE user_id = v_uid) IS DISTINCT FROM v_s1 THEN
    RAISE EXCEPTION 'stored plan is not the first confirmed version';
  END IF;
END $$;

-- 2. Apply: success with evidence, switches, stale versions, past/completed targets, idempotency.
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000c2';
  v_off uuid := 'aabbccdd-0000-4000-8000-0000000000c3';
  v_state jsonb := pg_temp.plan_state(true, jsonb_build_array(
    pg_temp.workout('future', 3), pg_temp.workout('past', -1), pg_temp.workout('done', 4, 'completed')));
  v_updated timestamptz;
  r record;
BEGIN
  INSERT INTO auth.users(id) VALUES (v_uid), (v_off);
  INSERT INTO public.peki_coach_state(user_id,state) VALUES (v_uid, v_state), (v_off, jsonb_set(v_state,'{plan,profile,automaticAdaptationEnabled}','false'));
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  SELECT updated_at INTO v_updated FROM public.peki_coach_state WHERE user_id = v_uid;

  -- personal setting off → disabled, nothing written
  SELECT * INTO r FROM pg_temp.reduce_request(jsonb_set(v_state,'{plan,profile,automaticAdaptationEnabled}','false'), 0, 'peki-adapt:acceptance:off:0000000000000001', v_off);
  PERFORM pg_temp.expect('personal setting off', public.peki_apply_adaptation(v_off,
    jsonb_set(v_state,'{plan,profile,automaticAdaptationEnabled}','false'),
    (SELECT updated_at FROM public.peki_coach_state WHERE user_id = v_off), 'peki-adapt:acceptance:off:0000000000000001', r.next_state, r.event), 'disabled');

  -- stale plan version (timestamp or content) → stale
  SELECT * INTO r FROM pg_temp.reduce_request(v_state, 0, 'peki-adapt:acceptance:stale:000000000000001', v_uid);
  PERFORM pg_temp.expect('stale timestamp', public.peki_apply_adaptation(v_uid, v_state, v_updated - interval '1 second', 'peki-adapt:acceptance:stale:000000000000001', r.next_state, r.event), 'stale');
  PERFORM pg_temp.expect('stale content', public.peki_apply_adaptation(v_uid, jsonb_set(v_state,'{plan,profile,eventName}','"other"'), v_updated, 'peki-adapt:acceptance:stale:000000000000001', r.next_state, r.event), 'stale');

  -- past and completed workouts are protected
  SELECT * INTO r FROM pg_temp.reduce_request(v_state, 1, 'peki-adapt:acceptance:past:0000000000000001', v_uid);
  PERFORM pg_temp.expect('past workout', public.peki_apply_adaptation(v_uid, v_state, v_updated, 'peki-adapt:acceptance:past:0000000000000001', r.next_state, r.event), 'ineligible');
  SELECT * INTO r FROM pg_temp.reduce_request(v_state, 2, 'peki-adapt:acceptance:done:0000000000000001', v_uid);
  PERFORM pg_temp.expect('completed workout', public.peki_apply_adaptation(v_uid, v_state, v_updated, 'peki-adapt:acceptance:done:0000000000000001', r.next_state, r.event), 'ineligible');
  IF (SELECT count(*) FROM public.peki_adaptation_events WHERE user_id IN (v_uid, v_off)) <> 0 THEN
    RAISE EXCEPTION 'a rejected request wrote an audit row';
  END IF;

  -- success, then the same trigger again → duplicate, one row, one change
  SELECT * INTO r FROM pg_temp.reduce_request(v_state, 0, 'peki-adapt:acceptance:ok:00000000000000001', v_uid);
  PERFORM pg_temp.expect('apply', public.peki_apply_adaptation(v_uid, v_state, v_updated, 'peki-adapt:acceptance:ok:00000000000000001', r.next_state, r.event), 'applied');
  PERFORM pg_temp.expect('repeat', public.peki_apply_adaptation(v_uid, v_state, v_updated, 'peki-adapt:acceptance:ok:00000000000000001', r.next_state, r.event), 'duplicate');
  IF (SELECT count(*) FROM public.peki_adaptation_events WHERE user_id = v_uid) <> 1 THEN RAISE EXCEPTION 'expected one audit row'; END IF;
  IF (SELECT state FROM public.peki_coach_state WHERE user_id = v_uid) IS DISTINCT FROM r.next_state THEN RAISE EXCEPTION 'applied state mismatch'; END IF;
  IF (SELECT state #>> '{plan,weeks,0,workouts,2,status}' FROM public.peki_coach_state WHERE user_id = v_uid) <> 'completed' THEN
    RAISE EXCEPTION 'completed workout was touched';
  END IF;
END $$;

-- 3. Exact undo, no second undo, undo blocked after a user edit, and re-application rules.
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000c4';
  v_state jsonb := pg_temp.plan_state(true, jsonb_build_array(pg_temp.workout('future', 3), pg_temp.workout('other', 5)));
  v_updated timestamptz;
  v_event uuid;
  v_result jsonb;
  r record;
BEGIN
  INSERT INTO auth.users(id) VALUES (v_uid);
  INSERT INTO public.peki_coach_state(user_id,state) VALUES (v_uid, v_state);
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  SELECT updated_at INTO v_updated FROM public.peki_coach_state WHERE user_id = v_uid;
  SELECT * INTO r FROM pg_temp.reduce_request(v_state, 0, 'peki-adapt:acceptance:undo:000000000000001', v_uid);
  v_result := public.peki_apply_adaptation(v_uid, v_state, v_updated, 'peki-adapt:acceptance:undo:000000000000001', r.next_state, r.event);
  PERFORM pg_temp.expect('apply before undo', v_result, 'applied');
  v_event := (v_result->>'eventId')::uuid;

  PERFORM pg_temp.expect('undo', public.peki_revert_adaptation(v_uid, v_event), 'reverted');
  IF (SELECT state FROM public.peki_coach_state WHERE user_id = v_uid) IS DISTINCT FROM v_state THEN
    RAISE EXCEPTION 'undo did not restore the exact previous plan';
  END IF;
  PERFORM pg_temp.expect('second undo', public.peki_revert_adaptation(v_uid, v_event), 'ineligible');

  -- The same proposal (same idempotency key) is never applied again after an undo.
  SELECT updated_at INTO v_updated FROM public.peki_coach_state WHERE user_id = v_uid;
  PERFORM pg_temp.expect('same key after undo', public.peki_apply_adaptation(v_uid, v_state, v_updated, 'peki-adapt:acceptance:undo:000000000000001', r.next_state, r.event), 'duplicate');
  IF (SELECT state FROM public.peki_coach_state WHERE user_id = v_uid) IS DISTINCT FROM v_state THEN
    RAISE EXCEPTION 'undone adaptation was re-applied';
  END IF;

  -- Phase 6.18: the same change for the same workout under a NEW key (changed inputs) is
  -- refused after an explicit undo; nothing is written.
  SELECT * INTO r FROM pg_temp.reduce_request(v_state, 0, 'peki-adapt:acceptance:undo:000000000000002', v_uid);
  PERFORM pg_temp.expect('new key after undo', public.peki_apply_adaptation(v_uid, v_state, v_updated, 'peki-adapt:acceptance:undo:000000000000002', r.next_state, r.event), 'reverted_by_user');
  IF (SELECT state FROM public.peki_coach_state WHERE user_id = v_uid) IS DISTINCT FROM v_state
     OR (SELECT count(*) FROM public.peki_adaptation_events WHERE user_id = v_uid) <> 1 THEN
    RAISE EXCEPTION 'undone adaptation was re-applied under a new key';
  END IF;

  -- Undo is refused once the user changed the plan afterwards (other workout).
  SELECT * INTO r FROM pg_temp.reduce_request(v_state, 1, 'peki-adapt:acceptance:undo:000000000000003', v_uid);
  v_result := public.peki_apply_adaptation(v_uid, v_state, v_updated, 'peki-adapt:acceptance:undo:000000000000003', r.next_state, r.event);
  PERFORM pg_temp.expect('apply on other workout', v_result, 'applied');
  UPDATE public.peki_coach_state SET state = jsonb_set(state,'{plan,profile,eventName}','"edited"') WHERE user_id = v_uid;
  PERFORM pg_temp.expect('undo after user edit', public.peki_revert_adaptation(v_uid, (v_result->>'eventId')::uuid), 'stale');
END $$;

-- 4. A second, different adaptation of the same workout within 14 days is held back (cooldown).
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000c5';
  v_state jsonb := pg_temp.plan_state(true, jsonb_build_array(pg_temp.workout('future', 3)));
  v_applied jsonb;
  v_updated timestamptz;
  r record;
BEGIN
  INSERT INTO auth.users(id) VALUES (v_uid);
  INSERT INTO public.peki_coach_state(user_id,state) VALUES (v_uid, v_state);
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  SELECT updated_at INTO v_updated FROM public.peki_coach_state WHERE user_id = v_uid;
  SELECT * INTO r FROM pg_temp.reduce_request(v_state, 0, 'peki-adapt:acceptance:cool:000000000000001', v_uid);
  PERFORM pg_temp.expect('first', public.peki_apply_adaptation(v_uid, v_state, v_updated, 'peki-adapt:acceptance:cool:000000000000001', r.next_state, r.event), 'applied');
  SELECT state, updated_at INTO v_applied, v_updated FROM public.peki_coach_state WHERE user_id = v_uid;
  SELECT * INTO r FROM pg_temp.reduce_request(v_applied, 0, 'peki-adapt:acceptance:cool:000000000000002', v_uid);
  PERFORM pg_temp.expect('cooldown', public.peki_apply_adaptation(v_uid, v_applied, v_updated, 'peki-adapt:acceptance:cool:000000000000002', r.next_state, r.event), 'cooldown');
END $$;

SELECT 'PEKI automation acceptance passed' AS result;
