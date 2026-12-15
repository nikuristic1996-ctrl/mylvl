-- Phase 9.4c.8 race, phase 2, session "behind the migration": starts while the migration holds its locks. An old
-- finalizer of X waits and then gets the duplicate answer (no second EXP); new bookings of every source wait and are then
-- refused because bookings are frozen.
select set_config('request.jwt.claim.role','service_role',false);
insert into public.ci948r_log(event) values ('p2_behind_started');
do $$
declare r jsonb;
begin
  r := public.ci948r_book('c9480000-0000-4000-8000-0000000000f1', 'c9480000-0000-4000-8000-0000000000a1');
  if (r->>'duplicate')::boolean is not true then raise exception 'ci948r: finalizer behind the migration booked again: %', r; end if;
end $$;
insert into public.ci948r_log(event) values ('p2_behind_finalizer_done');
select public.ci948r_expect($q$select public.ci948r_shot('c9480000-0000-4000-8000-0000000000f1',
  'c9480000-0000-4000-8000-0000000000a3', '2025-03-03T10:00:00Z', 5)$q$, 'MP503');
select public.ci948r_expect($q$select public.reserve_screenshot_activity_award('c9480000-0000-4000-8000-0000000000f1',
  'c9480000-0000-4000-8000-0000000000a4', jsonb_build_object('activity_type','Running','activity_date','2025-03-03T12:00:00Z',
  'duration_minutes',30,'distance_km',5,'source','manual','source_key','ci948r:manual'))$q$, 'MP503');
select public.ci948r_expect($q$select public.reserve_nose_counter_award('c9480000-0000-4000-8000-0000000000f1',
  'c9480000-0000-4000-8000-0000000000a5', jsonb_build_object('activity_type','pushups','source','nose_counter',
  'source_key','c9480000-0000-4000-8000-0000000000a5','activity_date',now(),'duration_minutes',2,'repetitions',10,
  'nose_counter_confirmed',true))$q$, 'MP503');
select public.ci948r_expect($q$select public.reserve_camera_exercise_award('c9480000-0000-4000-8000-0000000000f1',
  'c9480000-0000-4000-8000-0000000000a6', jsonb_build_object('activity_type','squats','source','camera',
  'source_key','c9480000-0000-4000-8000-0000000000a6','activity_date',now(),'exercise_validation',jsonb_build_object(
  'sessionId','c9480000-0000-4000-8000-0000000000a6','exerciseType','squats','metricType','repetitions','reportedReps',15,
  'detectedReps',14,'confidence',0.85,'recordingDurationSeconds',35,'usableFrames',420,'usableRatio',0.8,'totalFrames',525,
  'missingPoseFrames',80,'frozenFrames',3,'medianFrameIntervalMs',66.7,'p95InferenceMs',48.5,
  'modelVersion','pose_landmarker_lite_float16_v1','validationVersion','mylvl-pose-v3')))$q$, 'MP503');
insert into public.ci948r_log(event) values ('p2_behind_done');
