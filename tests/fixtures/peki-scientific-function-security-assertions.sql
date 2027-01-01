-- Phase 9.5d.6a (Codex P1 on a928ab5): complete security check of every function of the DRAFT scientific server
-- proposal (supabase/proposals/peki_scientific_server_9_5d5.sql). Disposable database only.
--
-- For each of the 14 new functions (exact signatures) and the changed identity guard peki_guard_plan_identity() it checks:
--   * exactly these 14 peki_scientific_* / peki_guard_scientific_state functions exist (no extra overloads);
--   * owner postgres;
--   * SECURITY DEFINER exactly where the model needs it (entry points, access helper, guard trigger),
--     SECURITY INVOKER for the pure validators/helpers;
--   * proconfig is exactly {search_path=""} (pinned, empty);
--   * EXECUTE allowlist for PUBLIC, anon, authenticated and service_role, effective (has_function_privilege,
--     so PUBLIC and inherited role memberships count) AND direct (aclexplode: no other grantee, no PUBLIC
--     entry, no grant option);
--   * the guard trigger is bound to peki_coach_state and enabled.
-- Then deliberately wrong grants, owners and configs are applied one at a time; each must be reported, and is
-- restored afterwards. No permission is widened permanently: every probe is reverted and re-checked.
\set ON_ERROR_STOP on
RESET ROLE;

CREATE TEMP TABLE sci_fn_model(sig text PRIMARY KEY, secdef boolean NOT NULL, exec_roles text[] NOT NULL);
INSERT INTO sci_fn_model VALUES
  ('peki_guard_scientific_state()', true, '{}'),
  ('peki_scientific_access_of(uuid)', true, '{}'),
  ('peki_scientific_commit(uuid,text,text)', true, '{service_role}'),
  ('peki_scientific_document_errors(jsonb,date)', false, '{}'),
  ('peki_scientific_is_date(jsonb)', false, '{}'),
  ('peki_scientific_is_number(jsonb,numeric,numeric,boolean)', false, '{}'),
  ('peki_scientific_is_plan(jsonb)', false, '{}'),
  ('peki_scientific_mask(jsonb)', false, '{}'),
  ('peki_scientific_require_service()', false, '{}'),
  ('peki_scientific_set_grant(uuid,boolean,text)', true, '{service_role}'),
  ('peki_scientific_set_mode(text,text)', true, '{service_role}'),
  ('peki_scientific_set_opt_in(boolean)', true, '{authenticated}'),
  ('peki_scientific_status()', true, '{authenticated}'),
  ('peki_scientific_store_preview(uuid,text,text,jsonb,jsonb,timestamp with time zone,text,text,date,timestamp with time zone)', true, '{service_role}'),
  -- Existing production function the proposal changes (Phase 9.5d.6a): stays SECURITY INVOKER without client EXECUTE.
  ('peki_guard_plan_identity()', false, '{}');
-- Stage A (migration 20270101205005_peki_personal_plan.sql): these five exist together or not at all.
INSERT INTO sci_fn_model SELECT * FROM (VALUES
  ('peki_guard_personal_plan()', true, '{}'::text[]),
  ('peki_guard_plan_return()', true, '{}'),
  ('peki_scientific_return_plan(jsonb,date,date)', false, '{}'),
  ('peki_scientific_plan_errors(jsonb,date)', false, '{}'),
  ('peki_scientific_set_personal_plan(uuid,boolean,text)', true, '{service_role}')) v
 WHERE to_regprocedure('public.peki_guard_personal_plan()') IS NOT NULL OR to_regprocedure('public.peki_scientific_plan_errors(jsonb,date)') IS NOT NULL
    OR to_regprocedure('public.peki_scientific_set_personal_plan(uuid,boolean,text)') IS NOT NULL;

CREATE FUNCTION pg_temp.sci_function_violation() RETURNS text LANGUAGE plpgsql AS $$
DECLARE r record; v_role text; v_expected boolean; v_oid oid;
BEGIN
  -- Set equality: no missing function and no unexpected overload or new function of the same family.
  FOR r IN
    SELECT p.oid::regprocedure::text AS sig FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace AND (p.proname LIKE 'peki\_scientific\_%' OR p.proname = 'peki_guard_scientific_state')
    EXCEPT SELECT sig FROM sci_fn_model ORDER BY 1
  LOOP RETURN format('unexpected function %s', r.sig); END LOOP;
  FOR r IN SELECT * FROM sci_fn_model ORDER BY sig LOOP
    v_oid := to_regprocedure('public.' || r.sig);
    IF v_oid IS NULL THEN RETURN format('missing function %s', r.sig); END IF;
    IF (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid = v_oid) <> 'postgres' THEN
      RETURN format('%s is owned by %s', r.sig, (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid = v_oid));
    END IF;
    IF (SELECT prosecdef FROM pg_proc WHERE oid = v_oid) IS DISTINCT FROM r.secdef THEN
      RETURN format('%s is %s', r.sig, CASE WHEN r.secdef THEN 'SECURITY INVOKER (expected DEFINER)' ELSE 'SECURITY DEFINER (expected INVOKER)' END);
    END IF;
    IF (SELECT proconfig FROM pg_proc WHERE oid = v_oid) IS DISTINCT FROM array['search_path=""'] THEN
      RETURN format('%s has config %s', r.sig, coalesce((SELECT proconfig::text FROM pg_proc WHERE oid = v_oid), 'NULL'));
    END IF;
    FOREACH v_role IN ARRAY array['public', 'anon', 'authenticated', 'service_role'] LOOP
      v_expected := v_role = ANY (r.exec_roles);
      IF has_function_privilege(v_role, v_oid, 'EXECUTE') IS DISTINCT FROM v_expected THEN
        RETURN format('%s %s EXECUTE on %s', v_role, CASE WHEN v_expected THEN 'lacks' ELSE 'has' END, r.sig);
      END IF;
    END LOOP;
    -- Direct ACL: only the owner and the documented grantees, never PUBLIC, never WITH GRANT OPTION.
    IF EXISTS (SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                WHERE p.oid = v_oid AND a.grantee = 0) THEN
      RETURN format('PUBLIC has a direct ACL entry on %s', r.sig);
    END IF;
    FOR v_role IN
      SELECT pg_get_userbyid(a.grantee) FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
       WHERE p.oid = v_oid AND a.grantee <> 0 AND a.grantee <> p.proowner AND NOT (pg_get_userbyid(a.grantee) = ANY (r.exec_roles))
       ORDER BY 1
    LOOP RETURN format('%s has a direct ACL entry on %s', v_role, r.sig); END LOOP;
    IF EXISTS (SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                WHERE p.oid = v_oid AND a.grantee <> p.proowner AND a.is_grantable) THEN
      RETURN format('a grant option exists on %s', r.sig);
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.peki_coach_state'::regclass
                  AND t.tgfoid = 'public.peki_guard_scientific_state()'::regprocedure AND t.tgenabled = 'O' AND NOT t.tgisinternal) THEN
    RETURN 'the scientific guard trigger is not bound and enabled on peki_coach_state';
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION pg_temp.sci_expect_function_violation(p_label text, p_pattern text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v text := pg_temp.sci_function_violation();
BEGIN
  IF coalesce(v, '') NOT LIKE p_pattern THEN
    RAISE EXCEPTION 'probe "%" was not detected (got: %)', p_label, coalesce(v, 'no violation');
  END IF;
END $$;

CREATE FUNCTION pg_temp.sci_expect_function_clean(p_label text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v text := pg_temp.sci_function_violation();
BEGIN
  IF v IS NOT NULL THEN RAISE EXCEPTION '%: function security differs from the model: %', p_label, v; END IF;
END $$;

-- Baseline: the proposal exactly matches the model.
SELECT pg_temp.sci_expect_function_clean('baseline');

-- Negative regression probes. Each one is applied, must be reported, and is reverted.
-- a) Direct EXECUTE on the internal access helper for clients.
GRANT EXECUTE ON FUNCTION public.peki_scientific_access_of(uuid) TO authenticated;
SELECT pg_temp.sci_expect_function_violation('access_of to authenticated', 'authenticated has EXECUTE on peki_scientific_access_of(uuid)');
REVOKE EXECUTE ON FUNCTION public.peki_scientific_access_of(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.peki_scientific_access_of(uuid) TO anon;
SELECT pg_temp.sci_expect_function_violation('access_of to anon', 'anon has EXECUTE on peki_scientific_access_of(uuid)');
REVOKE EXECUTE ON FUNCTION public.peki_scientific_access_of(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.peki_scientific_access_of(uuid) TO service_role;
SELECT pg_temp.sci_expect_function_violation('access_of to service_role', 'service_role has EXECUTE on peki_scientific_access_of(uuid)');
REVOKE EXECUTE ON FUNCTION public.peki_scientific_access_of(uuid) FROM service_role;
SELECT pg_temp.sci_expect_function_clean('after access_of probes');

-- b) PUBLIC grant (the PostgreSQL default for new functions) on an entry point and on a validator.
GRANT EXECUTE ON FUNCTION public.peki_scientific_status() TO PUBLIC;
SELECT pg_temp.sci_expect_function_violation('status to PUBLIC', '% EXECUTE on peki_scientific_status()');
REVOKE EXECUTE ON FUNCTION public.peki_scientific_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.peki_scientific_document_errors(jsonb,date) TO PUBLIC;
SELECT pg_temp.sci_expect_function_violation('document_errors to PUBLIC', 'public has EXECUTE on peki_scientific_document_errors(jsonb,date)');
REVOKE EXECUTE ON FUNCTION public.peki_scientific_document_errors(jsonb,date) FROM PUBLIC;
SELECT pg_temp.sci_expect_function_clean('after PUBLIC probes');

-- c) Privilege inherited through a role membership (no direct grant to the client role).
CREATE ROLE peki_sci_fn_probe NOLOGIN;
GRANT EXECUTE ON FUNCTION public.peki_scientific_commit(uuid,text,text) TO peki_sci_fn_probe;
-- A direct grant to a non-client role is itself outside the allowlist.
SELECT pg_temp.sci_expect_function_violation('commit to a probe role', 'peki_sci_fn_probe has a direct ACL entry on peki_scientific_commit(uuid,text,text)');
GRANT peki_sci_fn_probe TO authenticated;
SELECT pg_temp.sci_expect_function_violation('inherited commit for authenticated', 'authenticated has EXECUTE on peki_scientific_commit(uuid,text,text)');
REVOKE peki_sci_fn_probe FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.peki_scientific_commit(uuid,text,text) FROM peki_sci_fn_probe;
GRANT EXECUTE ON FUNCTION public.peki_scientific_access_of(uuid) TO peki_sci_fn_probe;
GRANT peki_sci_fn_probe TO service_role;
SELECT pg_temp.sci_expect_function_violation('inherited access_of for service_role', 'service_role has EXECUTE on peki_scientific_access_of(uuid)');
REVOKE peki_sci_fn_probe FROM service_role;
REVOKE EXECUTE ON FUNCTION public.peki_scientific_access_of(uuid) FROM peki_sci_fn_probe;
SELECT pg_temp.sci_expect_function_clean('after inherited probes');

-- d) Crossed client roles and a missing required grant.
GRANT EXECUTE ON FUNCTION public.peki_scientific_set_opt_in(boolean) TO service_role;
SELECT pg_temp.sci_expect_function_violation('set_opt_in to service_role', 'service_role has EXECUTE on peki_scientific_set_opt_in(boolean)');
REVOKE EXECUTE ON FUNCTION public.peki_scientific_set_opt_in(boolean) FROM service_role;
GRANT EXECUTE ON FUNCTION public.peki_scientific_set_mode(text,text) TO authenticated;
SELECT pg_temp.sci_expect_function_violation('set_mode to authenticated', 'authenticated has EXECUTE on peki_scientific_set_mode(text,text)');
REVOKE EXECUTE ON FUNCTION public.peki_scientific_set_mode(text,text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.peki_scientific_require_service() TO anon;
SELECT pg_temp.sci_expect_function_violation('require_service to anon', 'anon has EXECUTE on peki_scientific_require_service()');
REVOKE EXECUTE ON FUNCTION public.peki_scientific_require_service() FROM anon;
REVOKE EXECUTE ON FUNCTION public.peki_scientific_status() FROM authenticated;
SELECT pg_temp.sci_expect_function_violation('status revoked from authenticated', 'authenticated lacks EXECUTE on peki_scientific_status()');
GRANT EXECUTE ON FUNCTION public.peki_scientific_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.peki_scientific_status() TO authenticated WITH GRANT OPTION;
SELECT pg_temp.sci_expect_function_violation('grant option', 'a grant option exists on peki_scientific_status()');
REVOKE GRANT OPTION FOR EXECUTE ON FUNCTION public.peki_scientific_status() FROM authenticated;
SELECT pg_temp.sci_expect_function_clean('after role probes');

-- e) Wrong owner (a SECURITY DEFINER helper running with another role's rights).
ALTER FUNCTION public.peki_scientific_access_of(uuid) OWNER TO peki_sci_fn_probe;
SELECT pg_temp.sci_expect_function_violation('owner of access_of', 'peki_scientific_access_of(uuid) is owned by peki_sci_fn_probe');
ALTER FUNCTION public.peki_scientific_access_of(uuid) OWNER TO postgres;
ALTER FUNCTION public.peki_guard_scientific_state() OWNER TO peki_sci_fn_probe;
SELECT pg_temp.sci_expect_function_violation('owner of guard', 'peki_guard_scientific_state() is owned by peki_sci_fn_probe');
ALTER FUNCTION public.peki_guard_scientific_state() OWNER TO postgres;
ALTER FUNCTION public.peki_guard_plan_identity() SECURITY DEFINER;
SELECT pg_temp.sci_expect_function_violation('identity guard definer', 'peki_guard_plan_identity() is SECURITY DEFINER (expected INVOKER)');
ALTER FUNCTION public.peki_guard_plan_identity() SECURITY INVOKER;
GRANT EXECUTE ON FUNCTION public.peki_guard_plan_identity() TO authenticated;
SELECT pg_temp.sci_expect_function_violation('identity guard to authenticated', 'authenticated has EXECUTE on peki_guard_plan_identity()');
REVOKE EXECUTE ON FUNCTION public.peki_guard_plan_identity() FROM authenticated;
SELECT pg_temp.sci_expect_function_clean('after owner probes');

-- f) SECURITY DEFINER / INVOKER flipped.
ALTER FUNCTION public.peki_scientific_access_of(uuid) SECURITY INVOKER;
SELECT pg_temp.sci_expect_function_violation('access_of invoker', 'peki_scientific_access_of(uuid) is SECURITY INVOKER (expected DEFINER)');
ALTER FUNCTION public.peki_scientific_access_of(uuid) SECURITY DEFINER;
ALTER FUNCTION public.peki_scientific_commit(uuid,text,text) SECURITY INVOKER;
SELECT pg_temp.sci_expect_function_violation('commit invoker', 'peki_scientific_commit(uuid,text,text) is SECURITY INVOKER (expected DEFINER)');
ALTER FUNCTION public.peki_scientific_commit(uuid,text,text) SECURITY DEFINER;
ALTER FUNCTION public.peki_scientific_mask(jsonb) SECURITY DEFINER;
SELECT pg_temp.sci_expect_function_violation('mask definer', 'peki_scientific_mask(jsonb) is SECURITY DEFINER (expected INVOKER)');
ALTER FUNCTION public.peki_scientific_mask(jsonb) SECURITY INVOKER;
SELECT pg_temp.sci_expect_function_clean('after definer probes');

-- g) search_path not pinned or pinned to a schema clients can write to.
ALTER FUNCTION public.peki_scientific_access_of(uuid) SET search_path = public;
SELECT pg_temp.sci_expect_function_violation('access_of search_path public', 'peki_scientific_access_of(uuid) has config {search_path=public}');
ALTER FUNCTION public.peki_scientific_access_of(uuid) SET search_path = '';
ALTER FUNCTION public.peki_scientific_is_plan(jsonb) RESET search_path;
SELECT pg_temp.sci_expect_function_violation('is_plan without search_path', 'peki_scientific_is_plan(jsonb) has config NULL');
ALTER FUNCTION public.peki_scientific_is_plan(jsonb) SET search_path = '';
ALTER FUNCTION public.peki_scientific_store_preview(uuid,text,text,jsonb,jsonb,timestamptz,text,text,date,timestamptz) SET work_mem = '64kB';
SELECT pg_temp.sci_expect_function_violation('extra config', 'peki_scientific_store_preview(%) has config %work_mem%');
ALTER FUNCTION public.peki_scientific_store_preview(uuid,text,text,jsonb,jsonb,timestamptz,text,text,date,timestamptz) RESET work_mem;
SELECT pg_temp.sci_expect_function_clean('after config probes');

-- h) An unexpected overload of a known name, and a disabled guard trigger.
CREATE FUNCTION public.peki_scientific_status(p_user uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT '{}'::jsonb $$;
REVOKE ALL ON FUNCTION public.peki_scientific_status(uuid) FROM PUBLIC;
SELECT pg_temp.sci_expect_function_violation('overload', 'unexpected function peki_scientific_status(uuid)');
DROP FUNCTION public.peki_scientific_status(uuid);
ALTER TABLE public.peki_coach_state DISABLE TRIGGER peki_coach_state_guard_scientific;
SELECT pg_temp.sci_expect_function_violation('trigger disabled', 'the scientific guard trigger is not bound and enabled on peki_coach_state');
ALTER TABLE public.peki_coach_state ENABLE TRIGGER peki_coach_state_guard_scientific;

DROP ROLE peki_sci_fn_probe;
SELECT pg_temp.sci_expect_function_clean('final');
DO $$ BEGIN RAISE NOTICE 'peki scientific function security assertions passed'; END $$;
