\set ON_ERROR_STOP on
-- Phase 9.5d.6a (Codex P2 on a928ab5): completing a workout of a scientific 2.x plan with a Garmin history import
-- ("garmin-import:<provider_activity_id>", no MYLVL activity row, never EXP) through the regular save path
-- peki_save_coach_state. DRAFT proposal on the disposable CI database only. Runs in the SAME psql session after the
-- generated fixtures, tests/fixtures/peki-scientific-server-assertions.sql and
-- tests/fixtures/peki-scientific-legacy-path-assertions.sql (user e1 then holds a committed 2.x plan; user e2 exists).
-- Synthetic data only. No activity row is created, no EXP table is touched, the Garmin import rows are only read.
-- Covers: an eligible import links; completion with feedback without a link; foreign, unknown and manipulated ids;
-- merged imports (an activities row exists: link that activity through peki_complete_linked_workout instead);
-- Garmin/screenshot duplicates (flagged, under review, or an unlinked MYLVL run of the same day that looks the same);
-- non-running, partial, implausible and future imports; one run for two workouts; a later merge cannot count the run
-- twice; the activity basis of plan creation and adaptation still contains the import; legacy 1.1.0 is unchanged.

SELECT pg_temp.as_admin();
CREATE TEMP TABLE gl_base AS SELECT pg_temp.state() AS state;
DO $$ BEGIN
  IF (SELECT state->'plan'->>'engineVersion' FROM gl_base) NOT LIKE '2.%' THEN RAISE EXCEPTION 'precondition: e1 holds a 2.x plan'; END IF;
END $$;
GRANT SELECT ON gl_base TO authenticated, service_role;
-- Synthetic Garmin history imports (history only, no EXP). e1's MYLVL runs lie 1–5 days back (45 min, 8 km).
INSERT INTO public.garmin_activity_imports(user_id, provider_activity_id, activity_type, started_at, duration_seconds, distance_meters,
  data_quality, linked_activity_id, exp_award_status, possible_duplicate_count) VALUES
  ('aabbccdd-0000-4000-8000-0000000000e1', 'gl-ok-1', 'running', now() - interval '10 days', 3300, 10000, 'complete', NULL, 'history_only', 0),
  ('aabbccdd-0000-4000-8000-0000000000e1', 'gl-ok-2', 'running', now() - interval '12 days', 2700, 7000, 'complete', NULL, 'history_only', 0),
  ('aabbccdd-0000-4000-8000-0000000000e1', 'gl-merged', 'running', now() - interval '3 days', 2700, 8000, 'complete', 'e1e1e1e1-0000-4000-8000-000000000003', 'duplicate_suppressed', 0),
  ('aabbccdd-0000-4000-8000-0000000000e1', 'gl-flagged', 'running', now() - interval '14 days', 3000, 9000, 'complete', NULL, 'history_only', 1),
  ('aabbccdd-0000-4000-8000-0000000000e1', 'gl-review', 'running', now() - interval '15 days', 3000, 9000, 'complete', NULL, 'duplicate_review', 0),
  ('aabbccdd-0000-4000-8000-0000000000e1', 'gl-same-run', 'running', now() - interval '1 day' + interval '5 minutes', 2760, 8050, 'complete', NULL, 'history_only', 0),
  ('aabbccdd-0000-4000-8000-0000000000e1', 'gl-cycling', 'cycling', now() - interval '16 days', 3600, 25000, 'complete', NULL, 'history_only', 0),
  ('aabbccdd-0000-4000-8000-0000000000e1', 'gl-partial', 'running', now() - interval '17 days', 3000, 9000, 'partial', NULL, 'history_only', 0),
  ('aabbccdd-0000-4000-8000-0000000000e1', 'gl-implausible', 'running', now() - interval '18 days', 60, 9000, 'complete', NULL, 'history_only', 0),
  ('aabbccdd-0000-4000-8000-0000000000e1', 'gl-future', 'running', now() + interval '3 days', 3000, 9000, 'complete', NULL, 'history_only', 0),
  ('aabbccdd-0000-4000-8000-0000000000e2', 'gl-foreign', 'running', now() - interval '10 days', 3300, 10000, 'complete', NULL, 'history_only', 0);

-- The n-th open workout of the plan completed with feedback (and the link, when given) plus the one checked audit
-- entry the client appends – exactly what PekiPage.finish() sends through peki_save_coach_state.
CREATE FUNCTION pg_temp.gl_complete(p_state jsonb, p_nth int, p_link text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_wi int; v_ji int; v_w jsonb; v_next jsonb;
BEGIN
  SELECT w.ord - 1, x.ord - 1, x.value INTO v_wi, v_ji, v_w
    FROM jsonb_array_elements(p_state->'plan'->'weeks') WITH ORDINALITY w(value, ord),
         jsonb_array_elements(w.value->'workouts') WITH ORDINALITY x(value, ord)
   WHERE x.value->>'status' = 'planned' AND x.value->>'kind' <> 'race'
   ORDER BY x.value->>'date', w.ord, x.ord OFFSET p_nth - 1 LIMIT 1;
  IF v_w IS NULL THEN RAISE EXCEPTION 'no open workout %', p_nth; END IF;
  v_w := v_w || jsonb_build_object('status', 'completed',
    'feedback', jsonb_build_object('rpe', 4, 'recovery', 'normal', 'pain', 'none', 'savedAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
  IF p_link IS NOT NULL THEN v_w := v_w || jsonb_build_object('linkedActivityId', p_link); END IF;
  v_next := jsonb_set(p_state, array['plan', 'weeks', v_wi::text, 'workouts', v_ji::text], v_w);
  RETURN jsonb_set(v_next, '{plan,adjustments}', (v_next->'plan'->'adjustments') || jsonb_build_array(jsonb_build_object(
    'id', gen_random_uuid(), 'createdAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'reason', 'keep_plan', 'change', 'Synthetic completion.')));
END $$;
CREATE FUNCTION pg_temp.gl_save(p_next jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.peki_save_coach_state(p_next, pg_temp.state())
$$;
CREATE FUNCTION pg_temp.gl_workout_of(p_state jsonb, p_link text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT o FROM jsonb_array_elements(p_state->'plan'->'weeks') w, jsonb_array_elements(w->'workouts') o WHERE o->>'linkedActivityId' = p_link
$$;
-- The proposal's mask helper has no client EXECUTE (see the function security assertions); read it as the owner.
CREATE FUNCTION pg_temp.gl_mask(p_state jsonb) RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$ SELECT public.peki_scientific_mask(p_state) $$;
CREATE FUNCTION pg_temp.gl_admin_count(p_sql text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE v bigint; BEGIN EXECUTE p_sql INTO v; RETURN v; END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated, service_role;
CREATE TEMP TABLE gl_counts AS SELECT
  pg_temp.gl_admin_count('SELECT count(*) FROM public.activities') AS activities,
  pg_temp.gl_admin_count('SELECT count(*) FROM public.peki_activity_links') AS links;
GRANT SELECT ON gl_counts TO authenticated, service_role;

-- 1. As the signed-in user e1 (regular client path).
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
-- 1a. Refused: every ineligible or manipulated link. Nothing is written.
DO $$
DECLARE r record; v_before jsonb := pg_temp.state();
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('unknown import', 'garmin-import:gl-does-not-exist'),
      ('foreign import (other user)', 'garmin-import:gl-foreign'),
      ('manipulated prefix', 'garmin-import:gl-ok-1:x'),
      ('manipulated case', 'Garmin-import:gl-ok-1'),
      ('raw provider id without prefix', 'gl-ok-1'),
      ('random uuid without link row', 'e1e1e1e1-0000-4000-8000-0000000000ff'),
      ('own activity without link row', 'e1e1e1e1-0000-4000-8000-000000000004'),
      ('merged import (activities row exists)', 'garmin-import:gl-merged'),
      ('flagged possible duplicate', 'garmin-import:gl-flagged'),
      ('duplicate under review', 'garmin-import:gl-review'),
      ('same run as a MYLVL screenshot/manual run', 'garmin-import:gl-same-run'),
      ('not a run', 'garmin-import:gl-cycling'),
      ('partial record', 'garmin-import:gl-partial'),
      ('implausible pace', 'garmin-import:gl-implausible'),
      ('future import', 'garmin-import:gl-future')) t(label, link)
  LOOP
    PERFORM pg_temp.expect(format('SELECT pg_temp.gl_save(pg_temp.gl_complete(pg_temp.state(), 1, %L))', r.link), '22023', r.label);
  END LOOP;
  IF pg_temp.state() IS DISTINCT FROM v_before THEN RAISE EXCEPTION 'a refused link changed the plan'; END IF;
END $$;
-- 1b. Allowed: completion with feedback and no link (self-reported).
DO $$
DECLARE v jsonb;
BEGIN
  BEGIN
    v := pg_temp.gl_save(pg_temp.gl_complete(pg_temp.state(), 1, NULL));
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.state()->'plan'->'weeks') w, jsonb_array_elements(w->'workouts') o
                    WHERE o->>'status' = 'completed' AND o ? 'feedback' AND NOT o ? 'linkedActivityId') THEN
      RAISE EXCEPTION 'self-reported completion not stored';
    END IF;
    RAISE EXCEPTION 'rollback' USING errcode = 'MP200';
  EXCEPTION WHEN SQLSTATE 'MP200' THEN NULL;
  END;
END $$;
-- 1c. Allowed: an eligible own Garmin history import is linked with feedback, without a link row or activity row.
DO $$
DECLARE v_before jsonb := pg_temp.state(); v_w jsonb;
BEGIN
  PERFORM pg_temp.gl_save(pg_temp.gl_complete(pg_temp.state(), 1, 'garmin-import:gl-ok-1'));
  v_w := pg_temp.gl_workout_of(pg_temp.state(), 'garmin-import:gl-ok-1');
  IF v_w IS NULL OR v_w->>'status' <> 'completed' OR NOT v_w ? 'feedback' THEN RAISE EXCEPTION 'Garmin history link not stored: %', v_w; END IF;
  IF pg_temp.gl_admin_count('SELECT count(*) FROM public.activities') <> (SELECT activities FROM gl_counts)
     OR pg_temp.gl_admin_count('SELECT count(*) FROM public.peki_activity_links') <> (SELECT links FROM gl_counts) THEN
    RAISE EXCEPTION 'a Garmin history link created an activity or link row';
  END IF;
  -- Workout ids, the rest of the plan and the history are unchanged.
  IF pg_temp.gl_mask(pg_temp.state()) IS DISTINCT FROM pg_temp.gl_mask(v_before) THEN
    RAISE EXCEPTION 'the plan changed beyond status, link and feedback';
  END IF;
END $$;
-- 1d. Refused: the same import for a second workout, and changing or removing the stored link.
SELECT pg_temp.expect($$SELECT pg_temp.gl_save(pg_temp.gl_complete(pg_temp.state(), 1, 'garmin-import:gl-ok-1'))$$, '22023', 'one import for two workouts',
  'a run is linked to at most one scientific workout');
SELECT pg_temp.expect($$SELECT pg_temp.gl_save(jsonb_set(pg_temp.state(), '{plan,weeks}', (
    SELECT jsonb_agg(jsonb_set(w, '{workouts}', (SELECT coalesce(jsonb_agg(CASE WHEN o->>'linkedActivityId' = 'garmin-import:gl-ok-1'
      THEN o || '{"linkedActivityId": "garmin-import:gl-ok-2"}' ELSE o END ORDER BY i), '[]') FROM jsonb_array_elements(w->'workouts') WITH ORDINALITY x(o, i))) ORDER BY j)
    FROM jsonb_array_elements(pg_temp.state()->'plan'->'weeks') WITH ORDINALITY y(w, j))))$$, '22023', 'stored Garmin link changed');
SELECT pg_temp.expect($$SELECT pg_temp.gl_save(jsonb_set(pg_temp.state(), '{plan,weeks}', (
    SELECT jsonb_agg(jsonb_set(w, '{workouts}', (SELECT coalesce(jsonb_agg(o - 'linkedActivityId' ORDER BY i), '[]') FROM jsonb_array_elements(w->'workouts') WITH ORDINALITY x(o, i))) ORDER BY j)
    FROM jsonb_array_elements(pg_temp.state()->'plan'->'weeks') WITH ORDINALITY y(w, j))))$$, '22023', 'stored Garmin link removed');
-- 1e. A second eligible import links another workout.
SELECT pg_temp.gl_save(pg_temp.gl_complete(pg_temp.state(), 1, 'garmin-import:gl-ok-2')) IS NOT NULL AS second_garmin_link;

-- 2. A Garmin activity WITH an activities row keeps the existing locked RPC path (link row first).
DO $$
DECLARE v_id text;
BEGIN
  SELECT o->>'id' INTO v_id FROM jsonb_array_elements(pg_temp.state()->'plan'->'weeks') w, jsonb_array_elements(w->'workouts') o
   WHERE o->>'status' = 'planned' AND o->>'kind' <> 'race' ORDER BY o->>'date' LIMIT 1;
  BEGIN
    PERFORM public.peki_complete_linked_workout('e1e1e1e1-0000-4000-8000-000000000003', v_id, '{"rpe": 5, "recovery": "normal", "pain": "none"}');
    IF pg_temp.gl_workout_of(pg_temp.state(), 'e1e1e1e1-0000-4000-8000-000000000003')->>'id' IS DISTINCT FROM v_id THEN RAISE EXCEPTION 'RPC link not stored'; END IF;
    RAISE EXCEPTION 'rollback' USING errcode = 'MP200';
  EXCEPTION WHEN SQLSTATE 'MP200' THEN NULL;
  END;
END $$;

-- 3. A later merge of a linked import into a MYLVL activity cannot count the same run twice.
SELECT pg_temp.as_admin();
INSERT INTO public.activities(id, user_id, activity_type, validation_status, activity_date, duration_minutes, distance_km, source)
VALUES ('e1e1e1e1-0000-4000-8000-0000000000a1', 'aabbccdd-0000-4000-8000-0000000000e1', 'running', 'user_confirmed', now() - interval '10 days', 55, 10, 'screenshot');
UPDATE public.garmin_activity_imports SET linked_activity_id = 'e1e1e1e1-0000-4000-8000-0000000000a1'
 WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1' AND provider_activity_id = 'gl-ok-1';
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
DO $$
DECLARE v_id text; v_before jsonb := pg_temp.state();
BEGIN
  SELECT o->>'id' INTO v_id FROM jsonb_array_elements(pg_temp.state()->'plan'->'weeks') w, jsonb_array_elements(w->'workouts') o
   WHERE o->>'status' = 'planned' AND o->>'kind' <> 'race' ORDER BY o->>'date' LIMIT 1;
  PERFORM pg_temp.expect(format($q$SELECT public.peki_complete_linked_workout('e1e1e1e1-0000-4000-8000-0000000000a1', %L, '{"rpe": 5, "recovery": "normal", "pain": "none"}')$q$, v_id),
    '22023', 'merged run linked twice', 'a run is linked to at most one scientific workout');
  IF pg_temp.state() IS DISTINCT FROM v_before THEN RAISE EXCEPTION 'the refused double link changed the plan'; END IF;
END $$;
SELECT pg_temp.as_admin();
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.peki_activity_links WHERE activity_id = 'e1e1e1e1-0000-4000-8000-0000000000a1') THEN
    RAISE EXCEPTION 'the refused double link left a link row';
  END IF;
END $$;

-- 4. The history import still counts for plan creation and adaptation: the activity basis the server core reads
--    (peki_read_activity_basis, fingerprinted in previews and re-checked at commit) contains it.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.peki_read_activity_basis('aabbccdd-0000-4000-8000-0000000000e1', now() - interval '62 days')->'imports') i
                  WHERE i->>'provider_activity_id' = 'gl-ok-2') THEN
    RAISE EXCEPTION 'the Garmin history import is missing from the activity basis';
  END IF;
END $$;

-- 5. Legacy 1.1.0 plans are unchanged: the guard does not apply, a Garmin history link is saved as before.
DO $$
DECLARE v_legacy jsonb := (SELECT doc FROM sci_fx WHERE name = 'legacy_replace') - 'history' || '{"history": []}';
BEGIN
  BEGIN
    DELETE FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e2';
    PERFORM set_config('request.jwt.claim.sub', 'aabbccdd-0000-4000-8000-0000000000e2', true);
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    SET LOCAL ROLE authenticated;
    PERFORM public.peki_save_coach_state(v_legacy, NULL);
    PERFORM public.peki_save_coach_state(pg_temp.gl_complete(v_legacy, 1, 'garmin-import:gl-foreign'), v_legacy);
    RESET ROLE;
    IF NOT EXISTS (SELECT 1 FROM public.peki_coach_state s, jsonb_array_elements(s.state->'plan'->'weeks') w, jsonb_array_elements(w->'workouts') o
                    WHERE s.user_id = 'aabbccdd-0000-4000-8000-0000000000e2' AND o->>'linkedActivityId' = 'garmin-import:gl-foreign') THEN
      RAISE EXCEPTION 'legacy Garmin history link not stored';
    END IF;
    RAISE EXCEPTION 'rollback' USING errcode = 'MP200';
  EXCEPTION WHEN SQLSTATE 'MP200' THEN NULL;
  END;
END $$;

-- Clean up the synthetic rows of this file (state of e1 back to the committed plan).
SELECT pg_temp.as_admin();
ALTER TABLE public.peki_coach_state DISABLE TRIGGER peki_coach_state_guard_scientific;
UPDATE public.peki_coach_state SET state = (SELECT state FROM gl_base) WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
ALTER TABLE public.peki_coach_state ENABLE TRIGGER peki_coach_state_guard_scientific;
DELETE FROM public.garmin_activity_imports WHERE provider_activity_id LIKE 'gl-%';
DELETE FROM public.activities WHERE id = 'e1e1e1e1-0000-4000-8000-0000000000a1';
SELECT 'peki scientific 2.x completion with Garmin history imports: eligible links stored, everything else refused' AS result;
