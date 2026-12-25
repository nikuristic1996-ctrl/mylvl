\set ON_ERROR_STOP on
-- Safety corrections E10–E12: DRAFT proposal supabase/proposals/peki_health_events.sql on a disposable database only.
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
    FOREACH f IN ARRAY array['peki_health_status()', 'peki_health_status_of(uuid)', 'peki_health_record(uuid, text[])', 'peki_health_confirm(uuid, text, timestamptz)', 'peki_health_guard_preview()'] LOOP
      IF has_function_privilege(r, 'public.' || f, 'EXECUTE') <> ((r = 'authenticated' AND f = 'peki_health_status()') OR (r = 'service_role' AND f ~ '^peki_health_(record|confirm)')) THEN
        RAISE EXCEPTION 'unexpected EXECUTE of % on %', r, f;
      END IF;
    END LOOP;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname LIKE 'peki\_health\_%' AND pronamespace = 'public'::regnamespace
              AND (NOT prosecdef OR proconfig IS DISTINCT FROM array['search_path=""'] OR proowner <> 'postgres'::regrole)) THEN RAISE EXCEPTION 'function security'; END IF;
  -- Data minimisation: nothing but kind and timestamps.
  IF (SELECT array_agg(column_name::text ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'peki_health_events')
     <> array['id', 'user_id', 'kind', 'opened_at', 'reported_at', 'closed_at'] THEN RAISE EXCEPTION 'columns'; END IF;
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
SELECT pg_temp.as_admin();
SELECT 'peki health proposal assertions passed' AS result;
