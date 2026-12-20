\set ON_ERROR_STOP on
-- Phase 9.5d.6a (Codex P2 on a928ab5): upgrade of a legacy plan saved before planId existed (identity = createdAt,
-- like the database identity guard of 20261210120000). DRAFT proposal on the disposable CI database only. Runs in the
-- SAME psql session after the generated fixtures (temp table sci_idup, built by the real server core with a
-- server-assigned planId) and the earlier scientific assertion files (user e1 is in pilot mode, granted, opted in).
-- Synthetic data only.
-- Covers: preview -> confirm assigns the first planId once (createdAt, workout ids, history, feedback unchanged);
-- replay of the same confirmation; a second preview of the same legacy plan is stale after the first commit (CAS);
-- an existing planId is never replaced; every other path to add/alter planId or createdAt is refused (save path,
-- table write, forged commit token, wrong preview kind, changed createdAt); undo of the legacy history stays safe.

SELECT pg_temp.as_admin();
CREATE FUNCTION pg_temp.idup(p_name text) RETURNS jsonb LANGUAGE sql AS $$ SELECT doc FROM sci_idup WHERE name = p_name $$;
-- Test-only reset of e1's row (both guards off, as the table owner): the proposal itself offers no such path.
CREATE FUNCTION pg_temp.idup_reset(p_state jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  ALTER TABLE public.peki_coach_state DISABLE TRIGGER peki_coach_state_guard_scientific;
  ALTER TABLE public.peki_coach_state DISABLE TRIGGER peki_coach_state_guard_plan_identity;
  DELETE FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
  INSERT INTO public.peki_coach_state(user_id, state) VALUES ('aabbccdd-0000-4000-8000-0000000000e1', p_state);
  ALTER TABLE public.peki_coach_state ENABLE TRIGGER peki_coach_state_guard_scientific;
  ALTER TABLE public.peki_coach_state ENABLE TRIGGER peki_coach_state_guard_plan_identity;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated, service_role;
CREATE TEMP TABLE idup_restore AS SELECT pg_temp.state() AS state;
DELETE FROM public.peki_adaptation_events WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
SELECT pg_temp.idup_reset(pg_temp.idup('legacy_no_id'));
DO $$ BEGIN
  IF pg_temp.state()->'plan' ? 'planId' OR pg_temp.state()->'plan'->>'engineVersion' LIKE '2.%' THEN RAISE EXCEPTION 'precondition: legacy plan without planId'; END IF;
  IF pg_temp.idup('up_no_id')->'plan'->>'planId' IS NULL
     OR pg_temp.idup('up_no_id')->'plan'->'createdAt' IS DISTINCT FROM pg_temp.idup('legacy_no_id')->'plan'->'createdAt' THEN
    RAISE EXCEPTION 'precondition: the server core assigned a planId and kept createdAt';
  END IF;
END $$;

-- A legacy adaptation event recorded before the upgrade (for the undo check in 4.).
CREATE FUNCTION pg_temp.idup_event(p_before jsonb, p_applied jsonb, p_target text DEFAULT 'synthetic') RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO public.peki_adaptation_events(user_id, idempotency_key, rule_version, trigger, action, target_workout_id, reason_key, confidence,
    before_snapshot, after_snapshot, data_basis_keys, heuristic_keys, before_state, applied_state)
  VALUES ('aabbccdd-0000-4000-8000-0000000000e1', 'peki-adapt:synthetic-idup:' || md5(random()::text), '6.10.9.2', 'app_open', 'reduce_effort',
    p_target, 'synthetic', 'moderate', '{}'::jsonb, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb, p_before, p_applied)
  RETURNING id
$$;
CREATE TEMP TABLE idup_events AS SELECT 'legacy event before upgrade'::text AS label, pg_temp.idup_event(
  jsonb_set(pg_temp.idup('legacy_no_id'), '{plan,adjustments}', '[]'::jsonb), pg_temp.idup('legacy_no_id')) AS id;
GRANT SELECT ON idup_events TO service_role;

-- 1. Refused before any confirmation: every other path to the first planId.
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
SELECT pg_temp.expect($$SELECT public.peki_save_coach_state(pg_temp.idup('up_no_id'), pg_temp.state())$$, '22023', 'upgrade through the save path');
SELECT pg_temp.expect($$SELECT public.peki_save_coach_state(jsonb_set(pg_temp.state(), '{plan,planId}', '"f0000000-0000-4000-8000-0000000000f9"'), pg_temp.state())$$,
  '22023', 'legacy planId added through the save path', 'PEKI plan identity (planId, createdAt) changes only in an explicit plan replacement');
SELECT pg_temp.expect($$UPDATE public.peki_coach_state SET state = jsonb_set(state, '{plan,planId}', '"f0000000-0000-4000-8000-0000000000f9"')
  WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$$, '22023', 'legacy planId added by a table write');
SELECT pg_temp.as_admin();
DO $$ BEGIN
  -- A forged commit token (no matching preview) does not open the narrow identity case.
  PERFORM set_config('mylvl.peki_scientific_commit', gen_random_uuid()::text, true);
  PERFORM pg_temp.expect($q$UPDATE public.peki_coach_state SET state = pg_temp.idup('up_no_id') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$q$,
    '22023', 'forged token with the upgrade', 'scientific plans are only written through peki_scientific_commit');
  PERFORM pg_temp.expect($q$UPDATE public.peki_coach_state SET state = jsonb_set(state, '{plan,planId}', '"f0000000-0000-4000-8000-0000000000f9"')
    WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$q$, '22023', 'forged token with a legacy planId',
    'PEKI plan identity (planId, createdAt) changes only in an explicit plan replacement');
  PERFORM set_config('mylvl.peki_scientific_commit', '', true);
  IF pg_temp.state() IS DISTINCT FROM pg_temp.idup('legacy_no_id') THEN RAISE EXCEPTION 'a refused path changed the legacy plan'; END IF;
END $$;

-- 2. Preview -> confirm (service role, like the Edge Function). Two previews of the same legacy plan with different
--    server-assigned ids; a forged one with a changed createdAt; one of the wrong kind.
SELECT pg_temp.as_service();
DO $$ BEGIN
  IF pg_temp.store('req-idup-0001', 'upgrade', pg_temp.idup('legacy_no_id'), pg_temp.idup('up_no_id')) <> 'stored'
     OR pg_temp.store('req-idup-0002', 'upgrade', pg_temp.idup('legacy_no_id'), pg_temp.idup('up_no_id_other')) <> 'stored'
     OR pg_temp.store('req-idup-0004', 'upgrade', pg_temp.idup('legacy_no_id'), pg_temp.idup('forged_created')) <> 'stored' THEN
    RAISE EXCEPTION 'previews not stored';
  END IF;
END $$;
-- Wrong kind: a "revision" may never assign the first planId (refused when stored or at the latest when committed).
DO $$
DECLARE v_stored boolean := false;
BEGIN
  BEGIN
    v_stored := pg_temp.store('req-idup-0005', 'revision', pg_temp.idup('legacy_no_id'), pg_temp.idup('up_no_id')) = 'stored';
  EXCEPTION WHEN OTHERS THEN v_stored := false;
  END;
  IF v_stored THEN
    PERFORM pg_temp.expect($q$SELECT pg_temp.commit('req-idup-0005')$q$, '22023', 'planId assignment by a revision preview');
  END IF;
  IF pg_temp.state() IS DISTINCT FROM pg_temp.idup('legacy_no_id') THEN RAISE EXCEPTION 'the revision preview changed the plan'; END IF;
END $$;
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-idup-0004')$$, '22023', 'upgrade with a changed createdAt',
  'PEKI plan identity (planId, createdAt) changes only in an explicit plan replacement');
DO $$
DECLARE v jsonb; v_old jsonb := pg_temp.idup('legacy_no_id'); v_new jsonb;
BEGIN
  v := pg_temp.commit('req-idup-0001');
  v_new := pg_temp.state();
  IF v_new IS DISTINCT FROM pg_temp.idup('up_no_id') OR (v->'replayed') IS DISTINCT FROM 'false'::jsonb THEN RAISE EXCEPTION 'upgrade not committed: %', v; END IF;
  IF v_new->'plan'->>'planId' <> 'f0000000-0000-4000-8000-0000000000f1' THEN RAISE EXCEPTION 'server planId not stored'; END IF;
  IF v_new->'plan'->'createdAt' IS DISTINCT FROM v_old->'plan'->'createdAt' OR v_new->'history' IS DISTINCT FROM v_old->'history' THEN
    RAISE EXCEPTION 'createdAt or history changed';
  END IF;
  -- The completed workout with its feedback is byte-identical; every kept workout id is still there.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_old->'plan'->'weeks') w, jsonb_array_elements(w->'workouts') o
              WHERE o->>'status' <> 'planned' AND NOT EXISTS (
                SELECT 1 FROM jsonb_array_elements(v_new->'plan'->'weeks') nw, jsonb_array_elements(nw->'workouts') n WHERE n = o)) THEN
    RAISE EXCEPTION 'a completed workout or its feedback changed';
  END IF;
  -- Replay: same answer, nothing written again.
  v := pg_temp.commit('req-idup-0001');
  IF (v->'replayed') IS DISTINCT FROM 'true'::jsonb OR pg_temp.state() IS DISTINCT FROM v_new THEN RAISE EXCEPTION 'replay changed something: %', v; END IF;
END $$;
-- The second preview (other server id) is stale now: CAS on the stored legacy document; the planId never changes.
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-idup-0002')$$, 'MP409', 'second upgrade preview', 'stale_state');
DO $$ BEGIN
  IF pg_temp.state()->'plan'->>'planId' <> 'f0000000-0000-4000-8000-0000000000f1' THEN RAISE EXCEPTION 'the planId changed after the upgrade'; END IF;
END $$;

-- 3. After the upgrade the planId is immutable on every path.
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
SELECT pg_temp.expect($$SELECT public.peki_save_coach_state(jsonb_set(pg_temp.state(), '{plan,planId}', '"f0000000-0000-4000-8000-0000000000f9"'), pg_temp.state())$$,
  '22023', 'planId changed after the upgrade');
SELECT pg_temp.expect($$SELECT public.peki_save_coach_state(pg_temp.state() #- '{plan,planId}', pg_temp.state())$$, '22023', 'planId removed after the upgrade');

-- 4. Undo safety: the legacy event of the plan without id is stale; a forged undo back to the id-less legacy plan is refused.
SELECT pg_temp.as_admin();
-- The forged event targets a real open future workout of the upgraded plan, so peki_revert_adaptation reaches its write.
INSERT INTO idup_events SELECT 'forged undo of the upgrade', pg_temp.idup_event(pg_temp.idup('legacy_no_id'), pg_temp.state(), (
  SELECT x.value->>'id' FROM jsonb_array_elements(pg_temp.state()->'plan'->'weeks') w(value), jsonb_array_elements(w.value->'workouts') x(value)
   WHERE x.value->>'status' = 'planned' AND (x.value->>'date')::date > (now() AT TIME ZONE 'Europe/Zurich')::date ORDER BY x.value->>'date' LIMIT 1));
SELECT pg_temp.as_service();
DO $$
DECLARE v jsonb; v_now jsonb := pg_temp.state();
BEGIN
  v := public.peki_revert_adaptation('aabbccdd-0000-4000-8000-0000000000e1', (SELECT id FROM idup_events WHERE label = 'legacy event before upgrade'));
  IF v <> '{"status": "stale"}'::jsonb THEN RAISE EXCEPTION 'legacy undo after the upgrade: expected stale, got %', v; END IF;
  PERFORM pg_temp.expect(format('SELECT public.peki_revert_adaptation(%L, %L)', 'aabbccdd-0000-4000-8000-0000000000e1',
    (SELECT id FROM idup_events WHERE label = 'forged undo of the upgrade')), '22023', 'forged undo of the upgrade');
  IF pg_temp.state() IS DISTINCT FROM v_now THEN RAISE EXCEPTION 'an undo changed the upgraded plan'; END IF;
END $$;

-- 5. A legacy plan WITH a planId keeps it; a preview that would replace it is refused.
SELECT pg_temp.as_admin();
DELETE FROM public.peki_adaptation_events WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
SELECT pg_temp.idup_reset(pg_temp.idup('legacy_with_id'));
SELECT pg_temp.as_service();
DO $$ BEGIN
  IF pg_temp.store('req-idup-0006', 'upgrade', pg_temp.idup('legacy_with_id'), pg_temp.idup('forged_replaced')) <> 'stored'
     OR pg_temp.store('req-idup-0003', 'upgrade', pg_temp.idup('legacy_with_id'), pg_temp.idup('up_with_id')) <> 'stored' THEN
    RAISE EXCEPTION 'previews not stored';
  END IF;
END $$;
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-idup-0006')$$, '22023', 'existing planId replaced in an upgrade');
DO $$ BEGIN
  PERFORM pg_temp.commit('req-idup-0003');
  IF pg_temp.state() IS DISTINCT FROM pg_temp.idup('up_with_id') OR pg_temp.state()->'plan'->>'planId' <> 'f0000000-0000-4000-8000-0000000000e0' THEN
    RAISE EXCEPTION 'upgrade with an existing planId';
  END IF;
END $$;

-- Restore e1's earlier row for any later file.
SELECT pg_temp.as_admin();
SELECT pg_temp.idup_reset((SELECT state FROM idup_restore));
SELECT 'peki scientific upgrade without planId: first planId assigned once by the server, every other identity change refused' AS result;
