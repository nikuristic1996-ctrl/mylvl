\set ON_ERROR_STOP on
DO $$
DECLARE
  v_state jsonb;
  v_next jsonb;
  v_event jsonb;
  v_updated timestamptz;
  v_result jsonb;
  v_uid uuid := 'aabbccdd-0000-4000-8000-000000000001';
  v_idem text := 'peki-adapt:6.10.9.2:reduce_effort:future:synthetic-test-key';
  v_old_workout jsonb;
  v_new_workout jsonb;
  v_check record;
  v_priv text;
  v_function text;
  v_acl text[];
BEGIN
  INSERT INTO auth.users(id) VALUES (v_uid),('aabbccdd-0000-4000-8000-000000000002');
  v_state := jsonb_build_object('schemaVersion',1,'history','[]'::jsonb,'plan',jsonb_build_object(
    'engineVersion','1.1','createdAt','2026-10-01T00:00:00Z',
    'profile',jsonb_build_object('eventName','Test','eventDate',(current_date+60)::text,'automaticAdaptationEnabled',true),
    'adjustments','[]'::jsonb,
    'weeks',jsonb_build_array(jsonb_build_object(
      'number',7,'startsOn',current_date::text,'endsOn',(current_date+6)::text,'phase','base','plannedKm',8,'objective','Base',
      'workouts',jsonb_build_array(jsonb_build_object(
        'id','future','date',(current_date+3)::text,'week',7,'kind','quality','title','Synthetic',
        'distanceKm',8,'durationMinutes',40,'structure','Intervals','effort','Hard','purpose','Training','status','planned'
      ))
    ))
  ));
  INSERT INTO public.peki_coach_state(user_id,state) VALUES (v_uid,v_state);
  SELECT updated_at INTO v_updated FROM public.peki_coach_state WHERE user_id=v_uid;
  v_old_workout := v_state #> '{plan,weeks,0,workouts,0}';
  v_new_workout := v_old_workout || jsonb_build_object('distanceKm',6.8,'durationMinutes',34,'effort','Easy');
  v_next := jsonb_set(v_state,'{plan,weeks,0,workouts,0}',v_new_workout,false);
  v_next := jsonb_set(v_next,'{plan,weeks,0,plannedKm}','6.8'::jsonb,false);
  v_next := jsonb_set(v_next,'{plan,adjustments}',jsonb_build_array(jsonb_build_object('id',v_idem,'createdAt',now(),'reason','synthetic','change','{}')),false);
  v_event := jsonb_build_object(
    'idempotencyKey',v_idem,'ruleVersion','6.10.9.2','trigger','workout_feedback','action','reduce_effort',
    'targetWorkoutId','future','reasonKey','synthetic test','confidence','moderate',
    'before',jsonb_build_object('date',v_old_workout->>'date','distanceKm',8,'durationMinutes',40,'effort','Hard'),
    'after',jsonb_build_object('date',v_new_workout->>'date','distanceKm',6.8,'durationMinutes',34,'effort','Easy'),
    'dataBasisKeys',jsonb_build_array('synthetic'),'heuristicKeys',jsonb_build_array('synthetic'),
    'evidenceClaimIds','[]'::jsonb,'basePlanFingerprint','synthetic-fingerprint'
  );
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  v_result := public.peki_apply_adaptation(v_uid,v_state,v_updated,v_idem,v_next,v_event);
  IF v_result->>'status' <> 'applied' THEN RAISE EXCEPTION 'expected apply, got %',v_result; END IF;
  v_result := public.peki_apply_adaptation(v_uid,v_state,v_updated,v_idem,v_next,v_event);
  IF v_result->>'status' <> 'duplicate' THEN RAISE EXCEPTION 'expected duplicate, got %',v_result; END IF;
  IF (SELECT count(*) FROM public.peki_adaptation_events WHERE user_id=v_uid AND idempotency_key=v_idem) <> 1 THEN
    RAISE EXCEPTION 'idempotency ledger did not contain exactly one row';
  END IF;
  IF (SELECT state #>> '{plan,weeks,0,workouts,0,distanceKm}' FROM public.peki_coach_state WHERE user_id=v_uid) <> '6.8' THEN
    RAISE EXCEPTION 'workout update not persisted';
  END IF;
  IF (SELECT state #>> '{plan,weeks,0,workouts,0,status}' FROM public.peki_coach_state WHERE user_id=v_uid) <> 'planned' THEN
    RAISE EXCEPTION 'workout status was changed';
  END IF;
END $$;

DO $$
DECLARE
  v_priv text;
  v_table text := 'public.peki_adaptation_events';
  v_functions text[] := ARRAY[
    'public.peki_save_coach_state(jsonb,jsonb)',
    'public.peki_apply_adaptation(uuid,jsonb,timestamp with time zone,text,jsonb,jsonb)',
    'public.peki_revert_adaptation(uuid,uuid)'
  ];
  v_fn text;
  v_proc record;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.peki_adaptation_events'::regclass) THEN RAISE EXCEPTION 'RLS disabled'; END IF;
  FOR v_priv IN SELECT unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) LOOP
    IF has_table_privilege('anon',v_table,v_priv) THEN RAISE EXCEPTION 'anon has %',v_priv; END IF;
    IF has_table_privilege('authenticated',v_table,v_priv) <> (v_priv='SELECT') THEN RAISE EXCEPTION 'authenticated allowlist mismatch: %',v_priv; END IF;
    IF has_table_privilege('service_role',v_table,v_priv) <> (v_priv IN ('SELECT','INSERT','UPDATE')) THEN RAISE EXCEPTION 'service_role allowlist mismatch: %',v_priv; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM aclexplode((SELECT coalesce(relacl,acldefault('r',relowner)) FROM pg_class WHERE oid=v_table::regclass)) a WHERE a.grantee=0) THEN
    RAISE EXCEPTION 'PUBLIC has direct table privileges';
  END IF;
  FOR v_fn IN SELECT unnest(v_functions) LOOP
    IF v_fn LIKE '%peki_save_coach_state%' THEN
      IF NOT has_function_privilege('authenticated',v_fn,'EXECUTE') OR has_function_privilege('anon',v_fn,'EXECUTE') OR has_function_privilege('service_role',v_fn,'EXECUTE') THEN
        RAISE EXCEPTION 'save RPC execute allowlist mismatch';
      END IF;
    ELSE
      IF NOT has_function_privilege('service_role',v_fn,'EXECUTE') OR has_function_privilege('anon',v_fn,'EXECUTE') OR has_function_privilege('authenticated',v_fn,'EXECUTE') THEN
        RAISE EXCEPTION 'server RPC execute allowlist mismatch: %',v_fn;
      END IF;
    END IF;
    IF EXISTS (SELECT 1 FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid=v_fn::regprocedure)) a WHERE a.grantee=0) THEN
      RAISE EXCEPTION 'PUBLIC has function execute on %',v_fn;
    END IF;
  END LOOP;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.peki_apply_adaptation(uuid,jsonb,timestamp with time zone,text,jsonb,jsonb)'::regprocedure)
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.peki_revert_adaptation(uuid,uuid)'::regprocedure) THEN
    RAISE EXCEPTION 'server mutation RPC must be SECURITY DEFINER';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p, LATERAL pg_options_to_table(coalesce(p.proconfig, ARRAY[]::text[])) option
     WHERE p.oid='public.peki_apply_adaptation(uuid,jsonb,timestamp with time zone,text,jsonb,jsonb)'::regprocedure
       AND option.option_name='search_path' AND btrim(option.option_value, '"')=''
  ) THEN
    RAISE EXCEPTION 'apply RPC search_path is not empty';
  END IF;
END $$;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aabbccdd-0000-4000-8000-000000000002',true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.peki_adaptation_events) <> 0 THEN RAISE EXCEPTION 'RLS exposed another user adaptation event'; END IF;
END $$;
ROLLBACK;

SELECT 'PEKI adaptive migration assertions passed' AS result;
