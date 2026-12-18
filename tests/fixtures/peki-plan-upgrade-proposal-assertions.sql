\set ON_ERROR_STOP on
-- Phase 9.5d.2: the DRAFT RPC supabase/proposals/peki_plan_upgrade_9_5d2.sql on the disposable CI database
-- only (never production). Synthetic data only. Runs after the PEKI migrations and the proposal file.

INSERT INTO auth.users(id) VALUES ('aabbccdd-0000-4000-8000-0000000000e1') ON CONFLICT DO NOTHING;
INSERT INTO public.activities(id, user_id, activity_type, validation_status)
VALUES ('e1e1e1e1-0000-4000-8000-000000000001', 'aabbccdd-0000-4000-8000-0000000000e1', 'running', 'verified');

CREATE FUNCTION pg_temp.w(p_id text, p_offset integer, p_status text DEFAULT 'planned', p_kind text DEFAULT 'easy') RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_build_object('id', p_id, 'date', (current_date + p_offset)::text, 'week', 1, 'kind', p_kind, 'title', 'Synthetic',
    'distanceKm', 6, 'structure', 'Easy', 'effort', 'Easy RPE 3', 'purpose', 'Training', 'status', p_status)
$$;
CREATE FUNCTION pg_temp.state(p_workouts jsonb, p_adjustments jsonb DEFAULT '[]'::jsonb, p_version text DEFAULT '1.1.0') RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_build_object('schemaVersion', 1, 'history', '[]'::jsonb, 'plan', jsonb_build_object(
    'planId', '11111111-2222-4333-8444-555555555555', 'engineVersion', p_version, 'createdAt', '2026-11-01T00:00:00Z',
    'profile', jsonb_build_object('eventName', 'Synthetic', 'eventDate', (current_date + 40)::text),
    'warnings', '[]'::jsonb, 'adjustments', p_adjustments,
    'weeks', jsonb_build_array(jsonb_build_object('number', 1, 'startsOn', (current_date - 6)::text, 'endsOn', (current_date + 20)::text,
      'phase', 'base', 'plannedKm', 18, 'objective', 'Base', 'workouts', p_workouts))))
$$;

-- Old document: a completed, linked past run; an adapted future run; two open future runs.
CREATE TEMP TABLE fx(name text PRIMARY KEY, doc jsonb);
GRANT ALL ON fx TO authenticated;
INSERT INTO fx VALUES ('old', pg_temp.state(jsonb_build_array(
  pg_temp.w('c1', -2, 'completed') || jsonb_build_object('linkedActivityId', 'e1e1e1e1-0000-4000-8000-000000000001',
    'feedback', jsonb_build_object('rpe', 4, 'recovery', 'normal', 'pain', 'none', 'savedAt', now()::text)),
  pg_temp.w('a1', 3), pg_temp.w('p1', 5, 'planned', 'quality'), pg_temp.w('p2', 8)),
  jsonb_build_array(jsonb_build_object('id', 'peki-adapt:6.10.9.2:reduce_effort:a1:abc', 'createdAt', 'x', 'reason', 'r', 'change', '{}'))));
INSERT INTO public.peki_coach_state(user_id, state) SELECT 'aabbccdd-0000-4000-8000-0000000000e1', doc FROM fx WHERE name = 'old';
INSERT INTO public.peki_activity_links(user_id, activity_id, workout_id)
VALUES ('aabbccdd-0000-4000-8000-0000000000e1', 'e1e1e1e1-0000-4000-8000-000000000001', 'c1');

-- Valid update: protected c1 and a1 unchanged, p1/p2 replaced by fresh ids, one update entry appended.
INSERT INTO fx SELECT 'good', jsonb_set(jsonb_set(jsonb_set(doc,
    '{plan,weeks,0,workouts}', jsonb_build_array(doc #> '{plan,weeks,0,workouts,0}', doc #> '{plan,weeks,0,workouts,1}',
      pg_temp.w('u120-p1', 6, 'planned', 'quality'), pg_temp.w('u120-p2', 9))),
    '{plan,adjustments}', (doc #> '{plan,adjustments}') || jsonb_build_array(jsonb_build_object('id', 'peki-upgrade:1.1.0>1.2.0:t', 'createdAt', 't', 'reason', 'r', 'change', '{}'))),
    '{plan,engineVersion}', '"1.2.0"') FROM fx WHERE name = 'old';
-- Invalid variants.
INSERT INTO fx SELECT 'touch_completed', jsonb_set(doc, '{plan,weeks,0,workouts,0,distanceKm}', '7') FROM fx WHERE name = 'good';
INSERT INTO fx SELECT 'drop_linked', jsonb_set(doc, '{plan,weeks,0,workouts}', (doc #> '{plan,weeks,0,workouts}') - 0) FROM fx WHERE name = 'good';
INSERT INTO fx SELECT 'touch_adapted', jsonb_set(doc, '{plan,weeks,0,workouts,1,effort}', '"Hard"') FROM fx WHERE name = 'good';
INSERT INTO fx SELECT 'new_in_past', jsonb_set(doc, '{plan,weeks,0,workouts,2,date}', to_jsonb((current_date - 1)::text)) FROM fx WHERE name = 'good';
INSERT INTO fx SELECT 'new_completed', jsonb_set(doc, '{plan,weeks,0,workouts,3,status}', '"completed"') FROM fx WHERE name = 'good';
INSERT INTO fx SELECT 'duplicate_id', jsonb_set(doc, '{plan,weeks,0,workouts,3,id}', '"u120-p1"') FROM fx WHERE name = 'good';
INSERT INTO fx SELECT 'two_entries', jsonb_set(doc, '{plan,adjustments}', (doc #> '{plan,adjustments}') || jsonb_build_array(jsonb_build_object('id', 'peki-upgrade:again', 'createdAt', 't', 'reason', 'r', 'change', '{}'))) FROM fx WHERE name = 'good';
INSERT INTO fx SELECT 'no_entry', jsonb_set(g.doc, '{plan,adjustments}', o.doc #> '{plan,adjustments}') FROM fx g, fx o WHERE g.name = 'good' AND o.name = 'old';
INSERT INTO fx SELECT 'new_identity', jsonb_set(doc, '{plan,planId}', '"99999999-2222-4333-8444-555555555555"') FROM fx WHERE name = 'good';
INSERT INTO fx SELECT 'profile_changed', jsonb_set(doc, '{plan,profile,eventName}', '"Other"') FROM fx WHERE name = 'good';
INSERT INTO fx SELECT 'after_event', jsonb_set(doc, '{plan,weeks,0,workouts,3,date}', to_jsonb((current_date + 41)::text)) FROM fx WHERE name = 'good';

-- Unauthenticated calls are refused.
DO $$
BEGIN
  PERFORM public.peki_upgrade_plan((SELECT doc FROM fx WHERE name = 'good'), (SELECT doc FROM fx WHERE name = 'old'));
  RAISE EXCEPTION 'an unauthenticated update was accepted' USING errcode = 'P0001';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

SELECT set_config('request.jwt.claim.sub', 'aabbccdd-0000-4000-8000-0000000000e1', false);
SET ROLE authenticated;
DO $$
DECLARE v_name text; v_state text;
BEGIN
  FOREACH v_name IN ARRAY ARRAY['touch_completed','drop_linked','touch_adapted','new_in_past','new_completed','duplicate_id',
                                'two_entries','no_entry','new_identity','profile_changed','after_event'] LOOP
    BEGIN
      PERFORM public.peki_upgrade_plan((SELECT doc FROM fx WHERE name = v_name), (SELECT doc FROM fx WHERE name = 'old'));
      RAISE EXCEPTION 'invalid update % was accepted', v_name USING errcode = 'P0001';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
      WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
        RAISE EXCEPTION 'invalid update % failed with % instead of 22023: %', v_name, v_state, SQLERRM;
    END;
  END LOOP;
  -- A stale expected document (another device or a parallel adaptation) is a non-retryable conflict.
  BEGIN
    PERFORM public.peki_upgrade_plan((SELECT doc FROM fx WHERE name = 'good'), (SELECT doc FROM fx WHERE name = 'good'));
    RAISE EXCEPTION 'a stale update was accepted' USING errcode = 'P0001';
  EXCEPTION WHEN SQLSTATE 'MP409' THEN NULL;
  END;
  -- The valid update is saved exactly as sent.
  IF (public.peki_upgrade_plan((SELECT doc FROM fx WHERE name = 'good'), (SELECT doc FROM fx WHERE name = 'old'))->'state')
     IS DISTINCT FROM (SELECT doc FROM fx WHERE name = 'good') THEN
    RAISE EXCEPTION 'the valid update was not saved as sent';
  END IF;
  -- Repeating it against the old document now conflicts (no double application).
  BEGIN
    PERFORM public.peki_upgrade_plan((SELECT doc FROM fx WHERE name = 'good'), (SELECT doc FROM fx WHERE name = 'old'));
    RAISE EXCEPTION 'a repeated update was accepted' USING errcode = 'P0001';
  EXCEPTION WHEN SQLSTATE 'MP409' THEN NULL;
  END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', false);
DO $$
BEGIN
  IF (SELECT state FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1') IS DISTINCT FROM (SELECT doc FROM fx WHERE name = 'good') THEN
    RAISE EXCEPTION 'stored document differs from the confirmed update';
  END IF;
  IF has_function_privilege('anon', 'public.peki_upgrade_plan(jsonb,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon may execute the update RPC';
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE proname = 'peki_upgrade_plan') THEN
    RAISE EXCEPTION 'the update RPC must be SECURITY INVOKER';
  END IF;
END $$;
SELECT 'peki plan upgrade proposal assertions passed';
