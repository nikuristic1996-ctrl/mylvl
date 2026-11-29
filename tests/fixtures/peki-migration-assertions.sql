-- PostgreSQL 17 complete effective table privilege allowlist.
-- has_table_privilege includes PUBLIC grants and inherited role memberships.
do $$
declare
  v_table oid;
  v_privilege text;
  v_expected boolean;
  v_actual boolean;
  v_privileges text[] := array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'];
begin
  if current_setting('server_version_num')::integer < 170000 then
    raise exception 'Privilege allowlist must be reviewed for PostgreSQL 17+';
  end if;
  foreach v_table in array array[
    'public.peki_coach_state'::regclass::oid,
    'public.peki_activity_links'::regclass::oid
  ] loop
    foreach v_privilege in array v_privileges loop
      v_expected := case
        when v_table = 'public.peki_coach_state'::regclass::oid
          then v_privilege in ('SELECT','INSERT','UPDATE')
        else v_privilege = 'SELECT'
      end;
      v_actual := has_table_privilege('authenticated', v_table, v_privilege);
      if v_actual is distinct from v_expected then
        raise exception 'authenticated effective privilege mismatch: table %, privilege %, expected %, got %',
          v_table::regclass, v_privilege, v_expected, v_actual;
      end if;
      if has_table_privilege('anon', v_table, v_privilege) then
        raise exception 'anon has unexpected effective privilege: table %, privilege %',
          v_table::regclass, v_privilege;
      end if;
    end loop;
    if exists (
      select 1
      from pg_class c
      cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
      where c.oid = v_table and a.grantee = 0
    ) then
      raise exception 'PUBLIC has a direct table grant on %', v_table::regclass;
    end if;
  end loop;
end $$;

-- RPC allowlist: only authenticated may call the completion endpoint; trigger helper is not callable.
do $$
begin
  if has_function_privilege('anon','public.peki_complete_linked_workout(uuid,text,jsonb)','EXECUTE') then
    raise exception 'anon can execute PEKI completion RPC';
  end if;
  if not has_function_privilege('authenticated','public.peki_complete_linked_workout(uuid,text,jsonb)','EXECUTE') then
    raise exception 'authenticated cannot execute PEKI completion RPC';
  end if;
  if has_function_privilege('anon','public.peki_touch_updated_at()','EXECUTE')
     or has_function_privilege('authenticated','public.peki_touch_updated_at()','EXECUTE') then
    raise exception 'client role can execute trigger helper';
  end if;
  if exists (
    select 1 from pg_proc p
    cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    where p.oid in (
      'public.peki_complete_linked_workout(uuid,text,jsonb)'::regprocedure,
      'public.peki_touch_updated_at()'::regprocedure
    ) and a.grantee = 0
  ) then
    raise exception 'PUBLIC has direct EXECUTE on PEKI function';
  end if;
  if not (select p.prosecdef and p.proconfig @> array['search_path=""']
          from pg_proc p where p.oid='public.peki_complete_linked_workout(uuid,text,jsonb)'::regprocedure) then
    raise exception 'RPC SECURITY DEFINER/search_path settings are unsafe';
  end if;
end $$;

-- Policies are an explicit owner-only allowlist, in addition to effective table ACLs.
do $$
begin
  if (select count(*) from pg_policies where schemaname='public' and tablename='peki_coach_state') <> 3
     or (select count(*) from pg_policies where schemaname='public' and tablename='peki_activity_links') <> 1 then
    raise exception 'unexpected PEKI RLS policy count';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname='public' and tablename in ('peki_coach_state','peki_activity_links')
      and roles <> array['authenticated']::name[]
  ) then
    raise exception 'PEKI policy role is not authenticated-only';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='peki_coach_state'
    and cmd='SELECT' and qual='(auth.uid() = user_id)')
     or not exists(select 1 from pg_policies where schemaname='public' and tablename='peki_coach_state'
    and cmd='INSERT' and with_check='(auth.uid() = user_id)')
     or not exists(select 1 from pg_policies where schemaname='public' and tablename='peki_coach_state'
    and cmd='UPDATE' and qual='(auth.uid() = user_id)' and with_check='(auth.uid() = user_id)')
     or not exists(select 1 from pg_policies where schemaname='public' and tablename='peki_activity_links'
    and cmd='SELECT' and qual='(auth.uid() = user_id)') then
    raise exception 'PEKI owner-only RLS policies missing or altered';
  end if;
end $$;

insert into auth.users(id) values
 ('11111111-1111-4111-8111-111111111111'),
 ('22222222-2222-4222-8222-222222222222');
insert into public.activities(id,user_id,activity_type,validation_status) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Running','user_confirmed'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','running','user_confirmed'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','Cycling','user_confirmed'),
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','11111111-1111-4111-8111-111111111111','Running','rejected');
insert into public.peki_coach_state(user_id,state) values
 ('11111111-1111-4111-8111-111111111111','{"schemaVersion":1,"plan":{"profile":{"eventName":"Keep this exact value"},"weeks":[{"number":1,"objective":"Keep this objective","workouts":[{"id":"w1","status":"planned","title":"Preserve this title","distanceKm":7.5},{"id":"w-unused","status":"planned","title":"Untouched workout"}]}],"adjustments":[{"reason":"preserve"}]},"history":[{"engineVersion":"legacy","profile":{},"weeks":[],"adjustments":[]}] }'),
 ('22222222-2222-4222-8222-222222222222','{"schemaVersion":1,"plan":{"weeks":[{"workouts":[{"id":"w2","status":"planned"}]}]}}');

set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$
begin
 if (select count(*) from public.peki_coach_state) <> 1 then raise exception 'RLS did not isolate PEKI rows'; end if;
 if (select count(*) from public.peki_activity_links) <> 0 then raise exception 'RLS exposed another user activity links'; end if;
 update public.peki_coach_state set state='{}' where user_id='22222222-2222-4222-8222-222222222222';
 if found then raise exception 'RLS allowed cross-user update'; end if;
 begin
  insert into public.peki_coach_state(user_id,state) values ('22222222-2222-4222-8222-222222222222','{}');
  raise exception 'RLS allowed cross-user insert';
 exception when insufficient_privilege then null;
 end;
 if has_function_privilege('anon','public.peki_complete_linked_workout(uuid,text,jsonb)','EXECUTE') then raise exception 'anon can execute workout RPC'; end if;
 if not has_function_privilege('authenticated','public.peki_complete_linked_workout(uuid,text,jsonb)','EXECUTE') then raise exception 'authenticated cannot execute workout RPC'; end if;
 if not (select p.prosecdef and p.proconfig @> array['search_path=""'] from pg_proc p where p.oid='public.peki_complete_linked_workout(uuid,text,jsonb)'::regprocedure) then raise exception 'RPC definer/search_path settings are unsafe'; end if;
 if has_function_privilege('authenticated','public.peki_touch_updated_at()','EXECUTE') then raise exception 'authenticated can call trigger function directly'; end if;
end $$;

-- Invalid, overbroad payloads must be rejected before touching state or links.
do $$
begin
 begin
  perform public.peki_complete_linked_workout('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','w1',null);
  raise exception 'null feedback unexpectedly accepted';
 exception when invalid_parameter_value then null;
 end;
 begin
  perform public.peki_complete_linked_workout('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','w1',
   '{"rpe":5,"recovery":null,"pain":"none"}'::jsonb);
  raise exception 'null enum feedback unexpectedly accepted';
 exception when invalid_parameter_value then null;
 end;
 begin
  perform public.peki_complete_linked_workout('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','w1',
   '{"rpe":5,"recovery":"normal","pain":"none","plan":{"profile":{"eventName":"attacker"}}}'::jsonb);
  raise exception 'malicious payload unexpectedly accepted';
 exception when invalid_parameter_value then null;
 end;
 begin
  perform public.peki_complete_linked_workout('cccccccc-cccc-4ccc-8ccc-cccccccccccc','w1',
   '{"rpe":5,"recovery":"normal","pain":"none"}'::jsonb);
  raise exception 'non-running activity unexpectedly accepted';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.peki_complete_linked_workout('dddddddd-dddd-4ddd-8ddd-dddddddddddd','w1',
   '{"rpe":5,"recovery":"normal","pain":"none"}'::jsonb);
  raise exception 'rejected run unexpectedly accepted';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.peki_complete_linked_workout('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','w1',
   '{"rpe":5,"recovery":"normal","pain":"none"}'::jsonb);
  raise exception 'cross-user run unexpectedly accepted';
 exception when insufficient_privilege then null;
 end;
 if (select count(*) from public.peki_activity_links) <> 0 then raise exception 'rejected payload wrote a link'; end if;
 if (select state #>> '{plan,profile,eventName}' from public.peki_coach_state where user_id='11111111-1111-4111-8111-111111111111') <> 'Keep this exact value' then raise exception 'rejected payload changed unrelated plan state'; end if;
end $$;

do $peki$
declare
 v_response jsonb;
 v_history jsonb;
begin
 select state->'history' into v_history from public.peki_coach_state
  where user_id='11111111-1111-4111-8111-111111111111';
 v_response := public.peki_complete_linked_workout(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','w1',
  '{"rpe":6,"recovery":"normal","pain":"none"}'::jsonb
 );
 if v_response->>'schemaVersion' <> '1' or jsonb_typeof(v_response->'plan') <> 'object'
    or jsonb_typeof(v_response->'history') <> 'array' then
   raise exception 'RPC did not return the complete schemaVersion/plan/history state document';
 end if;
 if v_response->'history' is distinct from v_history then raise exception 'RPC response did not preserve plan history'; end if;
 if v_response #>> '{plan,weeks,0,workouts,0,status}' <> 'completed'
    or v_response #>> '{plan,weeks,0,workouts,0,linkedActivityId}' <> 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' then
   raise exception 'RPC response did not contain server-authoritative completion';
 end if;
 if (select count(*) from public.peki_activity_links) <> 1 then raise exception 'activity link missing or duplicated'; end if;
 if not exists(select 1 from public.peki_coach_state s,jsonb_array_elements(s.state #> '{plan,weeks}') w,jsonb_array_elements(w.value->'workouts') x where s.user_id='11111111-1111-4111-8111-111111111111' and x.value->>'id'='w1' and x.value->>'status'='completed' and x.value->>'linkedActivityId'='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then raise exception 'server completion update missing'; end if;
 if (select state #>> '{plan,profile,eventName}' from public.peki_coach_state where user_id='11111111-1111-4111-8111-111111111111') <> 'Keep this exact value' then raise exception 'unrelated profile field was changed'; end if;
 if (select state #>> '{plan,weeks,0,workouts,0,title}' from public.peki_coach_state where user_id='11111111-1111-4111-8111-111111111111') <> 'Preserve this title' then raise exception 'workout metadata was changed'; end if;
 if (select state #>> '{plan,weeks,0,workouts,1,status}' from public.peki_coach_state where user_id='11111111-1111-4111-8111-111111111111') <> 'planned' then raise exception 'unselected workout changed'; end if;
 if (select state #>> '{plan,adjustments,0,reason}' from public.peki_coach_state where user_id='11111111-1111-4111-8111-111111111111') <> 'preserve' then raise exception 'adjustment history changed'; end if;
 if (select state->'history' from public.peki_coach_state where user_id='11111111-1111-4111-8111-111111111111') is distinct from v_history then raise exception 'stored history changed'; end if;
 if v_response->'plan' is distinct from (select state->'plan' from public.peki_coach_state where user_id='11111111-1111-4111-8111-111111111111') then raise exception 'RPC response does not match persisted server state'; end if;
 begin
  perform public.peki_complete_linked_workout(
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','w1',
   '{"rpe":6,"recovery":"normal","pain":"none"}'::jsonb
  );
  raise exception 'duplicate workout/activity link unexpectedly accepted';
 exception when check_violation or unique_violation then null;
 end;
 if (select count(*) from public.peki_activity_links) <> 1 then raise exception 'duplicate submission created an extra activity link'; end if;
 if position('award_activity' in lower(pg_get_functiondef('public.peki_complete_linked_workout(uuid,text,jsonb)'::regprocedure))) > 0
    or position('exp_transactions' in lower(pg_get_functiondef('public.peki_complete_linked_workout(uuid,text,jsonb)'::regprocedure))) > 0 then
   raise exception 'PEKI completion RPC must not trigger EXP awards';
 end if;
end $peki$;

-- Cross-user reads stay isolated after a link exists; the second user's run is used by
-- the separate parallel-request test. No PEKI path accesses EXP/progression tables.
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false);
do $$
begin
 if (select count(*) from public.peki_activity_links) <> 0 then raise exception 'RLS exposed another user''s linked activity'; end if;
 begin
  perform public.peki_complete_linked_workout('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','w2',
   '{"rpe":5,"recovery":"normal","pain":"none"}'::jsonb);
  raise exception 'cross-user activity link unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
