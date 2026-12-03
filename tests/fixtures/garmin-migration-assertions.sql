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

  foreach v_function in array array['claim_garmin_sync(uuid)','finish_garmin_sync(uuid,uuid,boolean,text)','clear_garmin_data(uuid)','upsert_garmin_activity_imports(uuid,uuid,jsonb)','link_garmin_activity(uuid,text,uuid)'] loop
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
    where p.oid in ('public.claim_garmin_sync(uuid)'::regprocedure, 'public.finish_garmin_sync(uuid,uuid,boolean,text)'::regprocedure, 'public.clear_garmin_data(uuid)'::regprocedure, 'public.upsert_garmin_activity_imports(uuid,uuid,jsonb)'::regprocedure, 'public.link_garmin_activity(uuid,text,uuid)'::regprocedure)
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
-- Test-only SECURITY DEFINER helper expires only the disposable fixture
-- user's lease, so the production RPC grants/RLS are not broadened for the test.
create function public.expire_garmin_sync_fixture() returns void
language sql security definer set search_path = ''
as $expire$
  update public.garmin_sync_state
     set sync_lock_until = now() - interval '1 second'
   where user_id = '11111111-1111-4111-8111-111111111111'
$expire$;
create function public.garmin_sync_generation_matches_fixture(p_token uuid) returns boolean
language sql security definer set search_path = ''
as $state$
  select exists (
    select 1 from public.garmin_sync_state
     where user_id = '11111111-1111-4111-8111-111111111111'
       and sync_lock_token = p_token
       and last_successful_sync_at is null
  )
$state$;
revoke all on function public.expire_garmin_sync_fixture() from public, anon, authenticated, service_role;
revoke all on function public.garmin_sync_generation_matches_fixture(uuid) from public, anon, authenticated, service_role;
grant execute on function public.expire_garmin_sync_fixture() to service_role;
grant execute on function public.garmin_sync_generation_matches_fixture(uuid) to service_role;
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
  v_saved_elapsed integer;
  v_saved_moving integer;
  v_saved_quality text;
  v_saved_distance numeric;
  v_saved_avg_hr integer;
  v_saved_max_hr integer;
  v_saved_calories integer;
  v_saved_elevation numeric;
  v_saved_cadence numeric;
  v_import_count integer;
  v_lock_token uuid;
  v_new_token uuid;
  v_stale_write_blocked boolean := false;
begin
  select count(*) into v_activities from public.activities where user_id='11111111-1111-4111-8111-111111111111';
  select coalesce(sum(exp_amount),0) into v_exp from public.experience_transactions where user_id='11111111-1111-4111-8111-111111111111';

  v_lock_token := public.claim_garmin_sync('11111111-1111-4111-8111-111111111111');
  if v_lock_token is null then raise exception 'initial Garmin lease claim failed'; end if;

  -- First import: actual stored metrics determine data_quality, not client input.
  v_upserted := public.upsert_garmin_activity_imports('11111111-1111-4111-8111-111111111111', v_lock_token,
    '[{"provider_activity_id":"cleanup-fixture","activity_type":"running","started_at":"2026-11-29T08:30:00Z","duration_seconds":1200,"elapsed_duration_seconds":1230,"moving_duration_seconds":1190,"distance_meters":5000,"average_heart_rate_bpm":140,"maximum_heart_rate_bpm":175,"calories_kcal":300,"elevation_gain_meters":12,"average_cadence_steps_per_minute":160,"data_quality":"partial","possible_duplicate_activity_ids":["22222222-2222-4222-8222-222222222222"],"possible_duplicate_count":1}]'::jsonb);
  if v_upserted <> 1 then raise exception 'expected first Garmin upsert to insert one row'; end if;

  v_linked := public.link_garmin_activity('11111111-1111-4111-8111-111111111111','cleanup-fixture','22222222-2222-4222-8222-222222222222');
  if v_linked is not true then raise exception 'eligible same-user activity did not link'; end if;
  if public.link_garmin_activity('11111111-1111-4111-8111-111111111111','cleanup-fixture','22222222-2222-4222-8222-222222222222') then
    raise exception 'duplicate link was accepted';
  end if;

  -- New valid measurements replace existing ones. A numeric zero remains a valid update.
  v_upserted := public.upsert_garmin_activity_imports('11111111-1111-4111-8111-111111111111', v_lock_token,
    '[{"provider_activity_id":"cleanup-fixture","activity_type":"running","started_at":"2026-11-29T08:30:00Z","duration_seconds":1800,"elapsed_duration_seconds":1900,"moving_duration_seconds":1750,"distance_meters":6000,"average_heart_rate_bpm":141,"maximum_heart_rate_bpm":176,"calories_kcal":301,"elevation_gain_meters":0,"average_cadence_steps_per_minute":161,"data_quality":"partial","possible_duplicate_activity_ids":["22222222-2222-4222-8222-222222222222"],"possible_duplicate_count":1}]'::jsonb);
  select linked_activity_id, duration_seconds, elapsed_duration_seconds, moving_duration_seconds,
         distance_meters, average_heart_rate_bpm, maximum_heart_rate_bpm, calories_kcal,
         elevation_gain_meters, average_cadence_steps_per_minute, data_quality
    into v_saved_link, v_saved_duration, v_saved_elapsed, v_saved_moving,
         v_saved_distance, v_saved_avg_hr, v_saved_max_hr, v_saved_calories,
         v_saved_elevation, v_saved_cadence, v_saved_quality
    from public.garmin_activity_imports
   where user_id='11111111-1111-4111-8111-111111111111' and provider_activity_id='cleanup-fixture';
  select count(*) into v_import_count from public.garmin_activity_imports
   where user_id='11111111-1111-4111-8111-111111111111' and provider_activity_id='cleanup-fixture';
  if v_upserted <> 1 or v_import_count <> 1
     or v_saved_link is distinct from '22222222-2222-4222-8222-222222222222'::uuid
     or v_saved_duration is distinct from 1800 or v_saved_elapsed is distinct from 1900
     or v_saved_moving is distinct from 1750 or v_saved_distance is distinct from 6000
     or v_saved_avg_hr is distinct from 141 or v_saved_max_hr is distinct from 176
     or v_saved_calories is distinct from 301 or v_saved_elevation is distinct from 0
     or v_saved_cadence is distinct from 161 or v_saved_quality is distinct from 'complete' then
    raise exception 'valid Garmin refresh failed or overwrote confirmed link';
  end if;

  -- A later payload with null or omitted metrics retains every last known valid value.
  v_upserted := public.upsert_garmin_activity_imports('11111111-1111-4111-8111-111111111111', v_lock_token,
    '[{"provider_activity_id":"cleanup-fixture","activity_type":"running","started_at":"2026-11-29T08:30:00Z","duration_seconds":null,"elapsed_duration_seconds":null,"moving_duration_seconds":null,"distance_meters":null,"average_heart_rate_bpm":null,"maximum_heart_rate_bpm":null,"calories_kcal":null,"elevation_gain_meters":null,"average_cadence_steps_per_minute":null,"data_quality":"partial"}]'::jsonb);
  select linked_activity_id, duration_seconds, elapsed_duration_seconds, moving_duration_seconds,
         distance_meters, average_heart_rate_bpm, maximum_heart_rate_bpm, calories_kcal,
         elevation_gain_meters, average_cadence_steps_per_minute, data_quality
    into v_saved_link, v_saved_duration, v_saved_elapsed, v_saved_moving,
         v_saved_distance, v_saved_avg_hr, v_saved_max_hr, v_saved_calories,
         v_saved_elevation, v_saved_cadence, v_saved_quality
    from public.garmin_activity_imports
   where user_id='11111111-1111-4111-8111-111111111111' and provider_activity_id='cleanup-fixture';
  if v_upserted <> 1 or v_saved_link is distinct from '22222222-2222-4222-8222-222222222222'::uuid
     or v_saved_duration is distinct from 1800 or v_saved_elapsed is distinct from 1900
     or v_saved_moving is distinct from 1750 or v_saved_distance is distinct from 6000
     or v_saved_avg_hr is distinct from 141 or v_saved_max_hr is distinct from 176
     or v_saved_calories is distinct from 301 or v_saved_elevation is distinct from 0
     or v_saved_cadence is distinct from 161 or v_saved_quality is distinct from 'complete' then
    raise exception 'null Garmin refresh did not retain valid stored metrics';
  end if;

  -- Null-only metrics stay null; a subsequent valid payload can fill them.
  v_upserted := public.upsert_garmin_activity_imports('11111111-1111-4111-8111-111111111111', v_lock_token,
    '[{"provider_activity_id":"cleanup-empty-fixture","activity_type":"running","started_at":"2026-11-30T08:30:00Z","duration_seconds":null,"elapsed_duration_seconds":null,"moving_duration_seconds":null,"distance_meters":null,"average_heart_rate_bpm":null,"maximum_heart_rate_bpm":null,"calories_kcal":null,"elevation_gain_meters":null,"average_cadence_steps_per_minute":null,"data_quality":"complete"}]'::jsonb);
  if v_upserted <> 1 or not exists (
    select 1 from public.garmin_activity_imports
     where user_id='11111111-1111-4111-8111-111111111111'
       and provider_activity_id='cleanup-empty-fixture'
       and duration_seconds is null and distance_meters is null and data_quality='partial'
  ) then raise exception 'new import with null measurements should remain partial'; end if;

  v_upserted := public.upsert_garmin_activity_imports('11111111-1111-4111-8111-111111111111', v_lock_token,
    '[{"provider_activity_id":"cleanup-empty-fixture","activity_type":"running","started_at":"2026-11-30T08:30:00Z","duration_seconds":600,"elapsed_duration_seconds":650,"moving_duration_seconds":580,"distance_meters":1000,"average_heart_rate_bpm":120,"maximum_heart_rate_bpm":130,"calories_kcal":0,"elevation_gain_meters":0,"average_cadence_steps_per_minute":0,"data_quality":"partial"}]'::jsonb);
  if v_upserted <> 1 or not exists (
    select 1 from public.garmin_activity_imports
     where user_id='11111111-1111-4111-8111-111111111111'
       and provider_activity_id='cleanup-empty-fixture'
       and duration_seconds=600 and elapsed_duration_seconds=650 and moving_duration_seconds=580
       and distance_meters=1000 and average_heart_rate_bpm=120 and maximum_heart_rate_bpm=130
       and calories_kcal=0 and elevation_gain_meters=0 and average_cadence_steps_per_minute=0
       and data_quality='complete'
  ) then raise exception 'valid metrics did not populate a previously empty Garmin import'; end if;

  v_upserted := public.upsert_garmin_activity_imports('11111111-1111-4111-8111-111111111111', v_lock_token,
    '[{"provider_activity_id":"cleanup-empty-fixture","activity_type":"running","started_at":"2026-11-30T08:30:00Z","duration_seconds":null,"elapsed_duration_seconds":null,"moving_duration_seconds":null,"distance_meters":null,"average_heart_rate_bpm":null,"maximum_heart_rate_bpm":null,"calories_kcal":null,"elevation_gain_meters":null,"average_cadence_steps_per_minute":null,"data_quality":"partial"}]'::jsonb);
  if v_upserted <> 1 or not exists (
    select 1 from public.garmin_activity_imports
     where user_id='11111111-1111-4111-8111-111111111111'
       and provider_activity_id='cleanup-empty-fixture'
       and duration_seconds=600 and elapsed_duration_seconds=650 and moving_duration_seconds=580
       and distance_meters=1000 and average_heart_rate_bpm=120 and maximum_heart_rate_bpm=130
       and calories_kcal=0 and elevation_gain_meters=0 and average_cadence_steps_per_minute=0
       and data_quality='complete'
  ) then raise exception 'null update erased metrics on the second imported activity'; end if;

  select count(*) into v_import_count from public.garmin_activity_imports
   where user_id='11111111-1111-4111-8111-111111111111';
  if v_import_count <> 2 then raise exception 'repeated Garmin imports created duplicate summaries'; end if;

    -- Expire the original lease after its import checks, then ensure a new
  -- generation takes ownership before testing that the old worker is rejected.
  -- Force expiration only in this disposable transaction. A new generation must
  -- own both import writes and completion; late callbacks cannot touch that generation.
  perform public.expire_garmin_sync_fixture();
  v_new_token := public.claim_garmin_sync('11111111-1111-4111-8111-111111111111');
  if v_new_token is null or v_new_token = v_lock_token then
    raise exception 'expired lease was not replaced with a new generation token';
  end if;
  if public.finish_garmin_sync('11111111-1111-4111-8111-111111111111', v_lock_token, true, null) then
    raise exception 'late worker finalized another generation';
  end if;
  if not public.garmin_sync_generation_matches_fixture(v_new_token) then
    raise exception 'late worker changed newer lease or success state';
  end if;
  begin
    perform public.upsert_garmin_activity_imports(
      '11111111-1111-4111-8111-111111111111', v_lock_token, '[]'::jsonb);
  exception when object_not_in_prerequisite_state then v_stale_write_blocked := true;
  end;
  if not v_stale_write_blocked then raise exception 'late worker wrote imports with stale token'; end if;
  if not public.finish_garmin_sync('11111111-1111-4111-8111-111111111111', v_new_token, true, null) then
    raise exception 'current generation could not finish'; end if;
  if public.finish_garmin_sync('11111111-1111-4111-8111-111111111111', v_new_token, false, 'garmin_unavailable') then
    raise exception 'duplicate completion was accepted';
  end if;
  v_lock_token := public.claim_garmin_sync('11111111-1111-4111-8111-111111111111');
  if v_lock_token is null then raise exception 'sync lease was not claimed for cleanup test'; end if;
  begin
    perform public.clear_garmin_data('11111111-1111-4111-8111-111111111111');
  exception when object_not_in_prerequisite_state then v_blocked := true;
  end;
  if not v_blocked then raise exception 'cleanup RPC did not refuse an active sync'; end if;
  if not public.finish_garmin_sync('11111111-1111-4111-8111-111111111111', v_lock_token, true, null) then
    raise exception 'cleanup sync lease could not finish'; end if;
  v_deleted := public.clear_garmin_data('11111111-1111-4111-8111-111111111111');
  if v_deleted <> 2 then raise exception 'cleanup RPC removed wrong number of summaries'; end if;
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
