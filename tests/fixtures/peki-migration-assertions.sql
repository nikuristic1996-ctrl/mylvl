insert into auth.users(id) values
 ('11111111-1111-4111-8111-111111111111'),
 ('22222222-2222-4222-8222-222222222222');
insert into public.activities(id,user_id,activity_type,validation_status) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Running','user_confirmed'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','running','user_confirmed');
insert into public.peki_coach_state(user_id,state) values
 ('11111111-1111-4111-8111-111111111111','{"schemaVersion":1,"plan":{"weeks":[{"workouts":[{"id":"w1","status":"planned"}]}]}}'),
 ('22222222-2222-4222-8222-222222222222','{"schemaVersion":1,"plan":{"weeks":[{"workouts":[{"id":"w2","status":"planned"}]}]}}');

set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
begin
 if (select count(*) from public.peki_coach_state) <> 1 then raise exception 'RLS did not isolate PEKI rows'; end if;
 update public.peki_coach_state set state='{}' where user_id='22222222-2222-4222-8222-222222222222';
 if found then raise exception 'RLS allowed cross-user update'; end if;
end $$;

select public.peki_complete_linked_workout(
 '{"schemaVersion":1,"plan":{"weeks":[{"workouts":[{"id":"w1","status":"completed","linkedActivityId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}]}]}}'::jsonb,
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 'w1'
);
do $$
begin
 if (select count(*) from public.peki_activity_links) <> 1 then raise exception 'activity link missing'; end if;
 if not exists(select 1 from public.peki_coach_state s,jsonb_array_elements(s.state #> '{plan,weeks}') w,jsonb_array_elements(w.value->'workouts') x where s.user_id='11111111-1111-4111-8111-111111111111' and x.value->>'status'='completed') then raise exception 'state and link were not committed together'; end if;
end $$;

select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false);
do $$
begin
 begin
  perform public.peki_complete_linked_workout(
   '{"schemaVersion":1,"plan":{"weeks":[{"workouts":[{"id":"w2","status":"completed","linkedActivityId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}]}]}}'::jsonb,
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','w2');
  raise exception 'cross-user activity link unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
