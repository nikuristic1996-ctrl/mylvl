-- Disposable PostgreSQL regression test for the narrowly scoped Garmin activity reader.
-- This script changes only synthetic fixture rows and rolls every change back.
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

-- Reproduce the production role grants: the function must work without direct table SELECT.
revoke select on public.activities from service_role;
set local role service_role;
select set_config('request.jwt.claim.role', 'service_role', true);

do $$
declare
  v_rows integer;
  v_match record;
begin
  if has_table_privilege('service_role', 'public.activities', 'SELECT') then
    raise exception 'service_role unexpectedly has direct SELECT on activities';
  end if;
  if not has_function_privilege('service_role',
      'public.garmin_activity_match_candidates(uuid,timestamp with time zone,timestamp with time zone)',
      'EXECUTE') then
    raise exception 'service_role cannot execute the scoped match RPC';
  end if;
  if has_function_privilege('anon',
      'public.garmin_activity_match_candidates(uuid,timestamp with time zone,timestamp with time zone)',
      'EXECUTE')
     or has_function_privilege('authenticated',
      'public.garmin_activity_match_candidates(uuid,timestamp with time zone,timestamp with time zone)',
      'EXECUTE') then
    raise exception 'untrusted roles can execute the scoped match RPC';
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
    raise exception 'RPC did not return the expected minimal match fields';
  end if;

  select count(*) into v_rows
    from public.garmin_activity_match_candidates(
      'a1000000-0000-4000-8000-000000000002',
      '2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z'
    );
  if v_rows <> 1 then raise exception 'RPC did not scope results to the requested owner'; end if;
  if exists (
    select 1 from public.garmin_activity_match_candidates(
      'a1000000-0000-4000-8000-000000000001',
      '2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z'
    ) where id <> '66666666-6666-4666-8666-666666666661'
  ) then raise exception 'RPC returned an out-of-range activity'; end if;

  begin
    perform * from public.garmin_activity_match_candidates(
      null, '2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z'
    );
    raise exception 'RPC accepted a null owner';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

rollback;
