\set ON_ERROR_STOP on
-- Phase 9.5d.5: the legacy automation path (peki-adaptive v7 as deployed today: RPCs peki_apply_adaptation and
-- peki_revert_adaptation) against a scientific 2.x plan, with the DRAFT proposal supabase/proposals/
-- peki_scientific_server_9_5d5.sql applied. Disposable CI database only (never production). Runs in the SAME psql
-- session right after the generated fixtures and tests/fixtures/peki-scientific-server-assertions.sql (reuses their
-- pg_temp helpers for user e1, pilot mode, grant and opt-in). Synthetic data only.
-- Shows: (1) the adaptations are otherwise applicable (accepted with the guard switched off, rolled back);
-- (2) with the guard they are refused, write nothing (plan, updated_at, adjustment log, events) and a retry is
-- refused again; (3) each half of the change is refused on every write path; (4) undo: a legacy event from before
-- the upgrade is stale, forged events that would downgrade or restructure the 2.x plan are refused, nothing is written.

SELECT pg_temp.as_admin();
DELETE FROM public.peki_adaptation_events WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
DELETE FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
-- The 2.x plan carries the personal automation flag, so the legacy RPC does not stop early with "disabled".
CREATE TEMP TABLE la_doc AS
  SELECT jsonb_set(doc, '{plan,profile,automaticAdaptationEnabled}', 'true'::jsonb) AS doc FROM sci_fx WHERE name = 'plan_a';
GRANT ALL ON la_doc TO service_role, authenticated;
CREATE FUNCTION pg_temp.updated_at() RETURNS timestamptz LANGUAGE sql SECURITY DEFINER AS $$
  SELECT updated_at FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'
$$;
CREATE FUNCTION pg_temp.event_count() RETURNS bigint LANGUAGE sql SECURITY DEFINER AS $$
  SELECT count(*) FROM public.peki_adaptation_events WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'
$$;
-- Builds exactly what the legacy rules would send: one changed future workout (only legacy fields), the matching
-- weekly plannedKm, one appended legacy audit entry with id = idempotency key, and a complete v7 event.
CREATE FUNCTION pg_temp.legacy_attempt(p_state jsonb, p_action text, OUT next_state jsonb, OUT event jsonb, OUT target text)
LANGUAGE plpgsql AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Europe/Zurich')::date;
  v_wi int; v_ji int; v_w jsonb; v_new jsonb; v_old_km numeric; v_new_km numeric; v_old_min numeric; v_new_min numeric;
  v_key text := 'peki-adapt:synthetic:' || p_action || ':' || md5(random()::text);
  v_since timestamptz := date_trunc('day', now()) - interval '62 days';
BEGIN
  SELECT w.ord - 1, x.ord - 1, x.value INTO v_wi, v_ji, v_w
    FROM jsonb_array_elements(p_state->'plan'->'weeks') WITH ORDINALITY w(value, ord),
         jsonb_array_elements(w.value->'workouts') WITH ORDINALITY x(value, ord)
   WHERE w.value->>'phase' IN ('base', 'build') AND x.value->>'status' = 'planned'
     AND (x.value->>'date')::date > v_today + 1
     AND x.value->>'kind' = CASE p_action WHEN 'progress_long_run' THEN 'long' ELSE 'easy' END
   ORDER BY w.ord, x.ord LIMIT 1;
  IF v_w IS NULL THEN RAISE EXCEPTION 'no eligible synthetic workout for %', p_action; END IF;
  v_old_km := (v_w->>'distanceKm')::numeric; v_old_min := (v_w->>'durationMinutes')::numeric;
  IF p_action = 'progress_long_run' THEN
    v_new_km := v_old_km + 0.2; v_new_min := v_old_min + 1;               -- +0.2 km (<3 %), effort unchanged
    v_new := v_w || jsonb_build_object('distanceKm', v_new_km, 'durationMinutes', v_new_min);
  ELSE
    v_new_km := round(v_old_km * 0.9, 1); v_new_min := floor(v_old_min * 0.9); -- -10 %, effort easy
    v_new := v_w || jsonb_build_object('distanceKm', v_new_km, 'durationMinutes', v_new_min, 'effort', 'easy');
  END IF;
  target := v_w->>'id';
  next_state := jsonb_set(p_state, array['plan','weeks',v_wi::text,'workouts',v_ji::text], v_new);
  next_state := jsonb_set(next_state, array['plan','weeks',v_wi::text,'plannedKm'],
    to_jsonb((p_state->'plan'->'weeks'->v_wi->>'plannedKm')::numeric + (v_new_km - v_old_km)));
  next_state := jsonb_set(next_state, '{plan,adjustments}', (p_state->'plan'->'adjustments') ||
    jsonb_build_array(jsonb_build_object('id', v_key, 'createdAt', now(), 'reason', 'Synthetic legacy adaptation', 'change', 'x')));
  event := jsonb_build_object('idempotencyKey', v_key, 'ruleVersion', '6.10.9.2', 'trigger', 'app_open', 'action', p_action,
    'targetWorkoutId', target, 'reasonKey', 'synthetic', 'confidence', 'moderate',
    'before', jsonb_build_object('date', v_w->'date', 'distanceKm', v_w->'distanceKm', 'effort', v_w->'effort', 'durationMinutes', v_w->'durationMinutes'),
    'after', jsonb_build_object('date', v_new->'date', 'distanceKm', v_new->'distanceKm', 'effort', v_new->'effort', 'durationMinutes', v_new->'durationMinutes'),
    'dataBasisKeys', '[]'::jsonb, 'heuristicKeys', '[]'::jsonb, 'evidenceClaimIds', '[]'::jsonb, 'basePlanFingerprint', 'synthetic',
    'activityBasis', jsonb_build_object('since', v_since, 'fingerprint', pg_temp.fingerprint(v_since)));
END $$;
CREATE FUNCTION pg_temp.apply(p_next jsonb, p_event jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.peki_apply_adaptation('aabbccdd-0000-4000-8000-0000000000e1', pg_temp.state(), pg_temp.updated_at(),
    p_event->>'idempotencyKey', p_next, p_event)
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated, service_role;

-- 1. A real 2.x plan for e1, written through the official preview -> commit path (pilot, grant and opt-in are active
--    from the assertions run).
SELECT pg_temp.as_service();
DO $$ BEGIN
  IF pg_temp.store('req-legacy-0001', 'create', NULL, (SELECT doc FROM la_doc)) <> 'stored' THEN RAISE EXCEPTION 'store'; END IF;
  PERFORM pg_temp.commit('req-legacy-0001');
  IF pg_temp.state() <> (SELECT doc FROM la_doc) THEN RAISE EXCEPTION '2.x plan not committed'; END IF;
  IF pg_temp.state()->'plan'->>'engineVersion' NOT LIKE '2.%' THEN RAISE EXCEPTION 'not a 2.x plan'; END IF;
END $$;

-- 2. Control: without the guard trigger the same requests are accepted by peki_apply_adaptation ("applied"), i.e.
--    they are valid, otherwise applicable legacy adaptations. Rolled back (probe MP200), nothing persists.
SELECT pg_temp.as_admin();
DO $$
DECLARE r record; v jsonb; a text;
BEGIN
  FOREACH a IN ARRAY array['progress_long_run', 'reduce_effort'] LOOP
    BEGIN
      ALTER TABLE public.peki_coach_state DISABLE TRIGGER peki_coach_state_guard_scientific;
      PERFORM set_config('request.jwt.claim.role', 'service_role', true);
      r := pg_temp.legacy_attempt(pg_temp.state(), a);
      v := pg_temp.apply(r.next_state, r.event);
      IF v->>'status' <> 'applied' THEN RAISE EXCEPTION 'control %: expected applied, got %', a, v; END IF;
      RAISE NOTICE 'control % without guard: % (workout %)', a, v->>'status', r.target;
      RAISE EXCEPTION 'probe rollback' USING errcode = 'MP200';
    EXCEPTION WHEN SQLSTATE 'MP200' THEN NULL;
    END;
  END LOOP;
  IF (SELECT tgenabled FROM pg_trigger WHERE tgname = 'peki_coach_state_guard_scientific') <> 'O' THEN RAISE EXCEPTION 'guard not re-enabled'; END IF;
  IF pg_temp.event_count() <> 0 OR pg_temp.state() <> (SELECT doc FROM la_doc) THEN RAISE EXCEPTION 'control probe leaked'; END IF;
END $$;

-- 3. With the guard (proposal as it would be applied): the legacy apply path is refused and writes nothing –
--    neither workout prescriptions nor the adjustment history nor an adaptation event. A retry with the same key
--    fails again (no "duplicate"/"applied" answer, because the event insert was rolled back with the statement).
SELECT pg_temp.as_service();
CREATE TEMP TABLE la_before AS SELECT pg_temp.state() AS state, pg_temp.updated_at() AS updated_at;
DO $$
DECLARE r record; a text; i int;
BEGIN
  FOREACH a IN ARRAY array['progress_long_run', 'reduce_effort'] LOOP
    r := pg_temp.legacy_attempt(pg_temp.state(), a);
    FOR i IN 1..2 LOOP
      PERFORM pg_temp.expect(format('SELECT pg_temp.apply(%L::jsonb, %L::jsonb)', r.next_state, r.event), '22023',
        format('legacy %s on 2.x (attempt %s)', a, i),
        'a scientific plan only changes workout status, links and feedback outside peki_scientific_commit');
    END LOOP;
    RAISE NOTICE 'guarded % on workout %: refused with 22023 (twice)', a, r.target;
  END LOOP;
  IF pg_temp.state() <> (SELECT state FROM la_before) THEN RAISE EXCEPTION 'state changed'; END IF;
  IF pg_temp.updated_at() <> (SELECT updated_at FROM la_before) THEN RAISE EXCEPTION 'updated_at changed'; END IF;
  IF pg_temp.state()->'plan'->'adjustments' <> (SELECT state->'plan'->'adjustments' FROM la_before) THEN RAISE EXCEPTION 'adjustments changed'; END IF;
  IF pg_temp.event_count() <> 0 THEN RAISE EXCEPTION 'adaptation event persisted'; END IF;
END $$;
-- 4. Same refusal when only the adjustment log or only a workout prescription would change (each half on its own).
DO $$
DECLARE r record; v_only_log jsonb; v_only_workout jsonb;
BEGIN
  r := pg_temp.legacy_attempt(pg_temp.state(), 'progress_long_run');
  v_only_workout := jsonb_set(r.next_state, '{plan,adjustments}', pg_temp.state()->'plan'->'adjustments');
  v_only_log := jsonb_set(pg_temp.state(), '{plan,adjustments}', r.next_state->'plan'->'adjustments');
  -- user save path (the browser's RPC), as user e1
  PERFORM pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
  PERFORM pg_temp.expect(format($q$SELECT public.peki_save_coach_state(%L::jsonb, pg_temp.state())$q$, v_only_workout), '22023', 'workout change via save path');
  PERFORM pg_temp.expect(format($q$SELECT public.peki_save_coach_state(%L::jsonb, pg_temp.state())$q$, v_only_log), '22023', 'reserved log entry via save path');
  PERFORM pg_temp.as_service();
  -- service_role has no table write grant at all (42501); as table owner (bypasses grants, not the trigger):
  PERFORM pg_temp.expect(format($q$UPDATE public.peki_coach_state SET state = %L::jsonb WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$q$, v_only_log), '42501', 'service_role table write');
  PERFORM pg_temp.as_admin();
  PERFORM pg_temp.expect(format($q$UPDATE public.peki_coach_state SET state = %L::jsonb WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$q$, v_only_log), '22023', 'reserved log entry via table write');
  PERFORM pg_temp.expect(format($q$UPDATE public.peki_coach_state SET state = %L::jsonb WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$q$, v_only_workout), '22023', 'workout change via table write');
  PERFORM pg_temp.as_service();
  IF pg_temp.state() <> (SELECT state FROM la_before) OR pg_temp.event_count() <> 0 THEN RAISE EXCEPTION 'partial write'; END IF;
END $$;
-- 5. Undo (peki_revert_adaptation, service role) against the 2.x plan.
SELECT pg_temp.as_admin();
CREATE FUNCTION pg_temp.insert_event(p_before jsonb, p_applied jsonb, p_target text) RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO public.peki_adaptation_events(user_id, idempotency_key, rule_version, trigger, action, target_workout_id, reason_key, confidence,
    before_snapshot, after_snapshot, data_basis_keys, heuristic_keys, before_state, applied_state)
  VALUES ('aabbccdd-0000-4000-8000-0000000000e1', 'peki-adapt:synthetic-undo:' || md5(random()::text), '6.10.9.2', 'app_open', 'reduce_effort',
    p_target, 'synthetic', 'moderate', '{}'::jsonb, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb, p_before, p_applied)
  RETURNING id
$$;
CREATE TEMP TABLE la_undo(label text, id uuid);
GRANT SELECT ON la_undo TO service_role;
DO $$
DECLARE r record; v_legacy jsonb := (SELECT doc FROM sci_fx WHERE name = 'legacy_replace'); v_legacy_target text; v_same_id jsonb; v_changed jsonb;
BEGIN
  SELECT x.value->>'id' INTO v_legacy_target FROM jsonb_array_elements(v_legacy->'plan'->'weeks') w(value), jsonb_array_elements(w.value->'workouts') x(value)
   WHERE x.value->>'status' = 'planned' AND (x.value->>'date')::date > (now() AT TIME ZONE 'Europe/Zurich')::date + 1 LIMIT 1;
  r := pg_temp.legacy_attempt(pg_temp.state(), 'progress_long_run');
  -- (a) a real-looking legacy event of the earlier 1.x plan (applied before the upgrade, never undone)
  INSERT INTO la_undo VALUES ('legacy event before upgrade', pg_temp.insert_event(v_legacy, jsonb_set(v_legacy, '{plan,adjustments}',
    (v_legacy->'plan'->'adjustments') || '[{"id":"peki-adapt:synthetic-old","createdAt":"2026-12-01T08:00:00Z","reason":"x","change":"x"}]'::jsonb), v_legacy_target));
  -- (b) forged: applied state = the current 2.x plan, before state = a 1.x plan with the SAME plan identity (downgrade)
  v_same_id := jsonb_set(jsonb_set(v_legacy, '{plan,planId}', pg_temp.state()->'plan'->'planId'), '{plan,createdAt}', pg_temp.state()->'plan'->'createdAt');
  INSERT INTO la_undo VALUES ('forged downgrade', pg_temp.insert_event(v_same_id, pg_temp.state(), r.target));
  -- (c) forged: applied state = the current 2.x plan, before state = the 2.x plan with a changed workout
  v_changed := jsonb_set(r.next_state, '{plan,adjustments}', pg_temp.state()->'plan'->'adjustments');
  INSERT INTO la_undo VALUES ('forged structural change', pg_temp.insert_event(v_changed, pg_temp.state(), r.target));
END $$;
SELECT pg_temp.as_service();
DO $$
DECLARE v jsonb;
BEGIN
  v := public.peki_revert_adaptation('aabbccdd-0000-4000-8000-0000000000e1', (SELECT id FROM la_undo WHERE label = 'legacy event before upgrade'));
  IF v <> '{"status": "stale"}'::jsonb THEN RAISE EXCEPTION 'legacy undo after upgrade: expected stale, got %', v; END IF;
  PERFORM pg_temp.expect(format('SELECT public.peki_revert_adaptation(%L, %L)', 'aabbccdd-0000-4000-8000-0000000000e1',
    (SELECT id FROM la_undo WHERE label = 'forged downgrade')), '22023', 'forged downgrade undo', 'a scientific plan is not downgraded');
  PERFORM pg_temp.expect(format('SELECT public.peki_revert_adaptation(%L, %L)', 'aabbccdd-0000-4000-8000-0000000000e1',
    (SELECT id FROM la_undo WHERE label = 'forged structural change')), '22023', 'forged structural undo',
    'a scientific plan only changes workout status, links and feedback outside peki_scientific_commit');
  IF pg_temp.state() <> (SELECT state FROM la_before) OR pg_temp.updated_at() <> (SELECT updated_at FROM la_before) THEN RAISE EXCEPTION 'undo changed the 2.x plan'; END IF;
END $$;
SELECT pg_temp.as_admin();
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.peki_adaptation_events e JOIN la_undo u ON u.id = e.id WHERE e.reverted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'an undo of the 2.x plan was recorded as reverted';
  END IF;
END $$;
SELECT 'peki legacy automation vs scientific 2.x plan: apply and undo refused, nothing written' AS result;
