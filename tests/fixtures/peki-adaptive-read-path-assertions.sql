\set ON_ERROR_STOP on
-- Database checks for the peki-adaptive Edge Function's data access, run on a
-- disposable database after the PEKI migrations. The ACLs of the three tables
-- the function reads are first reset to exactly what production reports
-- (December 2026, read-only check):
--   activities               authenticated SELECT (owner RLS); service_role none
--   garmin_activity_imports  authenticated SELECT (owner RLS); service_role SELECT
--   peki_coach_state         authenticated SELECT/INSERT/UPDATE (owner RLS);
--                            service_role only TRUNCATE/REFERENCES/TRIGGER
-- The function reads with the caller's JWT (role authenticated + auth.uid())
-- and uses service_role only for the two SECURITY DEFINER adaptation RPCs.
-- Works on PostgreSQL 16 and 17 (no version-specific privilege names).

-- Production-like table shapes and ACLs.
ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS activity_date timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS duration_minutes numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS distance_km numeric,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS source_key text,
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.activities FROM public, anon, authenticated, service_role;
GRANT SELECT ON public.activities TO authenticated;
DROP POLICY IF EXISTS "activities are readable by their owner" ON public.activities;
CREATE POLICY "activities are readable by their owner" ON public.activities
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
-- Production also has an owner DELETE policy but no DELETE grant; keep both.
DROP POLICY IF EXISTS "activities are deletable by their owner" ON public.activities;
CREATE POLICY "activities are deletable by their owner" ON public.activities
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.garmin_activity_imports (
  user_id uuid NOT NULL REFERENCES auth.users(id),
  provider_activity_id text NOT NULL,
  activity_type text NOT NULL,
  started_at timestamptz NOT NULL,
  duration_seconds integer,
  distance_meters numeric,
  data_quality text NOT NULL,
  linked_activity_id uuid,
  PRIMARY KEY (user_id, provider_activity_id)
);
-- Production columns the shared timeline reads (Phase 6.14: also possible_duplicate_count
-- and exp_award_status, so the server excludes unresolved duplicates like the browser).
ALTER TABLE public.garmin_activity_imports
  ADD COLUMN IF NOT EXISTS elapsed_duration_seconds integer,
  ADD COLUMN IF NOT EXISTS moving_duration_seconds integer,
  ADD COLUMN IF NOT EXISTS average_heart_rate_bpm integer,
  ADD COLUMN IF NOT EXISTS maximum_heart_rate_bpm integer,
  ADD COLUMN IF NOT EXISTS calories_kcal numeric,
  ADD COLUMN IF NOT EXISTS elevation_gain_meters numeric,
  ADD COLUMN IF NOT EXISTS average_cadence_steps_per_minute numeric,
  ADD COLUMN IF NOT EXISTS exp_award_status text NOT NULL DEFAULT 'history_only',
  ADD COLUMN IF NOT EXISTS exp_award_reason text,
  ADD COLUMN IF NOT EXISTS possible_duplicate_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.garmin_activity_imports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.garmin_activity_imports FROM public, anon, authenticated, service_role;
GRANT SELECT ON public.garmin_activity_imports TO authenticated, service_role;
DROP POLICY IF EXISTS garmin_activity_imports_select_own ON public.garmin_activity_imports;
CREATE POLICY garmin_activity_imports_select_own ON public.garmin_activity_imports
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

REVOKE ALL ON public.peki_coach_state FROM service_role;
GRANT TRUNCATE, REFERENCES, TRIGGER ON public.peki_coach_state TO service_role;

-- Helpers: run one statement as a role with an optional JWT subject.
CREATE FUNCTION pg_temp.count_as(p_role text, p_sub text, p_sql text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_count bigint;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(p_sub, ''), true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  EXECUTE 'SELECT count(*) FROM (' || p_sql || ') q' INTO v_count;
  RESET ROLE;
  RETURN v_count;
END $$;
CREATE FUNCTION pg_temp.expect_denied(p_role text, p_sub text, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(p_sub, ''), true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  BEGIN
    EXECUTE p_sql;
    RESET ROLE;
    RAISE EXCEPTION 'expected permission denial for % (%): %', p_role, coalesce(p_sub, 'no sub'), p_sql USING errcode = 'P0001';
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
  END;
END $$;
CREATE FUNCTION pg_temp.expect_count(p_label text, p_actual bigint, p_expected bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_actual IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION '%: expected %, got %', p_label, p_expected, p_actual;
  END IF;
END $$;

BEGIN;
-- Synthetic data for two users (A owns two activities, one Garmin import and a plan).
INSERT INTO auth.users(id) VALUES ('aabbccdd-0000-4000-8000-0000000000a1'), ('aabbccdd-0000-4000-8000-0000000000b2');
INSERT INTO public.activities(id, user_id, activity_type, validation_status, activity_date, duration_minutes, distance_km, source, metadata) VALUES
  ('a1a1a1a1-0000-4000-8000-000000000001', 'aabbccdd-0000-4000-8000-0000000000a1', 'running', 'verified', now() - interval '2 days', 40, 7.5, 'manual', '{}'),
  ('a1a1a1a1-0000-4000-8000-000000000002', 'aabbccdd-0000-4000-8000-0000000000a1', 'walking', 'verified', now() - interval '1 day', 30, 2.5, 'manual', '{}'),
  ('b2b2b2b2-0000-4000-8000-000000000001', 'aabbccdd-0000-4000-8000-0000000000b2', 'running', 'verified', now() - interval '1 day', 50, 9.0, 'manual', '{}');
INSERT INTO public.garmin_activity_imports VALUES
  ('aabbccdd-0000-4000-8000-0000000000a1', 'garmin-a-1', 'running', now() - interval '3 days', 2400, 6000, 'complete', NULL),
  ('aabbccdd-0000-4000-8000-0000000000b2', 'garmin-b-1', 'running', now() - interval '3 days', 3000, 8000, 'complete', NULL);
INSERT INTO public.peki_coach_state(user_id, state) VALUES
  ('aabbccdd-0000-4000-8000-0000000000a1', jsonb_build_object('schemaVersion',1,'history','[]'::jsonb,'plan',jsonb_build_object(
    'engineVersion','1.1','createdAt','2026-10-01T00:00:00Z',
    'profile',jsonb_build_object('eventName','Read path','eventDate',(current_date+60)::text,'automaticAdaptationEnabled',true),
    'adjustments','[]'::jsonb,
    'weeks',jsonb_build_array(jsonb_build_object(
      'number',1,'startsOn',current_date::text,'endsOn',(current_date+6)::text,'phase','base','plannedKm',8,'objective','Base',
      'workouts',jsonb_build_array(jsonb_build_object(
        'id','read-path-future','date',(current_date+3)::text,'week',1,'kind','quality','title','Synthetic',
        'distanceKm',8,'durationMinutes',40,'structure','Intervals','effort','Hard','purpose','Training','status','planned'))))))),
  ('aabbccdd-0000-4000-8000-0000000000b2', '{"schemaVersion":1,"plan":null,"history":[]}'::jsonb);

CREATE TEMP TABLE read_path_before AS
  SELECT 'activities' AS t, md5(string_agg(a::text, '|' ORDER BY a.id)) AS h FROM public.activities a
  UNION ALL SELECT 'garmin', md5(string_agg(g::text, '|' ORDER BY g.provider_activity_id)) FROM public.garmin_activity_imports g
  UNION ALL SELECT 'plan', md5(string_agg(s.state::text || s.updated_at::text, '|' ORDER BY s.user_id)) FROM public.peki_coach_state s;
GRANT SELECT ON read_path_before TO PUBLIC;

-- 1. The exact reads of the Edge Function succeed with the caller's JWT and only see the caller's rows.
SELECT pg_temp.expect_count('A activities', pg_temp.count_as('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$SELECT id,activity_type,activity_date,duration_minutes,distance_km,source,source_key,validation_status,metadata FROM public.activities
     WHERE user_id='aabbccdd-0000-4000-8000-0000000000a1' AND activity_date >= now() - interval '66 days'$q$), 2);
SELECT pg_temp.expect_count('A garmin imports', pg_temp.count_as('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$SELECT provider_activity_id,activity_type,started_at,duration_seconds,elapsed_duration_seconds,moving_duration_seconds,distance_meters,average_heart_rate_bpm,maximum_heart_rate_bpm,calories_kcal,elevation_gain_meters,average_cadence_steps_per_minute,data_quality,linked_activity_id,exp_award_status,exp_award_reason,possible_duplicate_count FROM public.garmin_activity_imports
     WHERE user_id='aabbccdd-0000-4000-8000-0000000000a1' AND started_at >= now() - interval '66 days'$q$), 1);
SELECT pg_temp.expect_count('A plan', pg_temp.count_as('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$SELECT state,updated_at FROM public.peki_coach_state WHERE user_id='aabbccdd-0000-4000-8000-0000000000a1'$q$), 1);

-- 2. No cross-user access: A asking for B's rows, or without any filter, never sees B.
SELECT pg_temp.expect_count('A -> B activities', pg_temp.count_as('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$SELECT id FROM public.activities WHERE user_id='aabbccdd-0000-4000-8000-0000000000b2'$q$), 0);
SELECT pg_temp.expect_count('A -> B garmin', pg_temp.count_as('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$SELECT provider_activity_id FROM public.garmin_activity_imports WHERE user_id='aabbccdd-0000-4000-8000-0000000000b2'$q$), 0);
SELECT pg_temp.expect_count('A -> B plan', pg_temp.count_as('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$SELECT state FROM public.peki_coach_state WHERE user_id='aabbccdd-0000-4000-8000-0000000000b2'$q$), 0);
SELECT pg_temp.expect_count('A unfiltered activities', pg_temp.count_as('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$SELECT id FROM public.activities$q$), 2);
SELECT pg_temp.expect_count('B unfiltered plans', pg_temp.count_as('authenticated', 'aabbccdd-0000-4000-8000-0000000000b2',
  $q$SELECT state FROM public.peki_coach_state$q$), 1);

-- 3. Missing authentication (no JWT subject) sees nothing.
SELECT pg_temp.expect_count('no sub activities', pg_temp.count_as('authenticated', NULL, $q$SELECT id FROM public.activities$q$), 0);
SELECT pg_temp.expect_count('no sub garmin', pg_temp.count_as('authenticated', NULL, $q$SELECT provider_activity_id FROM public.garmin_activity_imports$q$), 0);
SELECT pg_temp.expect_count('no sub plan', pg_temp.count_as('authenticated', NULL, $q$SELECT state FROM public.peki_coach_state$q$), 0);

-- 4. anon has no access; service_role cannot read activities or plans (production state, not widened).
SELECT pg_temp.expect_denied('anon', NULL, 'SELECT id FROM public.activities');
SELECT pg_temp.expect_denied('anon', NULL, 'SELECT provider_activity_id FROM public.garmin_activity_imports');
SELECT pg_temp.expect_denied('anon', NULL, 'SELECT state FROM public.peki_coach_state');
SELECT pg_temp.expect_denied('service_role', NULL, 'SELECT id FROM public.activities');
SELECT pg_temp.expect_denied('service_role', NULL, 'SELECT state FROM public.peki_coach_state');
SELECT pg_temp.expect_count('service_role garmin (production grant)', pg_temp.count_as('service_role', NULL,
  $q$SELECT provider_activity_id FROM public.garmin_activity_imports$q$), 2);

-- 5. The read path cannot write: activities and Garmin imports are read-only for the caller.
SELECT pg_temp.expect_denied('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$UPDATE public.activities SET distance_km = 1 WHERE user_id='aabbccdd-0000-4000-8000-0000000000a1'$q$);
SELECT pg_temp.expect_denied('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$DELETE FROM public.activities WHERE user_id='aabbccdd-0000-4000-8000-0000000000a1'$q$);
SELECT pg_temp.expect_denied('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$INSERT INTO public.activities(id,user_id,activity_type,validation_status) VALUES (gen_random_uuid(),'aabbccdd-0000-4000-8000-0000000000a1','running','verified')$q$);
SELECT pg_temp.expect_denied('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$UPDATE public.garmin_activity_imports SET distance_meters = 1$q$);
SELECT pg_temp.expect_denied('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$DELETE FROM public.peki_coach_state WHERE user_id='aabbccdd-0000-4000-8000-0000000000a1'$q$);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM read_path_before b JOIN (
      SELECT 'activities' AS t, md5(string_agg(a::text, '|' ORDER BY a.id)) AS h FROM public.activities a
      UNION ALL SELECT 'garmin', md5(string_agg(g::text, '|' ORDER BY g.provider_activity_id)) FROM public.garmin_activity_imports g
      UNION ALL SELECT 'plan', md5(string_agg(s.state::text || s.updated_at::text, '|' ORDER BY s.user_id)) FROM public.peki_coach_state s
    ) a USING (t) WHERE a.h IS DISTINCT FROM b.h
  ) THEN RAISE EXCEPTION 'the read path changed data'; END IF;
END $$;

-- 6. Only service_role may execute the adaptation RPCs.
DO $$
DECLARE v_fn text; v_role text;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY['public.peki_apply_adaptation(uuid,jsonb,timestamp with time zone,text,jsonb,jsonb)', 'public.peki_revert_adaptation(uuid,uuid)'] LOOP
    FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF has_function_privilege(v_role, v_fn, 'EXECUTE') THEN RAISE EXCEPTION '% can execute %', v_role, v_fn; END IF;
    END LOOP;
    IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN RAISE EXCEPTION 'service_role cannot execute %', v_fn; END IF;
  END LOOP;
END $$;
SELECT pg_temp.expect_denied('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$SELECT public.peki_revert_adaptation('aabbccdd-0000-4000-8000-0000000000a1', gen_random_uuid())$q$);

-- 7. Controlled apply and revert as the real service_role with production-like grants.
CREATE TEMP TABLE read_path_apply(result jsonb);
GRANT ALL ON read_path_apply TO PUBLIC;
DO $$
DECLARE
  v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000a1';
  v_idem text := 'peki-adapt:6.10.9.2:reduce_effort:read-path-future:synthetic';
  v_state jsonb; v_updated timestamptz; v_old jsonb; v_new jsonb; v_next jsonb; v_event jsonb;
BEGIN
  SELECT state, updated_at INTO v_state, v_updated FROM public.peki_coach_state WHERE user_id = v_uid;
  v_old := v_state #> '{plan,weeks,0,workouts,0}';
  v_new := v_old || jsonb_build_object('distanceKm',6.8,'durationMinutes',34,'effort','Easy');
  v_next := jsonb_set(v_state,'{plan,weeks,0,workouts,0}',v_new,false);
  v_next := jsonb_set(v_next,'{plan,weeks,0,plannedKm}','6.8'::jsonb,false);
  v_next := jsonb_set(v_next,'{plan,adjustments}',jsonb_build_array(jsonb_build_object('id',v_idem,'createdAt',now(),'reason','synthetic','change','{}')),false);
  v_event := jsonb_build_object(
    'idempotencyKey',v_idem,'ruleVersion','6.10.9.2','trigger','workout_feedback','action','reduce_effort',
    'targetWorkoutId','read-path-future','reasonKey','synthetic read path','confidence','moderate',
    'before',jsonb_build_object('date',v_old->>'date','distanceKm',8,'durationMinutes',40,'effort','Hard'),
    'after',jsonb_build_object('date',v_new->>'date','distanceKm',6.8,'durationMinutes',34,'effort','Easy'),
    'dataBasisKeys',jsonb_build_array('synthetic'),'heuristicKeys',jsonb_build_array('synthetic'),
    'evidenceClaimIds','[]'::jsonb,'basePlanFingerprint','synthetic');
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  SET LOCAL ROLE service_role;
  INSERT INTO read_path_apply SELECT public.peki_apply_adaptation(v_uid, v_state, v_updated, v_idem, v_next, v_event);
  RESET ROLE;
  IF (SELECT result->>'status' FROM read_path_apply) <> 'applied' THEN
    RAISE EXCEPTION 'apply as service_role failed: %', (SELECT result FROM read_path_apply);
  END IF;
  IF (SELECT state #>> '{plan,weeks,0,workouts,0,distanceKm}' FROM public.peki_coach_state WHERE user_id = v_uid) <> '6.8' THEN
    RAISE EXCEPTION 'apply did not persist the adjusted workout';
  END IF;
  IF (SELECT state FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000b2') <> '{"schemaVersion":1,"plan":null,"history":[]}'::jsonb THEN
    RAISE EXCEPTION 'apply touched another user''s plan';
  END IF;
END $$;

-- The owner sees the audit row; the other user does not.
SELECT pg_temp.expect_count('A audit rows', pg_temp.count_as('authenticated', 'aabbccdd-0000-4000-8000-0000000000a1',
  $q$SELECT id FROM public.peki_adaptation_events WHERE target_workout_id='read-path-future'$q$), 1);
SELECT pg_temp.expect_count('B audit rows of A', pg_temp.count_as('authenticated', 'aabbccdd-0000-4000-8000-0000000000b2',
  $q$SELECT id FROM public.peki_adaptation_events WHERE target_workout_id='read-path-future'$q$), 0);

DO $$
DECLARE v_uid uuid := 'aabbccdd-0000-4000-8000-0000000000a1'; v_event uuid; v_before jsonb; v_result jsonb;
BEGIN
  SELECT id, before_state INTO v_event, v_before FROM public.peki_adaptation_events WHERE user_id = v_uid AND target_workout_id = 'read-path-future';
  -- Another user's id cannot revert A's event.
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  SET LOCAL ROLE service_role;
  v_result := public.peki_revert_adaptation('aabbccdd-0000-4000-8000-0000000000b2', v_event);
  RESET ROLE;
  IF v_result->>'status' = 'reverted' THEN RAISE EXCEPTION 'cross-user revert succeeded'; END IF;
  SET LOCAL ROLE service_role;
  v_result := public.peki_revert_adaptation(v_uid, v_event);
  RESET ROLE;
  IF v_result->>'status' <> 'reverted' THEN RAISE EXCEPTION 'revert failed: %', v_result; END IF;
  IF (SELECT state FROM public.peki_coach_state WHERE user_id = v_uid) IS DISTINCT FROM v_before THEN
    RAISE EXCEPTION 'revert did not restore the previous plan';
  END IF;
  IF (SELECT reverted_at FROM public.peki_adaptation_events WHERE id = v_event) IS NULL THEN
    RAISE EXCEPTION 'revert was not recorded';
  END IF;
  -- A second revert is refused.
  SET LOCAL ROLE service_role;
  v_result := public.peki_revert_adaptation(v_uid, v_event);
  RESET ROLE;
  IF v_result->>'status' <> 'ineligible' THEN RAISE EXCEPTION 'second revert was not refused: %', v_result; END IF;
END $$;

-- 8. Backward compatibility: the production frontend saves PEKI with a direct owner upsert.
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aabbccdd-0000-4000-8000-0000000000b2', true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.peki_coach_state(user_id, state, updated_at)
  VALUES ('aabbccdd-0000-4000-8000-0000000000b2', '{"schemaVersion":1,"plan":null,"history":[{"legacy":true}]}'::jsonb, now())
  ON CONFLICT (user_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at;
  RESET ROLE;
  IF (SELECT state #>> '{history,0,legacy}' FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000b2') <> 'true' THEN
    RAISE EXCEPTION 'legacy direct upsert no longer works';
  END IF;
END $$;
-- A cross-user update is filtered by RLS: it changes 0 rows.
DO $$
DECLARE v_rows integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'aabbccdd-0000-4000-8000-0000000000b2', true);
  SET LOCAL ROLE authenticated;
  UPDATE public.peki_coach_state SET state = '{}'::jsonb WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000a1';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RESET ROLE;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'B updated A''s plan'; END IF;
END $$;
COMMIT;

\echo 'peki-adaptive read path: JWT-scoped reads, no cross-user access, service role limited to adaptation RPCs, legacy save compatible'
