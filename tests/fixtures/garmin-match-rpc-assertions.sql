-- Disposable PostgreSQL regression tests for the narrowly scoped Garmin activity reader.
-- All generated activities and grants are rolled back at the end of this file.
begin;

insert into public.activities (
  id, user_id, activity_type, duration, duration_minutes, activity_date,
  source, source_key, validation_status
) values
  ('66666666-6666-4666-8666-666666666661',
   'a1000000-0000-4000-8000-000000000001',
   'Running', 30, 30, '2026-11-02T10:00:00Z',
   'manual', 'garmin-match-owner-fixture', 'legacy_unreviewed'),
  ('66666666-6666-4666-8666-666666666662',
   'a1000000-0000-4000-8000-000000000002',
   'Running', 30, 30, '2026-11-02T10:00:00Z',
   'manual', 'garmin-match-other-user-fixture', 'legacy_unreviewed'),
  ('66666666-6666-4666-8666-666666666663',
   'a1000000-0000-4000-8000-000000000001',
   'Running', 30, 30, '2025-01-02T10:00:00Z',
   'manual', 'garmin-match-out-of-range-fixture', 'legacy_unreviewed');

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema='public' and table_name='activities' and column_name='distance_km') then
    execute 'update public.activities set distance_km=6.3 where id in (
      ''66666666-6666-4666-8666-666666666661'', ''66666666-6666-4666-8666-666666666662'')';
  elsif exists (select 1 from information_schema.columns
                where table_schema='public' and table_name='activities' and column_name='distance') then
    execute 'update public.activities set distance=6.3 where id in (
      ''66666666-6666-4666-8666-666666666661'', ''66666666-6666-4666-8666-666666666662'')';
  end if;
end;
$$;

-- Reproduce production's service_role ACL: no direct SELECT on activities.
revoke select on public.activities from service_role;
set local role service_role;
select set_config('request.jwt.claim.role', 'service_role', true);

do $$
declare
  v_rows integer;
  v_match record;
  v_definer boolean;
  v_owner oid;
  v_config text[];
  v_function oid := 'public.garmin_activity_match_candidates(uuid,timestamp with time zone,timestamp with time zone)'::regprocedure;
begin
  if has_table_privilege('service_role', 'public.activities', 'SELECT') then
    raise exception 'service_role unexpectedly has direct SELECT on activities';
  end if;
  if not has_function_privilege('service_role', v_function, 'EXECUTE') then
    raise exception 'service_role cannot execute the scoped match RPC';
  end if;
  if has_function_privilege('anon', v_function, 'EXECUTE')
     or has_function_privilege('authenticated', v_function, 'EXECUTE')
     or has_function_privilege('authenticator', v_function, 'EXECUTE') then
    raise exception 'an API user role has effective EXECUTE on the RPC before PostgREST role switching';
  end if;
  if not pg_has_role('authenticator', 'service_role', 'MEMBER') then
    raise exception 'PostgREST authenticator cannot assume service_role for a verified service JWT';
  end if;
  if exists (
    select 1 from pg_proc p,
      lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid = v_function and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ) then
    raise exception 'PUBLIC has direct EXECUTE on the RPC';
  end if;

  select p.prosecdef, p.proowner, p.proconfig
    into v_definer, v_owner, v_config
    from pg_proc p where p.oid = v_function;
  if v_definer is not true then raise exception 'RPC is not SECURITY DEFINER'; end if;
  if not has_table_privilege(v_owner, 'public.activities', 'SELECT') then
    raise exception 'SECURITY DEFINER owner lacks SELECT on activities';
  end if;
  if not exists (
    select 1 from unnest(coalesce(v_config, '{}'::text[])) as setting
     where setting in ('search_path=""', 'search_path=')
  ) then
    raise exception 'RPC does not pin search_path to empty';
  end if;

  select count(*) into v_rows
    from public.garmin_activity_match_candidates(
      'a1000000-0000-4000-8000-000000000001',
      '2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z'
    );
  if v_rows <> 1 then
    raise exception 'RPC returned % rows instead of the one in-range owner row', v_rows;
  end if;

  select * into v_match
    from public.garmin_activity_match_candidates(
      'a1000000-0000-4000-8000-000000000001',
      '2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z'
    );
  if v_match.id <> '66666666-6666-4666-8666-666666666661'
     or v_match.activity_type <> 'Running'
     or v_match.activity_date <> '2026-11-02T10:00:00Z'::timestamptz
     or coalesce(v_match.distance_km, v_match.distance) <> 6.3 then
    raise exception 'RPC returned unexpected matching fields';
  end if;

  -- service_role is trusted server authority: a caller can request another owner's
  -- ID, but receives only that ID's in-range matching row. The Edge Function must
  -- therefore bind p_user_id to the configured owner after verifying the caller JWT.
  select * into v_match
    from public.garmin_activity_match_candidates(
      'a1000000-0000-4000-8000-000000000002',
      '2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z'
    );
  if v_match.id <> '66666666-6666-4666-8666-666666666662' then
    raise exception 'RPC did not constrain a service_role query to the explicit other-user ID';
  end if;

  if exists (
    select 1 from public.garmin_activity_match_candidates(
      'a1000000-0000-4000-8000-000000000001',
      '2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z'
    ) where id <> '66666666-6666-4666-8666-666666666661'
  ) then raise exception 'RPC returned another or out-of-range activity'; end if;

  begin
    perform * from public.garmin_activity_match_candidates(
      null, '2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z'
    );
    raise exception 'RPC accepted a null owner';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform * from public.garmin_activity_match_candidates(
      'a1000000-0000-4000-8000-000000000001',
      '2026-11-04T00:00:00Z', '2026-11-04T00:00:00Z'
    );
    raise exception 'RPC accepted an empty range';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform * from public.garmin_activity_match_candidates(
      'a1000000-0000-4000-8000-000000000001',
      '2025-01-01T00:00:00Z', '2026-11-04T00:00:00Z'
    );
    raise exception 'RPC accepted an overlong range';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

-- Model real PostgREST role switching from authenticator into anonymous and
-- authenticated roles. Even though authenticator inherits service_role EXECUTE,
-- the JWT-selected API roles cannot invoke this RPC.
reset role;
set local role authenticator;
select set_config('request.jwt.claim.role', 'anon', true);
set local role anon;
do $$
declare denied boolean := false;
begin
  begin
    perform * from public.garmin_activity_match_candidates(
      'a1000000-0000-4000-8000-000000000001',
      '2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z'
    );
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'anon role invoked the RPC'; end if;
end;
$$;

reset role;
set local role authenticator;
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
do $$
declare denied boolean := false;
begin
  begin
    perform * from public.garmin_activity_match_candidates(
      'a1000000-0000-4000-8000-000000000001',
      '2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z'
    );
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'authenticated role invoked the RPC'; end if;
end;
$$;

rollback;
