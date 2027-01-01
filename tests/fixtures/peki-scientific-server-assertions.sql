\set ON_ERROR_STOP on
-- Phase 9.5d.5: DRAFT proposal supabase/proposals/peki_scientific_server_9_5d5.sql on the disposable CI database only
-- (never production). Runs in the same psql session right after the generated fixtures
-- (node tests/fixtures/peki-scientific-sql-fixtures.mjs), which create the temp table sci_fx. Synthetic data only.
-- Covers: default-off activation, grants and RLS isolation, opt-in rules, kill switch, preview validation, the atomic
-- commit (replay, cross-user, expiry, engine version, CAS, activity basis, links, concurrency), every direct write
-- path (PostgREST table writes, peki_save_coach_state, peki_complete_linked_workout, forged commit tokens), downgrade
-- protection and SQL/TypeScript parity of the structural validation for all Codex P1 cases.

INSERT INTO auth.users(id) VALUES ('aabbccdd-0000-4000-8000-0000000000e1'), ('aabbccdd-0000-4000-8000-0000000000e2') ON CONFLICT DO NOTHING;
INSERT INTO public.activities(id, user_id, activity_type, validation_status, activity_date, duration_minutes, distance_km, source)
SELECT ('e1e1e1e1-0000-4000-8000-00000000000' || g)::uuid, 'aabbccdd-0000-4000-8000-0000000000e1', 'running', 'verified',
       now() - (g || ' days')::interval, 45, 8, 'manual'
  FROM generate_series(1, 5) g;

CREATE FUNCTION pg_temp.expect(p_sql text, p_state text, p_label text, p_message text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE <> p_state OR (p_message IS NOT NULL AND SQLERRM <> p_message) THEN
      RAISE EXCEPTION '%: expected % %, got % %', p_label, p_state, coalesce(p_message, ''), SQLSTATE, SQLERRM USING errcode = 'P0001';
    END IF;
    RETURN;
  END;
  RAISE EXCEPTION '%: expected % but the statement succeeded', p_label, p_state USING errcode = 'P0001';
END $$;
CREATE FUNCTION pg_temp.as_user(p_user text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.role', 'authenticated', false);
  PERFORM set_config('request.jwt.claim.sub', p_user, false);
  SET ROLE authenticated;
END $$;
CREATE FUNCTION pg_temp.as_service() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', '', false);
  PERFORM set_config('request.jwt.claim.role', 'service_role', false);
  SET ROLE service_role;
END $$;
CREATE FUNCTION pg_temp.as_admin() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', '', false);
  PERFORM set_config('request.jwt.claim.role', '', false);
END $$;
-- The fingerprint the Edge Function reads through the user's JWT (peki_read_activity_basis is not granted to service_role).
CREATE FUNCTION pg_temp.fingerprint(p_since timestamptz) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$
  SELECT public.peki_read_activity_basis('aabbccdd-0000-4000-8000-0000000000e1', p_since)->>'fingerprint'
$$;
-- Stores a preview for user e1 as service_role, with the basis the commit will recompute.
CREATE FUNCTION pg_temp.store(p_request text, p_kind text, p_expected jsonb, p_next jsonb) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_since timestamptz := date_trunc('day', now()) - interval '62 days';
BEGIN
  RETURN public.peki_scientific_store_preview(
    p_user_id => 'aabbccdd-0000-4000-8000-0000000000e1', p_request_id => p_request, p_kind => p_kind, p_expected_state => p_expected,
    p_next_state => p_next, p_basis_since => v_since,
    p_basis_fingerprint => pg_temp.fingerprint(v_since),
    p_engine_version => p_next->'plan'->>'engineVersion', p_preview_day => (now() AT TIME ZONE 'Europe/Zurich')::date,
    p_expires_at => now() + interval '30 minutes');
END $$;
CREATE FUNCTION pg_temp.commit(p_request text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.peki_scientific_commit('aabbccdd-0000-4000-8000-0000000000e1', p_request, '2.1.0')
$$;
CREATE FUNCTION pg_temp.fx(p_name text) RETURNS jsonb LANGUAGE sql AS $$ SELECT doc FROM sci_fx WHERE name = p_name $$;
CREATE FUNCTION pg_temp.state() RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$
  SELECT state FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated, service_role;

-- 1. Grants: users and the service role have no table access; clients only reach the documented functions.
-- Effective privileges (has_table_privilege, so PUBLIC and inherited memberships count) for every table privilege
-- of the production major version (PostgreSQL 17: including MAINTAIN), plus direct PUBLIC ACL entries.
CREATE FUNCTION pg_temp.sci_table_privilege_violation() RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_table text; v_role text; v_priv text; v_privs text[] := array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];
BEGIN
  IF current_setting('server_version_num')::integer >= 170000 THEN v_privs := array_append(v_privs, 'MAINTAIN'); END IF;
  FOREACH v_table IN ARRAY array['peki_scientific_settings', 'peki_scientific_access', 'peki_scientific_access_log', 'peki_scientific_previews'] LOOP
    FOREACH v_role IN ARRAY array['public', 'anon', 'authenticated', 'service_role'] LOOP
      FOREACH v_priv IN ARRAY v_privs LOOP
        IF has_table_privilege(v_role, 'public.' || v_table, v_priv) THEN
          RETURN format('%s has %s on %s', v_role, v_priv, v_table);
        END IF;
      END LOOP;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_class c, LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) acl
               WHERE c.oid = ('public.' || v_table)::regclass AND acl.grantee = 0) THEN
      RETURN format('PUBLIC has a direct ACL entry on %s', v_table);
    END IF;
  END LOOP;
  RETURN NULL;
END $$;
DO $$
DECLARE v_table text; v_violation text;
BEGIN
  FOREACH v_table IN ARRAY array['peki_scientific_settings', 'peki_scientific_access', 'peki_scientific_access_log', 'peki_scientific_previews'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || v_table)::regclass) THEN
      RAISE EXCEPTION 'RLS is off on %', v_table;
    END IF;
  END LOOP;
  v_violation := pg_temp.sci_table_privilege_violation();
  IF v_violation IS NOT NULL THEN RAISE EXCEPTION 'table privileges differ from the allowlist: %', v_violation; END IF;
END $$;
-- Regression: a prohibited privilege inherited through a role membership, and a direct PUBLIC grant, are detected.
CREATE ROLE peki_sci_inherited_probe NOLOGIN;
GRANT REFERENCES, TRIGGER ON TABLE public.peki_scientific_previews TO peki_sci_inherited_probe;
GRANT peki_sci_inherited_probe TO authenticated;
DO $$ BEGIN
  IF coalesce(pg_temp.sci_table_privilege_violation(), '') NOT LIKE 'authenticated has REFERENCES on peki_scientific_previews' THEN
    RAISE EXCEPTION 'an inherited REFERENCES grant was not detected: %', pg_temp.sci_table_privilege_violation();
  END IF;
END $$;
REVOKE peki_sci_inherited_probe FROM authenticated;
REVOKE ALL ON TABLE public.peki_scientific_previews FROM peki_sci_inherited_probe;
DROP ROLE peki_sci_inherited_probe;
DO $$
DECLARE v_version integer := current_setting('server_version_num')::integer;
BEGIN
  IF v_version >= 170000 THEN
    EXECUTE 'GRANT MAINTAIN ON TABLE public.peki_scientific_access TO PUBLIC';
    IF coalesce(pg_temp.sci_table_privilege_violation(), '') NOT LIKE 'public has MAINTAIN on peki_scientific_access' THEN
      RAISE EXCEPTION 'a PUBLIC MAINTAIN grant was not detected';
    END IF;
    EXECUTE 'REVOKE MAINTAIN ON TABLE public.peki_scientific_access FROM PUBLIC';
  END IF;
  GRANT TRIGGER ON TABLE public.peki_scientific_access_log TO PUBLIC;
  IF coalesce(pg_temp.sci_table_privilege_violation(), '') NOT LIKE 'public has TRIGGER on peki_scientific_access_log' THEN
    RAISE EXCEPTION 'a PUBLIC TRIGGER grant was not detected';
  END IF;
  REVOKE TRIGGER ON TABLE public.peki_scientific_access_log FROM PUBLIC;
  IF pg_temp.sci_table_privilege_violation() IS NOT NULL THEN
    RAISE EXCEPTION 'probe grants were not removed: %', pg_temp.sci_table_privilege_violation();
  END IF;
END $$;
DO $$ BEGIN
  IF has_function_privilege('anon', 'public.peki_scientific_status()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.peki_scientific_status()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.peki_scientific_set_opt_in(boolean)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.peki_scientific_set_grant(uuid,boolean,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.peki_scientific_set_mode(text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.peki_scientific_store_preview(uuid,text,text,jsonb,jsonb,timestamptz,text,text,date,timestamptz)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.peki_scientific_commit(uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.peki_scientific_document_errors(jsonb,date)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.peki_scientific_commit(uuid,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.peki_scientific_commit(uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.peki_scientific_set_opt_in(boolean)', 'EXECUTE')
     OR has_function_privilege('public', 'public.peki_scientific_status()', 'EXECUTE')
     OR has_function_privilege('public', 'public.peki_scientific_set_opt_in(boolean)', 'EXECUTE')
     OR has_function_privilege('public', 'public.peki_scientific_set_grant(uuid,boolean,text)', 'EXECUTE')
     OR has_function_privilege('public', 'public.peki_scientific_set_mode(text,text)', 'EXECUTE')
     OR has_function_privilege('public', 'public.peki_scientific_store_preview(uuid,text,text,jsonb,jsonb,timestamptz,text,text,date,timestamptz)', 'EXECUTE')
     OR has_function_privilege('public', 'public.peki_scientific_commit(uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('public', 'public.peki_scientific_document_errors(jsonb,date)', 'EXECUTE')
     OR EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'peki_upgrade_plan' AND pronamespace = 'public'::regnamespace) THEN
    RAISE EXCEPTION 'function privileges differ from the documented model';
  END IF;
  IF (SELECT mode FROM public.peki_scientific_settings) <> 'off' THEN
    RAISE EXCEPTION 'the scientific engine must be off by default';
  END IF;
END $$;

-- 2. Default off; a normal user cannot enable themselves; administration needs the service role.
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
DO $$ BEGIN
  IF public.peki_scientific_status() - 'personal_plan' <> '{"mode": "off", "granted": false, "opted_in": false}'::jsonb THEN RAISE EXCEPTION 'default status'; END IF;
END $$;
SELECT pg_temp.expect($$SELECT public.peki_scientific_set_opt_in(true)$$, 'MP403', 'opt-in without grant', 'not_granted');
SELECT pg_temp.expect($$SELECT public.peki_scientific_set_grant('aabbccdd-0000-4000-8000-0000000000e1', true, 'self')$$, '42501', 'self grant');
SELECT pg_temp.expect($$SELECT public.peki_scientific_set_mode('pilot', 'self')$$, '42501', 'self mode');
SELECT pg_temp.expect($$UPDATE public.peki_scientific_settings SET mode = 'pilot'$$, '42501', 'settings table write');
SELECT pg_temp.expect($$INSERT INTO public.peki_scientific_access(user_id, granted) VALUES ('aabbccdd-0000-4000-8000-0000000000e1', true)$$, '42501', 'access table write');
SELECT pg_temp.expect($$SELECT * FROM public.peki_scientific_previews$$, '42501', 'preview table read');
-- A forged JWT role claim does not help: the function EXECUTE grant is the boundary.
SELECT set_config('request.jwt.claim.role', 'service_role', false);
SELECT pg_temp.expect($$SELECT public.peki_scientific_set_mode('pilot', 'forged')$$, '42501', 'forged role claim');
SELECT pg_temp.as_admin();
-- Service role without the JWT role claim (e.g. a direct database login) is refused by the functions themselves.
SET ROLE service_role;
SELECT pg_temp.expect($$SELECT public.peki_scientific_set_mode('pilot', 'x')$$, '42501', 'service without claim');
SELECT pg_temp.as_admin();

-- 3. Pilot preparation for one account only; the other account stays inactive.
SELECT pg_temp.as_service();
SELECT public.peki_scientific_set_mode('pilot', 'ci-pilot');
SELECT public.peki_scientific_set_grant('aabbccdd-0000-4000-8000-0000000000e1', true, 'ci-pilot');
SELECT pg_temp.expect($$SELECT public.peki_scientific_set_mode('on', 'ci')$$, '22023', 'invalid mode');
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
DO $$ BEGIN
  IF public.peki_scientific_status() - 'personal_plan' <> '{"mode": "pilot", "granted": true, "opted_in": false}'::jsonb THEN RAISE EXCEPTION 'granted, not opted in'; END IF;
  IF public.peki_scientific_set_opt_in(true) - 'personal_plan' <> '{"mode": "pilot", "granted": true, "opted_in": true}'::jsonb THEN RAISE EXCEPTION 'opt-in'; END IF;
END $$;
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e2');
DO $$ BEGIN
  IF public.peki_scientific_status() - 'personal_plan' <> '{"mode": "pilot", "granted": false, "opted_in": false}'::jsonb THEN RAISE EXCEPTION 'other user isolated'; END IF;
END $$;
SELECT pg_temp.expect($$SELECT public.peki_scientific_set_opt_in(true)$$, 'MP403', 'other user opt-in', 'not_granted');

-- 4. Direct creation of a 2.x plan by the user is refused on every path.
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
SELECT pg_temp.expect($$INSERT INTO public.peki_coach_state(user_id, state) VALUES ('aabbccdd-0000-4000-8000-0000000000e1', pg_temp.fx('plan_a'))$$, '22023', 'direct insert of a 2.x plan');
SELECT pg_temp.expect($$SELECT public.peki_save_coach_state(pg_temp.fx('plan_a'), NULL)$$, '22023', 'save path insert of a 2.x plan');
-- A forged commit token GUC does not open the trigger.
SELECT set_config('mylvl.peki_scientific_commit', gen_random_uuid()::text, false);
SELECT pg_temp.expect($$INSERT INTO public.peki_coach_state(user_id, state) VALUES ('aabbccdd-0000-4000-8000-0000000000e1', pg_temp.fx('plan_a'))$$, '22023', 'forged commit token');
SELECT set_config('mylvl.peki_scientific_commit', '', false);

-- 5. Preview validation (service role only).
SELECT pg_temp.as_service();
SELECT pg_temp.expect($$SELECT pg_temp.store('x', 'create', NULL, pg_temp.fx('plan_a'))$$, '22023', 'bad request id');
SELECT pg_temp.expect($$SELECT pg_temp.store('req-sql-0001', 'hack', NULL, pg_temp.fx('plan_a'))$$, '22023', 'bad kind');
SELECT pg_temp.expect($$SELECT public.peki_scientific_store_preview('aabbccdd-0000-4000-8000-0000000000e1', 'req-sql-0001', 'create', NULL, pg_temp.fx('plan_a'),
  now() - interval '1 day', 'v2:abcdefgh', '2.1.0', (now() AT TIME ZONE 'Europe/Zurich')::date + 1, now() + interval '10 minutes')$$, '22023', 'wrong preview day');
SELECT pg_temp.expect($$SELECT public.peki_scientific_store_preview('aabbccdd-0000-4000-8000-0000000000e1', 'req-sql-0001', 'create', NULL, pg_temp.fx('plan_a'),
  now() - interval '1 day', 'v2:abcdefgh', '2.1.0', (now() AT TIME ZONE 'Europe/Zurich')::date, now() + interval '2 hours')$$, '22023', 'expiry too far');
SELECT pg_temp.expect($$SELECT pg_temp.store('req-sql-0001', 'create', NULL, pg_temp.fx('km_500'))$$, 'MP422', '500 km preview', 'rejected');
SELECT pg_temp.expect($$SELECT pg_temp.store('req-sql-0001', 'create', NULL, pg_temp.fx('date_null'))$$, 'MP422', 'null date preview', 'rejected');
SELECT pg_temp.expect($$SELECT pg_temp.store('req-sql-0001', 'create', NULL, pg_temp.fx('test_only_policy'))$$, 'MP422', 'test-only plan', 'rejected');
SELECT pg_temp.expect($$SELECT public.peki_scientific_store_preview('aabbccdd-0000-4000-8000-0000000000e2', 'req-sql-0001', 'create', NULL, pg_temp.fx('plan_a'),
  now() - interval '1 day', 'v2:abcdefgh', '2.1.0', (now() AT TIME ZONE 'Europe/Zurich')::date, now() + interval '10 minutes')$$, 'MP403', 'inactive account preview', 'not_enabled');
DO $$ BEGIN
  IF pg_temp.store('req-sql-0001', 'create', NULL, pg_temp.fx('plan_a')) <> 'stored' THEN RAISE EXCEPTION 'store'; END IF;
  IF pg_temp.store('req-sql-0001', 'create', NULL, pg_temp.fx('plan_b')) <> 'duplicate' THEN RAISE EXCEPTION 'duplicate request id'; END IF;
END $$;

-- 6. Commit: cross-user, user role, success, replay.
SELECT pg_temp.expect($$SELECT public.peki_scientific_commit('aabbccdd-0000-4000-8000-0000000000e2', 'req-sql-0001', '2.1.0')$$, 'MP404', 'other user commit', 'not_found');
SELECT pg_temp.expect($$SELECT public.peki_scientific_commit('aabbccdd-0000-4000-8000-0000000000e1', 'req-sql-0001', '2.0.0')$$, 'MP409', 'engine version', 'engine_version');
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
SELECT pg_temp.expect($$SELECT public.peki_scientific_commit('aabbccdd-0000-4000-8000-0000000000e1', 'req-sql-0001', '2.1.0')$$, '42501', 'user commit');
SELECT pg_temp.as_service();
DO $$
DECLARE v jsonb;
BEGIN
  v := pg_temp.commit('req-sql-0001');
  IF v->'replayed' <> 'false'::jsonb OR v->'state' <> pg_temp.fx('plan_a') OR pg_temp.state() <> pg_temp.fx('plan_a') THEN RAISE EXCEPTION 'commit'; END IF;
  v := pg_temp.commit('req-sql-0001');
  IF v->'replayed' <> 'true'::jsonb THEN RAISE EXCEPTION 'replay'; END IF;
END $$;

-- 7. Stale and expired confirmations write nothing.
SELECT pg_temp.store('req-sql-0002', 'create', pg_temp.fx('plan_b'), pg_temp.fx('plan_b'));
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-sql-0002')$$, 'MP409', 'stale state', 'stale_state');
SELECT pg_temp.store('req-sql-0003', 'create', pg_temp.fx('plan_a'), pg_temp.fx('plan_b'));
SELECT pg_temp.as_admin();
INSERT INTO public.activities(id, user_id, activity_type, validation_status, activity_date, duration_minutes, distance_km, source)
VALUES ('e1e1e1e1-0000-4000-8000-000000000099', 'aabbccdd-0000-4000-8000-0000000000e1', 'running', 'verified', now() - interval '2 hours', 30, 5, 'manual');
SELECT pg_temp.as_service();
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-sql-0003')$$, 'MP409', 'stale activity basis', 'stale_basis');
SELECT pg_temp.as_admin();
INSERT INTO public.peki_scientific_previews(user_id, request_id, kind, expected_state, next_state, basis_since, basis_fingerprint, engine_version, preview_day, expires_at)
VALUES ('aabbccdd-0000-4000-8000-0000000000e1', 'req-sql-0004', 'create', pg_temp.fx('plan_a'), pg_temp.fx('plan_b'), now() - interval '1 day', 'v2:abcdefgh', '2.1.0',
        (now() AT TIME ZONE 'Europe/Zurich')::date, now() - interval '1 second'),
       ('aabbccdd-0000-4000-8000-0000000000e1', 'req-sql-0005', 'create', pg_temp.fx('plan_a'), pg_temp.fx('plan_b'), now() - interval '1 day', 'v2:abcdefgh', '2.1.0',
        (now() AT TIME ZONE 'Europe/Zurich')::date - 1, now() + interval '5 minutes');
SELECT pg_temp.as_service();
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-sql-0004')$$, 'MP410', 'expired preview', 'expired');
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-sql-0005')$$, 'MP410', 'preview of another day', 'expired');
-- A preview stored by an older engine version is refused with the current one and writes nothing.
SELECT pg_temp.as_admin();
INSERT INTO public.peki_scientific_previews(user_id, request_id, kind, expected_state, next_state, basis_since, basis_fingerprint, engine_version, preview_day, expires_at)
VALUES ('aabbccdd-0000-4000-8000-0000000000e1', 'req-sql-old1', 'create', pg_temp.fx('plan_a'), pg_temp.fx('plan_b'), now() - interval '1 day', 'v2:abcdefgh', '2.0.0',
        (now() AT TIME ZONE 'Europe/Zurich')::date, now() + interval '10 minutes');
SELECT pg_temp.as_service();
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-sql-old1')$$, 'MP409', 'preview of an older engine', 'engine_version');
DO $$ BEGIN IF pg_temp.state() <> pg_temp.fx('plan_a') THEN RAISE EXCEPTION 'an outdated preview changed the plan'; END IF; END $$;
-- Kill switch and revoked grant stop pending confirmations.
SELECT pg_temp.store('req-sql-0006', 'create', pg_temp.fx('plan_a'), pg_temp.fx('plan_b'));
SELECT public.peki_scientific_set_mode('off', 'ci-kill-switch');
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-sql-0006')$$, 'MP403', 'kill switch', 'not_enabled');
SELECT public.peki_scientific_set_mode('pilot', 'ci-pilot');
SELECT public.peki_scientific_set_grant('aabbccdd-0000-4000-8000-0000000000e1', false, 'ci-revoke');
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-sql-0006')$$, 'MP403', 'revoked grant', 'not_enabled');
SELECT public.peki_scientific_set_grant('aabbccdd-0000-4000-8000-0000000000e1', true, 'ci-pilot');
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-sql-0006')$$, 'MP403', 'a new grant needs a new opt-in', 'not_enabled');
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
SELECT public.peki_scientific_set_opt_in(true);
SELECT pg_temp.as_service();
DO $$ BEGIN IF pg_temp.state() <> pg_temp.fx('plan_a') THEN RAISE EXCEPTION 'a failed confirmation changed the state'; END IF; END $$;

-- 8. Concurrency: two previews from the same state; the second confirmation is stale (CAS under the row lock).
SELECT pg_temp.store('req-sql-0007', 'create', pg_temp.fx('plan_a'), pg_temp.fx('plan_b'));
SELECT pg_temp.store('req-sql-0008', 'create', pg_temp.fx('plan_a'), pg_temp.fx('plan_b'));
SELECT pg_temp.commit('req-sql-0007');
SELECT pg_temp.expect($$SELECT pg_temp.commit('req-sql-0008')$$, 'MP409', 'second concurrent confirmation', 'stale_state');
DO $$ BEGIN IF pg_temp.state() <> pg_temp.fx('plan_b') THEN RAISE EXCEPTION 'plan replacement'; END IF; END $$;
-- Back to plan_a as the current plan (as a new server preview with history kept by the identity guard is not needed here).
SELECT pg_temp.as_admin();
ALTER TABLE public.peki_coach_state DISABLE TRIGGER USER;
UPDATE public.peki_coach_state SET state = pg_temp.fx('plan_a') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
ALTER TABLE public.peki_coach_state ENABLE TRIGGER USER;

-- 9. Guard on every write path of an existing 2.x plan.
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT name FROM sci_fx WHERE sql_rejects AND name NOT IN ('test_only_policy') ORDER BY name LOOP
    PERFORM pg_temp.expect(format($q$UPDATE public.peki_coach_state SET state = pg_temp.fx(%L) WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$q$, r.name),
      '22023', 'direct update ' || r.name);
    PERFORM pg_temp.expect(format($q$SELECT public.peki_save_coach_state(pg_temp.fx(%L), pg_temp.state())$q$, r.name), '22023', 'save path ' || r.name);
  END LOOP;
END $$;
-- Template-canonical dose changes are frozen by the trigger even though the SQL validator accepts the shape.
SELECT pg_temp.expect($$UPDATE public.peki_coach_state SET state = pg_temp.fx('segments_rpe_forged') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$$, '22023', 'forged segments');
-- Downgrade under the same planId, and a profile change, are refused.
SELECT pg_temp.expect($$UPDATE public.peki_coach_state SET state = jsonb_set(pg_temp.fx('plan_a') #- '{plan,scientific}', '{plan,engineVersion}', '"1.1.0"')
  WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$$, '22023', 'downgrade');
SELECT pg_temp.expect($$UPDATE public.peki_coach_state SET state = jsonb_set(pg_temp.fx('plan_a'), '{plan,profile,eventName}', '"Other"')
  WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$$, '22023', 'profile change');
-- A link without its link-table row is refused.
-- Removes the first workout of the first week that has one (week 0 can be empty when the plan starts late in a week).
DO $$
DECLARE v_week integer;
BEGIN
  SELECT (o.ordinality - 1)::integer INTO v_week
    FROM jsonb_array_elements(pg_temp.fx('feedback_missed')->'plan'->'weeks') WITH ORDINALITY o(week, ordinality)
   WHERE jsonb_array_length(o.week->'workouts') > 0 ORDER BY o.ordinality LIMIT 1;
  IF v_week IS NULL THEN RAISE EXCEPTION 'fixture feedback_missed has no workouts'; END IF;
  PERFORM pg_temp.expect(format($q$UPDATE public.peki_coach_state SET state = pg_temp.fx('feedback_missed') #- %L::text[]
    WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$q$, array['plan', 'weeks', v_week::text, 'workouts', '0']), '22023', 'workout removed');
END $$;
-- Allowed: status and feedback changes (completion/feedback path).
UPDATE public.peki_coach_state SET state = pg_temp.fx('status_missed') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
UPDATE public.peki_coach_state SET state = pg_temp.fx('feedback_missed') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
UPDATE public.peki_coach_state SET state = pg_temp.fx('plan_a') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
-- Save-path audit entries (Codex review on 18e5232, P2): "missed", its undo and the self-reported completion append
-- one checked entry together with a status change; every other change of the adjustment log is refused.
SELECT pg_temp.expect(format($q$UPDATE public.peki_coach_state SET state = pg_temp.fx(%L) WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$q$, n),
  '22023', 'audit ' || n)
  FROM unnest(array['audit_reserved_id', 'audit_two_entries', 'audit_without_status', 'audit_extra_key', 'audit_bad_reason', 'audit_bad_time']) n;
DO $$
BEGIN
  BEGIN
    UPDATE public.peki_coach_state SET state = pg_temp.fx('audit_missed') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
    PERFORM pg_temp.expect($q$UPDATE public.peki_coach_state SET state = pg_temp.fx('audit_rewrite') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$q$,
      '22023', 'audit entry rewritten');
    PERFORM pg_temp.expect($q$UPDATE public.peki_coach_state SET state = pg_temp.fx('plan_a') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$q$,
      '22023', 'audit entry removed');
    UPDATE public.peki_coach_state SET state = pg_temp.fx('audit_missed_undone') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
    IF jsonb_array_length(pg_temp.state()->'plan'->'adjustments') <> 2 THEN RAISE EXCEPTION 'audit entries were not stored'; END IF;
    RAISE EXCEPTION 'rollback audit probe' USING ERRCODE = 'MP200';
  EXCEPTION WHEN SQLSTATE 'MP200' THEN NULL;
  END;
  IF pg_temp.state() IS DISTINCT FROM pg_temp.fx('plan_a') THEN RAISE EXCEPTION 'audit probe was not rolled back'; END IF;
END $$;
-- Allowed: peki_complete_linked_workout on a 2.x plan (link row first, then status/link/feedback).
DO $$
DECLARE v_id text; v_state jsonb;
BEGIN
  SELECT o->>'id' INTO v_id FROM jsonb_array_elements(pg_temp.state()->'plan'->'weeks') w, jsonb_array_elements(w->'workouts') o
   WHERE o->>'status' = 'planned' AND o->>'kind' <> 'race' AND (o->>'date')::date > (now() AT TIME ZONE 'Europe/Zurich')::date LIMIT 1;
  v_state := public.peki_complete_linked_workout('e1e1e1e1-0000-4000-8000-000000000001', v_id, '{"rpe": 4, "recovery": "normal", "pain": "none"}');
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.state()->'plan'->'weeks') w, jsonb_array_elements(w->'workouts') o
                  WHERE o->>'id' = v_id AND o->>'status' = 'completed' AND o->>'linkedActivityId' = 'e1e1e1e1-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'linked completion on a 2.x plan';
  END IF;
END $$;
-- The link can no longer be removed or changed by a direct write.
SELECT pg_temp.expect($$UPDATE public.peki_coach_state SET state = pg_temp.fx('plan_a') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$$, '22023', 'link removed');
-- Allowed: a new legacy plan replaces the 2.x plan with history (plan identity guard), never under the same planId.
SELECT pg_temp.as_admin();
ALTER TABLE public.peki_coach_state DISABLE TRIGGER USER;
UPDATE public.peki_coach_state SET state = pg_temp.fx('plan_a') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
ALTER TABLE public.peki_coach_state ENABLE TRIGGER USER;
DELETE FROM public.peki_activity_links WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e1');
UPDATE public.peki_coach_state SET state = pg_temp.fx('legacy_replace') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
-- ...and a 2.x plan cannot come back without the server (new planId on a legacy plan).
SELECT pg_temp.expect($$UPDATE public.peki_coach_state SET state = jsonb_set(pg_temp.fx('plan_b'), '{history}', pg_temp.state()->'history' || jsonb_build_array(pg_temp.state()->'plan'))
  WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1'$$, '22023', '2.x plan from a legacy plan without the server');
-- Other users never see or change this row (RLS).
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e2');
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1') THEN RAISE EXCEPTION 'RLS read'; END IF;
END $$;
UPDATE public.peki_coach_state SET state = pg_temp.fx('plan_b') WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e1';
SELECT pg_temp.as_admin();
DO $$ BEGIN IF pg_temp.state() <> pg_temp.fx('legacy_replace') THEN RAISE EXCEPTION 'RLS write'; END IF; END $$;

-- 9b. Legacy (1.x) plans are unaffected: insert, save-path update and status change keep working for any user.
SELECT pg_temp.as_user('aabbccdd-0000-4000-8000-0000000000e2');
INSERT INTO public.peki_coach_state(user_id, state)
VALUES ('aabbccdd-0000-4000-8000-0000000000e2', jsonb_set(pg_temp.fx('legacy_replace'), '{history}', '[]'::jsonb));
UPDATE public.peki_coach_state SET state = jsonb_set(state, '{plan,weeks,0,workouts,0,status}', '"missed"')
 WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e2';
SELECT pg_temp.expect($$UPDATE public.peki_coach_state SET state = jsonb_set(pg_temp.fx('plan_a'), '{history}', jsonb_build_array(state->'plan'))
  WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e2'$$, '22023', 'a legacy user cannot write a 2.x plan directly');
SELECT pg_temp.as_admin();
DO $$ BEGIN
  IF (SELECT state #>> '{plan,weeks,0,workouts,0,status}' FROM public.peki_coach_state WHERE user_id = 'aabbccdd-0000-4000-8000-0000000000e2') <> 'missed' THEN
    RAISE EXCEPTION 'legacy update';
  END IF;
END $$;

-- 10. SQL/TypeScript parity of the structural validation (all Codex P1 cases and further attacks).
DO $$
DECLARE r record; v_sql text;
BEGIN
  FOR r IN SELECT * FROM sci_fx WHERE name <> 'legacy_replace' LOOP
    v_sql := public.peki_scientific_document_errors(r.doc, (SELECT day FROM sci_today));
    IF (v_sql IS NOT NULL) IS DISTINCT FROM r.sql_rejects THEN
      RAISE EXCEPTION 'parity %: TypeScript % / SQL %', r.name, coalesce(r.ts_error, 'ok'), coalesce(v_sql, 'ok');
    END IF;
  END LOOP;
END $$;

-- 11. Access log records every administrative and user action.
DO $$ BEGIN
  IF (SELECT array_agg(event ORDER BY id) FROM public.peki_scientific_access_log) <>
     array['mode_pilot', 'grant', 'opt_in', 'mode_off', 'mode_pilot', 'revoke', 'grant', 'opt_in'] THEN
    RAISE EXCEPTION 'access log %', (SELECT array_agg(event ORDER BY id) FROM public.peki_scientific_access_log);
  END IF;
END $$;
SELECT 'peki scientific server proposal assertions passed' AS result;
