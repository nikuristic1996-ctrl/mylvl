-- Disposable-PostgreSQL assertions for the prepared Phase 6.22b migration (camera recognizer v3).
-- Runs only in CI / local throwaway databases after the v2 migration; uses synthetic sessions.
do $$
declare
  fn regprocedure := 'public.reserve_camera_exercise_award(uuid,uuid,jsonb)'::regprocedure;
  test_user constant uuid := '11111111-1111-4111-8111-111111111111';
  before_xp integer;
  v1_until timestamptz;
  v2_until timestamptz;
  result jsonb;
  rejected boolean;
  v3_base jsonb := jsonb_build_object(
    'exerciseType','pushups','metricType','repetitions','reportedReps',15,'detectedReps',14,
    'confidence',0.85,'recordingDurationSeconds',35,'usableFrames',420,'usableRatio',0.8,
    'totalFrames',525,'missingPoseFrames',80,'frozenFrames',3,'medianFrameIntervalMs',66.7,'p95InferenceMs',48.5,
    'detectedPerspective','diagonal','poseDelegate','CPU',
    'modelVersion','pose_landmarker_lite_float16_v1','validationVersion','mylvl-pose-v3');
  session uuid;
  bad jsonb;
  bad_cases jsonb[];
begin
  select coalesce(sum(exp_amount),0) into before_xp from public.experience_transactions;
  select accepted_until into v1_until from public.camera_validation_versions where validation_version='mylvl-pose-v1';

  if has_function_privilege('anon', fn, 'EXECUTE') or has_function_privilege('authenticated', fn, 'EXECUTE')
    or not has_function_privilege('service_role', fn, 'EXECUTE') then
    raise exception 'Camera reservation function execution grants changed';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.camera_validation_versions'::regclass)
    or has_table_privilege('authenticated','public.camera_validation_versions','SELECT') then
    raise exception 'camera_validation_versions must stay private';
  end if;
  -- v3 is current, v2 gets a 14-day transition window, v1 keeps the window set by 6.22a.
  if not exists (select 1 from public.camera_validation_versions where validation_version='mylvl-pose-v3'
      and model_version='pose_landmarker_lite_float16_v1' and accepted_until is null) then
    raise exception 'v3 must be the current (open-ended) version';
  end if;
  select accepted_until into v2_until from public.camera_validation_versions where validation_version='mylvl-pose-v2';
  if v2_until is null or v2_until not between now() + interval '13 days' and now() + interval '15 days' then
    raise exception 'v2 must expire 14 days after the v3 migration, got %', v2_until;
  end if;
  if v1_until is null or v1_until > now() + interval '15 days' then
    raise exception 'v1 window must not be extended by the v3 migration';
  end if;

  -- A consistent v3 session (with optional perspective / delegate) is reserved.
  session := 'c3000000-0000-4000-8000-000000000001';
  result := public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
    'activity_type','pushups','source','camera','source_key',session::text,'activity_date',now()::text,'exercise_validation',v3_base));
  if (result->>'duplicate')::boolean or result->>'status' <> 'pending'
    or (select repetitions from public.activities where id=(result->>'activity_id')::uuid) <> 14 then
    raise exception 'valid v3 camera session was not reserved: %', result;
  end if;
  -- Idempotent: the same session returns the existing reservation.
  result := public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
    'activity_type','pushups','source','camera','source_key',session::text,'activity_date',now()::text,'exercise_validation',v3_base));
  if not (result->>'duplicate')::boolean then raise exception 'v3 reservation is not idempotent'; end if;

  -- v2 remains accepted during its transition window and still gets the consistency checks.
  session := 'c3000000-0000-4000-8000-000000000002';
  result := public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
    'activity_type','pushups','source','camera','source_key',session::text,'activity_date',now()::text,
    'exercise_validation', v3_base - 'detectedPerspective' - 'poseDelegate' || jsonb_build_object('validationVersion','mylvl-pose-v2')));
  if result->>'status' <> 'pending' then raise exception 'v2 session must be accepted during its transition window'; end if;

  bad_cases := array[
    v3_base - 'totalFrames',
    v3_base - 'medianFrameIntervalMs',
    v3_base - 'p95InferenceMs',
    v3_base || jsonb_build_object('totalFrames', 419),
    v3_base || jsonb_build_object('usableRatio', 0.9),
    v3_base || jsonb_build_object('missingPoseFrames', 100, 'frozenFrames', 10),
    v3_base || jsonb_build_object('medianFrameIntervalMs', 2500),
    v3_base || jsonb_build_object('p95InferenceMs', 20000),
    v3_base || jsonb_build_object('recordingDurationSeconds', 3, 'reportedReps', 12, 'detectedReps', 12),
    v3_base || jsonb_build_object('validationVersion', 'mylvl-pose-v4'),
    v3_base || jsonb_build_object('modelVersion', 'pose_landmarker_full_float16_v1'),
    v3_base || jsonb_build_object('reportedReps', 20, 'detectedReps', 17),
    v3_base || jsonb_build_object('confidence', 0.59),
    v3_base || jsonb_build_object('usableRatio', 0.64, 'usableFrames', 336),
    (v3_base - 'detectedPerspective' - 'poseDelegate') || jsonb_build_object('validationVersion','mylvl-pose-v2', 'totalFrames', 10)
  ];
  for i in 1..array_length(bad_cases, 1) loop
    bad := bad_cases[i];
    session := ('c3000000-0000-4000-8000-0000000001' || lpad(i::text, 2, '0'))::uuid;
    rejected := false;
    begin
      perform public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
        'activity_type','pushups','source','camera','source_key',session::text,'activity_date',now()::text,'exercise_validation',bad));
    exception when others then rejected := true;
    end;
    if not rejected then raise exception 'invalid v3 case % was accepted: %', i, bad; end if;
  end loop;

  -- Plank v3: a hold longer than the recording is rejected; a valid hold is reserved.
  session := 'c3000000-0000-4000-8000-000000000201';
  rejected := false;
  begin
    perform public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
      'activity_type','plank','source','camera','source_key',session::text,'activity_date',now()::text,
      'exercise_validation', jsonb_build_object('exerciseType','plank','metricType','hold_seconds','reportedHoldSeconds',30,'detectedHoldSeconds',30,
        'confidence',0.9,'recordingDurationSeconds',25,'usableFrames',300,'usableRatio',0.8,'totalFrames',375,'missingPoseFrames',20,'frozenFrames',0,
        'medianFrameIntervalMs',66.7,'p95InferenceMs',40,'modelVersion','pose_landmarker_lite_float16_v1','validationVersion','mylvl-pose-v3')));
  exception when others then rejected := true;
  end;
  if not rejected then raise exception 'v3 plank hold longer than the recording was accepted'; end if;
  session := 'c3000000-0000-4000-8000-000000000202';
  result := public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
    'activity_type','plank','source','camera','source_key',session::text,'activity_date',now()::text,
    'exercise_validation', jsonb_build_object('exerciseType','plank','metricType','hold_seconds','reportedHoldSeconds',30,'detectedHoldSeconds',28.5,
      'confidence',0.9,'recordingDurationSeconds',33,'usableFrames',400,'usableRatio',0.8,'totalFrames',500,'missingPoseFrames',40,'frozenFrames',0,
      'medianFrameIntervalMs',66.7,'p95InferenceMs',40,'modelVersion','pose_landmarker_lite_float16_v1','validationVersion','mylvl-pose-v3')));
  if result->>'status' <> 'pending' then raise exception 'valid v3 plank was not reserved: %', result; end if;

  -- After its window v2 is rejected automatically; v3 keeps working.
  update public.camera_validation_versions set accepted_until = now() - interval '1 second' where validation_version = 'mylvl-pose-v2';
  session := 'c3000000-0000-4000-8000-000000000301';
  rejected := false;
  begin
    perform public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
      'activity_type','pushups','source','camera','source_key',session::text,'activity_date',now()::text,
      'exercise_validation', v3_base - 'detectedPerspective' - 'poseDelegate' || jsonb_build_object('validationVersion','mylvl-pose-v2')));
  exception when others then rejected := true;
  end;
  if not rejected then raise exception 'expired v2 session was accepted'; end if;
  session := 'c3000000-0000-4000-8000-000000000302';
  result := public.reserve_camera_exercise_award(test_user, session, jsonb_build_object(
    'activity_type','pushups','source','camera','source_key',session::text,'activity_date',now()::text,'exercise_validation',v3_base));
  if result->>'status' <> 'pending' then raise exception 'v3 must stay accepted after v2 expired'; end if;

  if (select coalesce(sum(exp_amount),0) from public.experience_transactions) <> before_xp then
    raise exception 'camera reservation changed EXP';
  end if;
  if (select accepted_until from public.camera_validation_versions where validation_version='mylvl-pose-v1') is distinct from v1_until then
    raise exception 'v1 window changed';
  end if;

  -- Restore the v2 window so later fixtures keep working.
  update public.camera_validation_versions set accepted_until = v2_until where validation_version = 'mylvl-pose-v2';
end $$;

select 'Camera pose v3 migration assertions passed' as result;
