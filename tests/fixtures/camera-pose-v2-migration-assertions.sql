-- Disposable-PostgreSQL assertions for the prepared Phase 6.22a migration (camera recognizer v2).
-- Runs only in CI / local throwaway databases; uses synthetic sessions for the seeded test user.
do $$
declare
  v1_until timestamptz;
  fn regprocedure := 'public.reserve_camera_exercise_award(uuid,uuid,jsonb)'::regprocedure;
  test_user constant uuid := '11111111-1111-4111-8111-111111111111';
  before_xp integer;
  result jsonb;
  rejected boolean;
  v2_base jsonb := jsonb_build_object(
    'exerciseType','squats','metricType','repetitions','reportedReps',20,'detectedReps',19,
    'confidence',0.9,'recordingDurationSeconds',40,'usableFrames',500,'usableRatio',0.8,
    'totalFrames',625,'missingPoseFrames',60,'frozenFrames',5,'medianFrameIntervalMs',66.7,'p95InferenceMs',41.2,
    'modelVersion','pose_landmarker_lite_float16_v1','validationVersion','mylvl-pose-v2');
  session uuid;
  bad jsonb;
  bad_cases jsonb[];
begin
  select coalesce(sum(exp_amount),0) into before_xp from public.experience_transactions;

  -- Version policy table is private: RLS on, no table privileges for API roles.
  if not (select relrowsecurity from pg_class where oid = 'public.camera_validation_versions'::regclass) then
    raise exception 'camera_validation_versions must have RLS enabled';
  end if;
  if has_table_privilege('anon','public.camera_validation_versions','SELECT')
    or has_table_privilege('authenticated','public.camera_validation_versions','SELECT')
    or has_table_privilege('service_role','public.camera_validation_versions','SELECT')
    or has_table_privilege('authenticated','public.camera_validation_versions','INSERT')
    or has_table_privilege('authenticated','public.camera_validation_versions','UPDATE') then
    raise exception 'camera_validation_versions must not be readable or writable by API roles';
  end if;
  if has_function_privilege('anon', fn, 'EXECUTE') or has_function_privilege('authenticated', fn, 'EXECUTE')
    or not has_function_privilege('service_role', fn, 'EXECUTE') then
    raise exception 'Camera reservation function execution grants changed';
  end if;
  if (select accepted_until from public.camera_validation_versions where validation_version='mylvl-pose-v2') is not null
    or (select accepted_until from public.camera_validation_versions where validation_version='mylvl-pose-v1') not between now() + interval '13 days' and now() + interval '15 days' then
    raise exception 'v1 must expire 14 days after the migration and v2 must stay current';
  end if;

  -- A consistent v2 session is reserved.
  session := 'c2000000-0000-4000-8000-000000000001';
  result := public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
    'activity_type','squats','source','camera','source_key',session::text,'activity_date',now()::text,'exercise_validation',v2_base));
  if (result->>'duplicate')::boolean or result->>'status' <> 'pending'
    or (select repetitions from public.activities where id=(result->>'activity_id')::uuid) <> 19 then
    raise exception 'valid v2 camera session was not reserved: %', result;
  end if;

  -- v1 remains accepted during the rollout window (backward compatibility).
  session := 'c2000000-0000-4000-8000-000000000002';
  result := public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
    'activity_type','squats','source','camera','source_key',session::text,'activity_date',now()::text,
    'exercise_validation', jsonb_build_object('exerciseType','squats','metricType','repetitions','reportedReps',10,'detectedReps',10,
      'confidence',0.9,'recordingDurationSeconds',30,'usableFrames',200,'usableRatio',0.9,
      'modelVersion','pose_landmarker_lite_float16_v1','validationVersion','mylvl-pose-v1')));
  if result->>'status' <> 'pending' then raise exception 'v1 session must be accepted during the rollout window'; end if;

  -- Inconsistent or implausible v2 reports, unknown versions and the unchanged limits all fail.
  bad_cases := array[
    v2_base - 'totalFrames',
    v2_base - 'medianFrameIntervalMs',
    v2_base - 'p95InferenceMs',
    v2_base || jsonb_build_object('totalFrames', 499),
    v2_base || jsonb_build_object('usableRatio', 0.9),
    v2_base || jsonb_build_object('missingPoseFrames', 120, 'frozenFrames', 10),
    v2_base || jsonb_build_object('frozenFrames', -1),
    v2_base || jsonb_build_object('medianFrameIntervalMs', 0),
    v2_base || jsonb_build_object('medianFrameIntervalMs', 2500),
    v2_base || jsonb_build_object('p95InferenceMs', 20000),
    v2_base || jsonb_build_object('recordingDurationSeconds', 3, 'reportedReps', 12, 'detectedReps', 12),
    v2_base || jsonb_build_object('validationVersion', 'mylvl-pose-v3'),
    v2_base || jsonb_build_object('modelVersion', 'pose_landmarker_full_float16_v1'),
    v2_base || jsonb_build_object('reportedReps', 20, 'detectedReps', 17),
    v2_base || jsonb_build_object('confidence', 0.59),
    v2_base || jsonb_build_object('usableRatio', 0.64, 'usableFrames', 400)
  ];
  for i in 1..array_length(bad_cases, 1) loop
    bad := bad_cases[i];
    session := ('c2000000-0000-4000-8000-0000000001' || lpad(i::text, 2, '0'))::uuid;
    rejected := false;
    begin
      perform public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
        'activity_type','squats','source','camera','source_key',session::text,'activity_date',now()::text,'exercise_validation',bad));
    exception when others then rejected := true;
    end;
    if not rejected then raise exception 'invalid v2 case % was accepted: %', i, bad; end if;
  end loop;

  -- A plank hold longer than the recording is rejected for v2.
  session := 'c2000000-0000-4000-8000-000000000201';
  rejected := false;
  begin
    perform public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
      'activity_type','plank','source','camera','source_key',session::text,'activity_date',now()::text,
      'exercise_validation', jsonb_build_object('exerciseType','plank','metricType','hold_seconds','reportedHoldSeconds',30,'detectedHoldSeconds',30,
        'confidence',0.9,'recordingDurationSeconds',25,'usableFrames',300,'usableRatio',0.8,'totalFrames',375,'missingPoseFrames',20,'frozenFrames',0,
        'medianFrameIntervalMs',66.7,'p95InferenceMs',40,'modelVersion','pose_landmarker_lite_float16_v1','validationVersion','mylvl-pose-v2')));
  exception when others then rejected := true;
  end;
  if not rejected then raise exception 'plank hold longer than the recording was accepted'; end if;

  -- After the rollout window v1 is rejected automatically; v2 keeps working.
  select accepted_until into v1_until from public.camera_validation_versions where validation_version = 'mylvl-pose-v1';
  update public.camera_validation_versions set accepted_until = now() - interval '1 second' where validation_version = 'mylvl-pose-v1';
  session := 'c2000000-0000-4000-8000-000000000301';
  rejected := false;
  begin
    perform public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
      'activity_type','squats','source','camera','source_key',session::text,'activity_date',now()::text,
      'exercise_validation', jsonb_build_object('exerciseType','squats','metricType','repetitions','reportedReps',10,'detectedReps',10,
        'confidence',0.9,'recordingDurationSeconds',30,'usableFrames',200,'usableRatio',0.9,
        'modelVersion','pose_landmarker_lite_float16_v1','validationVersion','mylvl-pose-v1')));
  exception when others then rejected := true;
  end;
  if not rejected then raise exception 'expired v1 session was accepted'; end if;
  session := 'c2000000-0000-4000-8000-000000000302';
  result := public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
    'activity_type','squats','source','camera','source_key',session::text,'activity_date',now()::text,'exercise_validation',v2_base));
  if result->>'status' <> 'pending' then raise exception 'v2 must stay accepted after v1 expired'; end if;

  -- Reservation never awards EXP by itself.
  if (select coalesce(sum(exp_amount),0) from public.experience_transactions) <> before_xp then
    raise exception 'camera reservation changed EXP';
  end if;

  -- Restore the v1 transition window so later fixtures (v1 payloads) keep working.
  update public.camera_validation_versions set accepted_until = v1_until where validation_version = 'mylvl-pose-v1';
end $$;

select 'Camera pose v2 migration assertions passed' as result;
