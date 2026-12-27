\set ON_ERROR_STOP on
-- Safety corrections E10–E12: prepared migration supabase/migrations/20261227210000_peki_health_events.sql on a disposable database only.
-- Runs in the same psql session after peki-scientific-server-assertions.sql and peki-scientific-planid-upgrade-assertions.sql
-- (helpers, fixtures and the active synthetic user e1). Leaves the preview 'req-health-race1' for peki-health-concurrency.mjs.
SELECT pg_temp.as_admin();
DO $$
DECLARE r text; p text; f text;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.peki_health_events'::regclass) THEN RAISE EXCEPTION 'RLS off'; END IF;
  FOREACH r IN ARRAY array['anon', 'authenticated', 'service_role'] LOOP
    FOREACH p IN ARRAY array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
      IF has_table_privilege(r, 'public.peki_health_events', p) THEN RAISE EXCEPTION '% has % on peki_health_events', r, p; END IF;
    END LOOP;
    FOREACH f IN ARRAY array['peki_health_status()', 'peki_health_status_of(uuid)', 'peki_health_record(uuid, text[], uuid)', 'peki_health_confirm(uuid, text, timestamptz)', 'peki_health_guard_preview()', 'peki_health_guard_legacy()'] LOOP
      IF has_function_privilege(r, 'public.' || f, 'EXECUTE') <> ((r = 'authenticated' AND f = 'peki_health_status()') OR (r = 'service_role' AND f ~ '^peki_health_(record|confirm)')) THEN
        RAISE EXCEPTION 'unexpected EXECUTE of % on %', r, f;
      END IF;
    END LOOP;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname LIKE 'peki\_health\_%' AND pronamespace = 'public'::regnamespace
              AND (NOT prosecdef OR proconfig IS DISTINCT FROM array['search_path=""'] OR proowner <> 'postgres'::regrole)) THEN RAISE EXCEPTION 'function security'; END IF;
  -- Data minimisation: nothing but kind, timestamps and a random report id.
  IF (SELECT array_agg(column_name::text ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'peki_health_events')
     <> array['id', 'user_id', 'kind', 'opened_at', 'reported_at', 'closed_at', 'report_id'] THEN RAISE EXCEPTION 'columns'; END IF;
END $$;

-- A plan replacement as the server builds it: the previous plan goes to the history.
CREATE FUNCTION pg_temp.replacement(p_plan text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_set(pg_temp.fx(p_plan), '{history}', coalesce(pg_temp.state()->'history', '[]'::jsonb) || jsonb_build_array(pg_temp.state()->'plan'))
$$;
GRANT EXECUTE ON FUNCTION pg_temp.replacement(text) TO service_role;

-- 1. Clients can neither write, nor report, nor confirm; the service role only through the two functions.
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
SELECT pg_temp.expect($$SELECT * FROM public.peki_health_events$$, '42501', 'user table read');
SELECT pg_temp.expect($$SELECT public.peki_health_record('aabbccdd-0000-4000-8000-0000000000e1', array['pain'])$$, '42501', 'user record');
SELECT pg_temp.expect($$SELECT public.peki_health_confirm('aabbccdd-0000-4000-8000-0000000000e1', 'warning_signs', now())$$, '42501', 'user confirm');
SELECT pg_temp.as_service();
SELECT pg_temp.expect($$DELETE FROM public.peki_health_events$$, '42501', 'service table write');
SELECT pg_temp.expect($$SELECT public.peki_health_record('aabbccdd-0000-4000-8000-0000000000e1', array['fever'])$$, '22023', 'unknown kind');
SELECT pg_temp.expect($$SELECT public.peki_health_record('aabbccdd-0000-4000-8000-0000000000e1', array[NULL]::text[])$$, '22023', 'null kind');
SELECT pg_temp.expect($$SELECT public.peki_health_record('aabbccdd-0000-4000-8000-0000000000e1', array[]::text[])$$, '22023', 'no kind');

-- 2. A stop refuses storing and committing; other kinds do not refuse storing (the server computes the reduction).
CREATE TEMP TABLE health_fx(name text PRIMARY KEY, doc jsonb);
GRANT ALL ON health_fx TO authenticated, service_role;
SELECT pg_temp.store('req-health-0001', 'create', pg_temp.state(), pg_temp.replacement('plan_b'));
INSERT INTO health_fx SELECT 'first', public.peki_health_record('aabbccdd-0000-4000-8000-0000000000e1', array['warning_signs', 'warning_signs']);
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-health-0001')$$, 'MP409', 'commit under a stop', 'medical_stop');
SELECT pg_temp.expect($$SELECT pg_temp.store('req-health-0002', 'create', pg_temp.state(), pg_temp.replacement('plan_b'))$$, 'MP409', 'store under a stop', 'medical_stop');

-- 3. Reported again: the confirmation of the earlier report is stale; nothing but the exact entry closes.
INSERT INTO health_fx SELECT 'second', public.peki_health_record('aabbccdd-0000-4000-8000-0000000000e1', array['warning_signs', 'illness']);
SELECT pg_temp.expect($$SELECT public.peki_health_confirm('aabbccdd-0000-4000-8000-0000000000e1', 'warning_signs', (SELECT (doc #>> '{open,0,reportedAt}')::timestamptz FROM health_fx WHERE name = 'first'))$$, 'MP409', 'stale confirmation', 'stale_health');
SELECT pg_temp.expect($$SELECT public.peki_health_confirm('aabbccdd-0000-4000-8000-0000000000e1', 'medical_advice', now())$$, 'MP404', 'nothing open', 'not_found');
SELECT pg_temp.expect($$SELECT public.peki_health_confirm('aabbccdd-0000-4000-8000-0000000000e2', 'warning_signs', (SELECT (doc #>> '{open,1,reportedAt}')::timestamptz FROM health_fx WHERE name = 'second'))$$, 'MP404', 'other user', 'not_found');
DO $$
DECLARE v jsonb; again jsonb;
BEGIN
  SELECT doc INTO v FROM health_fx WHERE name = 'second';
  IF v #>> '{open,0,kind}' <> 'illness' OR v #>> '{open,1,kind}' <> 'warning_signs' OR v->'closed' <> '{}'::jsonb THEN RAISE EXCEPTION 'status %', v; END IF;
  -- Illness reported again keeps its time (its confirmation stays valid).
  again := public.peki_health_record('aabbccdd-0000-4000-8000-0000000000e1', array['illness']);
  IF again <> v THEN RAISE EXCEPTION 'illness bumped %', again; END IF;
  -- The exact value from the JSON answer is accepted.
  v := public.peki_health_confirm('aabbccdd-0000-4000-8000-0000000000e1', 'warning_signs', (v #>> '{open,1,reportedAt}')::timestamptz);
  IF jsonb_array_length(v->'open') <> 1 OR v #>> '{closed,warning_signs}' IS NULL THEN RAISE EXCEPTION 'confirm %', v; END IF;
END $$;
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-health-0001')$$, 'MP409', 'preview from before the stop', 'medical_stop');

-- 4. Own rows only.
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e2');
DO $$ BEGIN IF public.peki_health_status() <> '{"open": [], "closed": {}}'::jsonb THEN RAISE EXCEPTION 'foreign status'; END IF; END $$;
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
DO $$ BEGIN IF public.peki_health_status() #>> '{open,0,kind}' <> 'illness' THEN RAISE EXCEPTION 'own status'; END IF; END $$;

-- 5. Under an open illness a (reduced) preview computed afterwards commits; an illness reported after it does not.
SELECT pg_temp.as_service();
SELECT pg_temp.store('req-health-0003', 'create', pg_temp.state(), pg_temp.replacement('plan_b'));
SELECT pg_temp.commit('req-health-0003') IS NOT NULL AS committed;
DO $$ BEGIN
  IF (pg_temp.commit('req-health-0003'))->'replayed' <> 'true'::jsonb THEN RAISE EXCEPTION 'replay'; END IF;
END $$;
SELECT pg_temp.store('req-health-0004', 'create', pg_temp.state(), pg_temp.replacement('plan_a'));
SELECT public.peki_health_record('aabbccdd-0000-4000-8000-0000000000e1', array['pain']) IS NOT NULL AS reported;
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-health-0004')$$, 'MP409', 'pain after the preview', 'medical_stop');

-- 6. Neither a plan write nor a new activity closes an entry.
SELECT pg_temp.as_admin();
INSERT INTO public.activities(id, user_id, activity_type, validation_status, activity_date, duration_minutes, distance_km, source)
VALUES ('e1e1e1e1-0000-4000-8000-000000000098', 'aabbccdd-0000-4000-8000-0000000000e1', 'running', 'verified', now() - interval '1 hour', 30, 5, 'manual');
DO $$ BEGIN
  IF (SELECT count(*) FROM public.peki_health_events WHERE closed_at IS NULL) <> 2 THEN RAISE EXCEPTION 'closed by data'; END IF;
END $$;
SELECT pg_temp.as_service();
SELECT pg_temp.store('req-health-race1', 'create', pg_temp.state(), pg_temp.replacement('plan_a'));

-- 7. The same report again changes nothing, also after the entry was closed; a new id reports again.
SELECT pg_temp.as_admin();
SELECT set_config('request.jwt.claim.role', 'service_role', false);
INSERT INTO auth.users(id) VALUES ('aabbccdd-0000-4000-8000-0000000000f1'), ('aabbccdd-0000-4000-8000-0000000000f2');
CREATE FUNCTION pg_temp.report(p_kind text, p_id uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT public.peki_health_record('aabbccdd-0000-4000-8000-0000000000f1', array[p_kind], p_id) $$;
CREATE FUNCTION pg_temp.close_all() RETURNS void LANGUAGE plpgsql AS $$
DECLARE e jsonb; BEGIN
  FOR e IN SELECT value FROM jsonb_array_elements(public.peki_health_status_of('aabbccdd-0000-4000-8000-0000000000f1')->'open') LOOP
    PERFORM public.peki_health_confirm('aabbccdd-0000-4000-8000-0000000000f1', e->>'kind', (e->>'reportedAt')::timestamptz);
  END LOOP;
END $$;
DO $$
DECLARE a jsonb; i uuid := '0b0b0b0b-0000-4000-8000-000000000001';
BEGIN
  a := pg_temp.report('warning_signs', i);
  IF pg_temp.report('warning_signs', i) <> a THEN RAISE EXCEPTION 'repetition renewed the entry'; END IF;
  PERFORM pg_temp.close_all();
  IF jsonb_array_length(pg_temp.report('warning_signs', i)->'open') <> 0 THEN RAISE EXCEPTION 'repetition reopened the entry'; END IF;
  IF jsonb_array_length(pg_temp.report('warning_signs', '0b0b0b0b-0000-4000-8000-000000000002')->'open') <> 1 THEN RAISE EXCEPTION 'new report'; END IF;
  PERFORM pg_temp.close_all();
END $$;

-- 8. Legacy plans (engine 1.x): under any open entry no write path changes the training; everything else stays possible.
CREATE FUNCTION pg_temp.legacy_doc(p_plan uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('schemaVersion', 1, 'history', '[]'::jsonb, 'plan', jsonb_build_object(
    'engineVersion', '1.1.0', 'planId', p_plan, 'createdAt', '2026-10-01T00:00:00Z', 'adjustments', '[]'::jsonb,
    'profile', jsonb_build_object('eventName', 'Synthetic', 'eventDate', (current_date + 90)::text, 'automaticAdaptationEnabled', true),
    'weeks', jsonb_build_array(jsonb_build_object('number', 1, 'startsOn', current_date::text, 'endsOn', (current_date + 6)::text, 'phase', 'base', 'plannedKm', 8, 'objective', 'base',
      'workouts', jsonb_build_array(jsonb_build_object('id', 'legacy-1', 'date', (current_date + 3)::text, 'week', 1, 'kind', 'quality', 'title', 'Synthetic', 'distanceKm', 8,
        'durationMinutes', 40, 'structure', 'quality', 'effort', 'Hard', 'purpose', 'test', 'status', 'planned'))))))
$$;
CREATE FUNCTION pg_temp.f1() RETURNS jsonb LANGUAGE sql AS $$ SELECT state FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000f1' $$;
-- The real automatic adaptation as the Edge Function calls it (reduce the quality session, or undo it).
CREATE FUNCTION pg_temp.adapt(p_key text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE s jsonb := pg_temp.f1(); w jsonb := s #> '{plan,weeks,0,workouts,0}'; n jsonb; since timestamptz := now() - interval '60 days';
BEGIN
  n := w || '{"distanceKm":6.8,"durationMinutes":34,"effort":"Easy"}';
  RETURN public.peki_apply_adaptation('aabbccdd-0000-4000-8000-0000000000f1', s, (SELECT updated_at FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000f1'), p_key,
    jsonb_set(jsonb_set(jsonb_set(s, '{plan,weeks,0,workouts,0}', n), '{plan,weeks,0,plannedKm}', '6.8'), '{plan,adjustments}', (s #> '{plan,adjustments}') || jsonb_build_array(jsonb_build_object('id', p_key, 'createdAt', now(), 'reason', 'synthetic', 'change', '{}'))),
    jsonb_build_object('idempotencyKey', p_key, 'ruleVersion', '6.11.0', 'trigger', 'app_open', 'action', 'reduce_effort', 'targetWorkoutId', 'legacy-1', 'reasonKey', 'synthetic', 'confidence', 'moderate',
      'before', jsonb_build_object('date', w->>'date', 'distanceKm', 8, 'durationMinutes', 40, 'effort', 'Hard'), 'after', jsonb_build_object('date', w->>'date', 'distanceKm', 6.8, 'durationMinutes', 34, 'effort', 'Easy'),
      'dataBasisKeys', '["synthetic"]'::jsonb, 'heuristicKeys', '["synthetic"]'::jsonb, 'evidenceClaimIds', '[]'::jsonb, 'basePlanFingerprint', 'synthetic',
      'activityBasis', jsonb_build_object('since', since, 'fingerprint', public.peki_read_activity_basis('aabbccdd-0000-4000-8000-0000000000f1', since)->>'fingerprint')));
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.legacy_doc(uuid), pg_temp.f1() TO authenticated;
SELECT set_config('request.jwt.claim.role', 'service_role', false);
-- 8a. No plan yet: the first legacy plan is refused under each kind, through the save function and a direct table write.
DO $$
DECLARE k text;
BEGIN
  FOREACH k IN ARRAY array['warning_signs', 'medical_advice', 'illness', 'pain'] LOOP
    PERFORM set_config('role', 'postgres', true); PERFORM set_config('request.jwt.claim.role', 'service_role', true);
    PERFORM pg_temp.report(k, gen_random_uuid());
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true); PERFORM set_config('request.jwt.claim.sub', 'aabbccdd-0000-4000-8000-0000000000f1', true);
    PERFORM set_config('role', 'authenticated', true);
    BEGIN PERFORM public.peki_save_coach_state(pg_temp.legacy_doc('0b0b0b0b-0000-4000-8000-0000000000a1'), NULL); RAISE EXCEPTION 'saved under %', k;
    EXCEPTION WHEN sqlstate 'MP409' THEN IF SQLERRM <> 'medical_stop' THEN RAISE; END IF; END;
    BEGIN INSERT INTO public.peki_coach_state(user_id, state) VALUES ('aabbccdd-0000-4000-8000-0000000000f1', pg_temp.legacy_doc('0b0b0b0b-0000-4000-8000-0000000000a1')); RAISE EXCEPTION 'inserted under %', k;
    EXCEPTION WHEN sqlstate 'MP409' THEN IF SQLERRM <> 'medical_stop' THEN RAISE; END IF; END;
    PERFORM set_config('role', 'postgres', true); PERFORM set_config('request.jwt.claim.role', 'service_role', true);
    PERFORM pg_temp.close_all();
  END LOOP;
END $$;
-- 8b. Without an open entry (closed ones exist) saving, adapting and undoing work exactly as before.
INSERT INTO public.peki_coach_state(user_id, state) VALUES ('aabbccdd-0000-4000-8000-0000000000f1', pg_temp.legacy_doc('0b0b0b0b-0000-4000-8000-0000000000a1'));
DO $$
DECLARE r jsonb; k text := 'peki-adapt:6.11.0:reduce_effort:health-synthetic'; e uuid; before jsonb; other jsonb; bad jsonb;
BEGIN
  -- Automation under a stop: nothing is written, neither the plan nor an audit row.
  before := pg_temp.f1();
  PERFORM pg_temp.report('warning_signs', gen_random_uuid());
  BEGIN PERFORM pg_temp.adapt(k); RAISE EXCEPTION 'adapted under a stop';
  EXCEPTION WHEN sqlstate 'MP409' THEN IF SQLERRM <> 'medical_stop' THEN RAISE; END IF; END;
  IF pg_temp.f1() <> before OR EXISTS (SELECT 1 FROM public.peki_adaptation_events WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000f1') THEN RAISE EXCEPTION 'partial write'; END IF;
  PERFORM pg_temp.close_all();
  r := pg_temp.adapt(k);
  IF r->>'status' <> 'applied' THEN RAISE EXCEPTION 'without a stop: %', r; END IF;
  e := (r->>'eventId')::uuid;
  -- An undo would bring the harder session back.
  PERFORM pg_temp.report('illness', gen_random_uuid());
  BEGIN PERFORM public.peki_revert_adaptation('aabbccdd-0000-4000-8000-0000000000f1', e); RAISE EXCEPTION 'undone under a stop';
  EXCEPTION WHEN sqlstate 'MP409' THEN IF SQLERRM <> 'medical_stop' THEN RAISE; END IF; END;
  -- A manipulated client: new plan, harder session, extra session, removed weeks.
  before := pg_temp.f1();
  other := jsonb_set(pg_temp.legacy_doc('0b0b0b0b-0000-4000-8000-0000000000a2'), '{history}', jsonb_build_array(before->'plan'));
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true); PERFORM set_config('request.jwt.claim.sub', 'aabbccdd-0000-4000-8000-0000000000f1', true);
  PERFORM set_config('role', 'authenticated', true);
  FOREACH bad IN ARRAY array[other, jsonb_set(before, '{plan,weeks,0,workouts,0,effort}', '"Hard"'), jsonb_set(before, '{plan,weeks,0,plannedKm}', '30'),
      jsonb_set(before, '{plan,weeks,0,workouts}', (before #> '{plan,weeks,0,workouts}') || (before #> '{plan,weeks,0,workouts}')), jsonb_set(before, '{plan,weeks}', '[]')] LOOP
    BEGIN PERFORM public.peki_save_coach_state(bad, before); RAISE EXCEPTION 'saved %', bad;
    EXCEPTION WHEN sqlstate 'MP409' THEN IF SQLERRM <> 'medical_stop' THEN RAISE; END IF; END;
    BEGIN UPDATE public.peki_coach_state SET state = bad WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000f1'; RAISE EXCEPTION 'updated %', bad;
    EXCEPTION WHEN sqlstate 'MP409' THEN IF SQLERRM <> 'medical_stop' THEN RAISE; END IF; END;
  END LOOP;
  -- Recording what happened and the automation setting stay possible; the stored plan stays readable.
  IF pg_temp.f1() <> before THEN RAISE EXCEPTION 'plan not readable'; END IF;
  other := jsonb_set(jsonb_set(before, '{plan,weeks,0,workouts,0,status}', '"completed"'), '{plan,weeks,0,workouts,0,feedback}', '{"rpe":3}');
  PERFORM public.peki_save_coach_state(other, before);
  PERFORM public.peki_save_coach_state(jsonb_set(other, '{plan,profile,automaticAdaptationEnabled}', 'false'), other);
  PERFORM public.peki_save_coach_state(before, jsonb_set(other, '{plan,profile,automaticAdaptationEnabled}', 'false'));
  PERFORM set_config('role', 'postgres', true); PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM pg_temp.close_all();
  IF public.peki_revert_adaptation('aabbccdd-0000-4000-8000-0000000000f1', e)->>'status' <> 'reverted' THEN RAISE EXCEPTION 'undo after the stop'; END IF;
END $$;
-- Another account is never affected by this user's entries.
DO $$ BEGIN
  PERFORM pg_temp.report('warning_signs', gen_random_uuid());
  INSERT INTO public.peki_coach_state(user_id, state) VALUES ('aabbccdd-0000-4000-8000-0000000000f2', pg_temp.legacy_doc('0b0b0b0b-0000-4000-8000-0000000000a3'));
  PERFORM pg_temp.close_all();
END $$;
SELECT pg_temp.as_admin();
SELECT 'peki health proposal assertions passed' AS result;
