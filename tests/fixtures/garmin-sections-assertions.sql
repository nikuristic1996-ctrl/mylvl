-- Checks supabase/proposals/garmin_activity_sections.sql on a disposable database. Everything is rolled back.
begin;
insert into auth.users(id) values ('c1000000-0000-4000-8000-000000000001'), ('c1000000-0000-4000-8000-000000000002');
create temp table garmin_sections_before on commit drop as
  select (select count(*) from public.activities) a, (select count(*) from public.experience_transactions) x, (select count(*) from public.garmin_activity_imports) i;
insert into public.garmin_activity_imports(user_id, provider_activity_id, activity_type, started_at, data_quality) values
  ('c1000000-0000-4000-8000-000000000001','run-1','running','2026-03-03T06:00:00Z','partial'),
  ('c1000000-0000-4000-8000-000000000001','ride-1','cycling','2026-03-04T06:00:00Z','partial'),
  ('c1000000-0000-4000-8000-000000000002','run-1','running','2026-03-03T06:00:00Z','partial');
select set_config('request.jwt.claim.role','service_role',true);
do $$
declare
  u constant uuid := 'c1000000-0000-4000-8000-000000000001';
  other constant uuid := 'c1000000-0000-4000-8000-000000000002';
  doc constant jsonb := '{"v":2,"status":"detected","source":"workout","reliability":"high","pattern":"continuous","reasons":[],"sections":[{"k":"work","s":1200,"e":1200,"m":4500}]}';
  bad jsonb;
begin
  assert public.store_garmin_activity_sections(u, 'run-1', doc), 'first result is stored';
  assert not public.store_garmin_activity_sections(u, 'run-1', doc), 'same result again changes nothing';
  assert not public.store_garmin_activity_sections(u, 'run-1', jsonb_set(jsonb_set(doc, '{v}', '1'), '{reliability}', '"low"')), 'older version never replaces a newer one';
  assert public.store_garmin_activity_sections(u, 'run-1', jsonb_set(jsonb_set(doc, '{v}', '3'), '{reliability}', '"medium"')), 'newer version replaces';
  assert (select count(*) = 1 and min(detection_version) = 3 from public.garmin_activity_sections where user_id = u), 'one row per activity';
  assert public.store_garmin_activity_sections(other, 'run-1', doc), 'same Garmin id of another user is separate';
  foreach bad in array array['null'::jsonb, '[]', '{}', '{"v":"1","sections":[]}', doc || '{"file":"x"}', jsonb_set(doc, '{sections,0,lat}', '47.1'), jsonb_set(doc, '{sections,0}', '"text"'), jsonb_set(doc, '{sections}', '{}')] loop
    begin
      perform public.store_garmin_activity_sections(u, 'run-1', bad);
      raise exception 'accepted %', bad;
    exception when invalid_parameter_value then null; end;
  end loop;
  begin perform public.store_garmin_activity_sections(u, 'ride-1', doc); raise exception 'accepted a ride'; exception when no_data_found then null; end;
  begin perform public.store_garmin_activity_sections(u, 'unknown', doc); raise exception 'accepted an unknown activity'; exception when no_data_found then null; end;
  perform set_config('request.jwt.claim.role','authenticated',true);
  begin perform public.store_garmin_activity_sections(u, 'run-1', doc); raise exception 'accepted a user'; exception when insufficient_privilege then null; end;
  assert not has_table_privilege('anon','public.garmin_activity_sections','select'), 'anon reads nothing';
  assert not has_table_privilege('authenticated','public.garmin_activity_sections','insert,update,delete'), 'users never write';
  assert not has_table_privilege('service_role','public.garmin_activity_sections','insert,update,delete'), 'service role writes only through the function';
  assert not has_function_privilege('authenticated','public.store_garmin_activity_sections(uuid,text,jsonb)','execute'), 'users cannot call the write path';
  assert not has_function_privilege('anon','public.store_garmin_activity_sections(uuid,text,jsonb)','execute'), 'anon cannot call the write path';
end $$;
select set_config('request.jwt.claim.sub','c1000000-0000-4000-8000-000000000002',true);
set local role authenticated;
do $$ begin
  assert (select count(*) = 1 and bool_and(user_id = 'c1000000-0000-4000-8000-000000000002') from public.garmin_activity_sections), 'a user sees only their own rows';
end $$;
reset role;
delete from public.garmin_activity_imports where user_id = 'c1000000-0000-4000-8000-000000000001';
do $$ begin
  assert (select count(*) = 1 from public.garmin_activity_sections), 'sections go with their import';
  assert (select a = (select count(*) from public.activities) and x = (select count(*) from public.experience_transactions) from garmin_sections_before), 'activities and EXP are untouched';
end $$;
rollback;
