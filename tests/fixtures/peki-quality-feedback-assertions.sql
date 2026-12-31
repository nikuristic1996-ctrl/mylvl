-- Checks supabase/proposals/peki_quality_feedback.sql on a disposable database that holds both patched functions and the
-- test plans of peki-scientific-sql-fixtures.mjs. Everything is rolled back.
begin;
do $$
declare v jsonb;
begin
  foreach v in array array['{"done":"planned"}'::jsonb, '{"done":"none"}', '{"done":"different"}', '{"done":"different","reps":8,"each":400,"pace":"faster"}', '{"done":"different","reps":1,"each":10}', '{"done":"different","reps":40,"each":10000}'] loop
    assert public.peki_quality_answer_ok(v), 'refused ' || v;
  end loop;
  foreach v in array array['null'::jsonb, '[]', '"planned"', '{}', '{"done":1}', '{"done":"more"}', '{"done":"planned","reps":5}', '{"done":"none","pace":"planned"}', '{"done":"different","reps":0}', '{"done":"different","reps":41}',
    '{"done":"different","reps":5.5}', '{"done":"different","reps":"5"}', '{"done":"different","reps":null}', '{"done":"different","each":9}', '{"done":"different","each":10001}', '{"done":"different","each":[400]}', '{"done":"different","pace":"fast"}', '{"done":"different","pace":null}', '{"done":"different","note":"x"}'] loop
    assert not public.peki_quality_answer_ok(v), 'accepted ' || v;
  end loop;
  assert not has_function_privilege('authenticated','public.peki_quality_answer_ok(jsonb)','execute') and not has_function_privilege('anon','public.peki_quality_answer_ok(jsonb)','execute'), 'helper is internal';
  assert has_function_privilege('authenticated','public.peki_complete_linked_workout(uuid,text,jsonb)','execute') and not has_function_privilege('anon','public.peki_complete_linked_workout(uuid,text,jsonb)','execute'), 'grants of the completion path are unchanged';
  assert not has_function_privilege('authenticated','public.peki_scientific_document_errors(jsonb,date)','execute'), 'grants of the document check are unchanged';
  assert (select bool_and(prosecdef and proconfig @> array['search_path=""']) from pg_proc where oid = 'public.peki_complete_linked_workout(uuid,text,jsonb)'::regprocedure), 'security settings are unchanged';
end $$;

-- Path 1: completion with and without the answer.
insert into auth.users(id) values ('f1000000-0000-4000-8000-000000000001');
insert into public.activities(id, user_id, activity_type, validation_status) values
  ('f1000000-0000-4000-8000-0000000000a1','f1000000-0000-4000-8000-000000000001','running','manual'),
  ('f1000000-0000-4000-8000-0000000000a2','f1000000-0000-4000-8000-000000000001','running','manual');
insert into public.peki_coach_state(user_id, state) values ('f1000000-0000-4000-8000-000000000001',
  '{"plan":{"weeks":[{"workouts":[{"id":"q1","status":"planned"},{"id":"q2","status":"planned"}]}]}}');
select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000001',true), set_config('request.jwt.claims','{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$
declare v jsonb;
begin
  begin
    perform public.peki_complete_linked_workout('f1000000-0000-4000-8000-0000000000a1','q1','{"rpe":5,"recovery":"normal","pain":"none","quality":{"done":"different","reps":400}}');
    raise exception 'accepted an invalid answer';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.peki_complete_linked_workout('f1000000-0000-4000-8000-0000000000a1','q1','{"rpe":5,"recovery":"normal","pain":"none","extra":1}');
    raise exception 'accepted an unknown field';
  exception when invalid_parameter_value then null; end;
  v := public.peki_complete_linked_workout('f1000000-0000-4000-8000-0000000000a1','q1','{"rpe":5,"recovery":"normal","pain":"none","quality":{"done":"different","reps":8,"each":400,"pace":"planned"}}');
  assert v #> '{plan,weeks,0,workouts,0,feedback,quality}' = '{"done":"different","reps":8,"each":400,"pace":"planned"}'::jsonb, 'the answer is saved';
  v := public.peki_complete_linked_workout('f1000000-0000-4000-8000-0000000000a2','q2','{"rpe":5,"recovery":"normal","pain":"none"}');
  assert not (v #> '{plan,weeks,0,workouts,1,feedback}') ? 'quality' and v #>> '{plan,weeks,0,workouts,1,feedback,rpe}' = '5', 'feedback without an answer stays as it was';
end $$;

-- Path 2: the document check of scientific plans, on a valid plan of the existing fixtures.
do $$
declare v_state jsonb; v_today date; v_week integer; v_index integer; v_path text[]; v_feedback constant jsonb := '{"rpe":5,"recovery":"normal","pain":"none","savedAt":"2026-01-01T00:00:00Z"}';
begin
  select p.next_state, d.day, w.n - 1, x.n - 1 into v_state, v_today, v_week, v_index
    from (select doc as next_state from sci_fx where name = 'plan_a') p, sci_today d,
         jsonb_array_elements(p.next_state #> '{plan,weeks}') with ordinality w(v, n), jsonb_array_elements(w.v->'workouts') with ordinality x(v, n)
   where x.v->>'status' = 'planned' and (x.v #>> '{scientific,qualityWorkSeconds}')::integer > 0 limit 1;
  assert v_state is not null, 'the fixture has a planned quality session';
  assert public.peki_scientific_document_errors(v_state, v_today) is null, 'the fixture is a valid plan';
  v_path := array['plan','weeks',v_week::text,'workouts',v_index::text];
  v_state := jsonb_set(jsonb_set(v_state, v_path || array['status'], '"completed"'), v_path || array['feedback'], v_feedback);
  assert public.peki_scientific_document_errors(v_state, v_today) is null, 'feedback without an answer';
  assert public.peki_scientific_document_errors(jsonb_set(v_state, v_path || array['feedback','quality'], '{"done":"different","reps":5}'), v_today) is null, 'feedback with an answer';
  assert public.peki_scientific_document_errors(jsonb_set(v_state, v_path || array['feedback','quality'], '{"done":"different","reps":500}'), v_today) = 'workout_feedback', 'invalid answer';
  assert public.peki_scientific_document_errors(jsonb_set(v_state, v_path || array['feedback','other'], '1'), v_today) = 'workout_feedback', 'unknown field';
end $$;
rollback;
