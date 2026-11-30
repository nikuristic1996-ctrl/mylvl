-- Run only in the disposable CI database after the additive migration.
do $$
declare
  v_table text;
  v_role text;
  v_priv text;
  v_expected boolean;
  v_actual boolean;
  v_function text;
  v_config text[];
begin
  foreach v_table in array array['garmin_activity_imports','garmin_sync_state'] loop
    if not (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=v_table) then
      raise exception 'RLS is not enabled on %', v_table;
    end if;
    if exists (
      select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace,
        lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
      where n.nspname='public' and c.relname=v_table and a.grantee=0
    ) then raise exception 'PUBLIC has direct rights on %', v_table; end if;

    foreach v_role in array array['anon','authenticated','service_role'] loop
      foreach v_priv in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'] loop
        v_expected := (v_role='authenticated' and v_priv='SELECT') or (v_role='service_role' and v_priv='SELECT');
        v_actual := has_table_privilege(v_role, 'public.' || v_table, v_priv);
        if v_actual is distinct from v_expected then
          raise exception 'effective privilege mismatch: role %, table %, privilege %, expected %, got %', v_role, v_table, v_priv, v_expected, v_actual;
        end if;
      end loop;
    end loop;
  end loop;

  foreach v_function in array array['claim_garmin_sync(uuid)','finish_garmin_sync(uuid,boolean,text)','clear_garmin_data(uuid)','upsert_garmin_activity_imports(uuid,jsonb)','link_garmin_activity(uuid,text,uuid)'] loop
    if has_function_privilege('anon', 'public.' || v_function, 'EXECUTE')
       or has_function_privilege('authenticated', 'public.' || v_function, 'EXECUTE')
       or not has_function_privilege('service_role', 'public.' || v_function, 'EXECUTE') then
      raise exception 'RPC effective EXECUTE allowlist failed for %', v_function;
    end if;
    select p.prosecdef, p.proconfig into v_actual, v_config
      from pg_proc p where p.oid=('public.' || v_function)::regprocedure;
    if v_actual is not true or not coalesce((select bool_or(x like 'search_path=%') from unnest(v_config) x), false) then
      raise exception 'RPC security settings failed for %', v_function;
    end if;
  end loop;
  if exists (
    select 1 from pg_proc p, lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid in ('public.claim_garmin_sync(uuid)'::regprocedure, 'public.finish_garmin_sync(uuid,boolean,text)'::regprocedure, 'public.clear_garmin_data(uuid)'::regprocedure, 'public.upsert_garmin_activity_imports(uuid,jsonb)'::regprocedure, 'public.link_garmin_activity(uuid,text,uuid)'::regprocedure)
      and a.grantee=0 and a.privilege_type='EXECUTE'
  ) then raise exception 'PUBLIC has direct EXECUTE on Garmin RPC'; end if;
end;
$$;

-- Prove the allowlist's effective-privilege check observes inherited grants.
grant truncate on public.garmin_activity_imports to garmin_privilege_parent;
grant garmin_privilege_parent to authenticated;
do $$
declare
  v_detected boolean := false;
begin
  if has_table_privilege('authenticated','public.garmin_activity_imports','TRUNCATE') <> false then
    v_detected := true;
  end if;
  if not v_detected then raise exception 'effective privilege assertion missed inherited TRUNCATE'; end if;
end;
$$;
revoke garmin_privilege_parent from authenticated;
revoke truncate on public.garmin_activity_imports from garmin_privilege_parent;
do $$
begin
  if has_table_privilege('authenticated','public.garmin_activity_imports','TRUNCATE') then
    raise exception 'inherited privilege fixture was not cleaned up';
  end if;
end;
$$;

insert into auth.users (id) values
 ('a1000000-0000-4000-8000-000000000001'),
 ('a1000000-0000-4000-8000-000000000002')
on conflict (id) do nothing;
insert into public.garmin_activity_imports (user_id,provider_activity_id,activity_type,started_at,data_quality)
values ('a1000000-0000-4000-8000-000000000001','fixture-run','running',now(),'partial');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000002',true);
do $$
begin
  if exists(select 1 from public.garmin_activity_imports) then raise exception 'cross-user import leaked'; end if;
  if exists(select 1 from public.garmin_sync_state) then raise exception 'cross-user sync state leaked'; end if;
end;
$$;
rollback;

-- Verify atomic imports/links, sync exclusion, cleanup and data preservation.
begin;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
do $$
declare
  v_activities bigint;
  v_exp bigint;
  v_upserted integer;
  v_deleted bigint;
  v_linked boolean;
  v_blocked boolean := false;
  v_saved_link uuid;
  v_saved_duration integer;
begin
  select count(*) into v_activities from public.activities where user_id='11111111-1111-4111-8111-111111111111';
  select coalesce(sum(exp_amount),0) into v_exp from public.experience_transactions where user_id='11111111-1111-4111-8111-111111111111';

  v_upserted := public.upsert_garmin_activity_imports('11111111-1111-4111-8111-111111111111',
    '[{"provider_activity_id":"cleanup-fixture","activity_type":"running","started_at":"2026-11-29T08:30:00Z","duration_seconds":1200,"distance_meters":5000,"data_quality":"complete","possible_duplicate_activity_ids":["22222222-2222-4222-8222-222222222222"],"possible_duplicate_count":1}]'::jsonb);
  if v_upserted <> 1 then raise exception 'expected first Garmin upsert to insert one row'; end if;

  v_linked := public.link_garmin_activity('11111111-1111-4111-8111-111111111111','cleanup-fixture','22222222-2222-4222-8222-222222222222');
  if v_linked is not true then raise exception 'eligible same-user activity did not link'; end if;
  if public.link_garmin_activity('11111111-1111-4111-8111-111111111111','cleanup-fixture','22222222-2222-4222-8222-222222222222') then
    raise exception 'duplicate link was accepted';
  end if;

  v_upserted := public.upsert_garmin_activity_imports('11111111-1111-4111-8111-111111111111',
    '[{"provider_activity_id":"cleanup-fixture","activity_type":"running","started_at":"2026-11-29T08:30:00Z","duration_seconds":1800,"distance_meters":6000,"data_quality":"complete","possible_duplicate_activity_ids":["22222222-2222-4222-8222-222222222222"],"possible_duplicate_count":1}]'::jsonb);
  select linked_activity_id, duration_seconds into v_saved_link, v_saved_duration
    from public.garmin_activity_imports
   where user_id='11111111-1111-4111-8111-111111111111' and provider_activity_id='cleanup-fixture';
  if v_upserted <> 1 or v_saved_link <> '22222222-2222-4222-8222-222222222222' or v_saved_duration <> 1800 then
    raise exception 'repeat import failed to update metrics or preserve confirmed link';
  end if;

  if not public.claim_garmin_sync('11111111-1111-4111-8111-111111111111') then
    raise exception 'sync lease was not claimed for cleanup test';
  end if;
  begin
    perform public.clear_garmin_data('11111111-1111-4111-8111-111111111111');
  exception when object_not_in_prerequisite_state then v_blocked := true;
  end;
  if not v_blocked then raise exception 'cleanup RPC did not refuse an active sync'; end if;
  perform public.finish_garmin_sync('11111111-1111-4111-8111-111111111111', true, null);
  v_deleted := public.clear_garmin_data('11111111-1111-4111-8111-111111111111');
  if v_deleted <> 1 then raise exception 'cleanup RPC removed wrong number of summaries'; end if;
  if exists(select 1 from public.garmin_activity_imports where user_id='11111111-1111-4111-8111-111111111111')
     or exists(select 1 from public.garmin_sync_state where user_id='11111111-1111-4111-8111-111111111111') then
    raise exception 'cleanup RPC left Garmin rows behind';
  end if;
  if (select count(*) from public.activities where user_id='11111111-1111-4111-8111-111111111111') <> v_activities
     or (select coalesce(sum(exp_amount),0) from public.experience_transactions where user_id='11111111-1111-4111-8111-111111111111') <> v_exp then
    raise exception 'Garmin flow changed existing MYLVL activities or EXP';
  end if;
end;
$$;
rollback;
