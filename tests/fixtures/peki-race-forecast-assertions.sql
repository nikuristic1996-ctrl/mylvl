-- Effective grant allowlist and RLS owner-isolation checks for race forecast snapshots.
do $$
declare
  privilege_name text;
  allowed text[] := array['SELECT','INSERT'];
  all_privileges text[] := array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'];
begin
  if not (select relrowsecurity from pg_class where oid = 'public.peki_race_forecast_snapshots'::regclass) then
    raise exception 'RLS must be enabled';
  end if;
  foreach privilege_name in array all_privileges loop
    if has_table_privilege('anon', 'public.peki_race_forecast_snapshots', privilege_name) then
      raise exception 'anon unexpectedly has %', privilege_name;
    end if;
    if has_table_privilege('service_role', 'public.peki_race_forecast_snapshots', privilege_name) then
      raise exception 'service_role unexpectedly has direct %', privilege_name;
    end if;
    if has_table_privilege('authenticated', 'public.peki_race_forecast_snapshots', privilege_name)
       is distinct from (privilege_name = any(allowed)) then
      raise exception 'authenticated allowlist mismatch for %', privilege_name;
    end if;
  end loop;
  if exists (
    select 1 from pg_class c,
      lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) acl
    where c.oid = 'public.peki_race_forecast_snapshots'::regclass
      and acl.grantee = 0
  ) then
    raise exception 'PUBLIC has a table grant';
  end if;
  if (select count(*) from pg_policies
      where schemaname = 'public' and tablename = 'peki_race_forecast_snapshots') <> 2 then
    raise exception 'expected exactly owner SELECT and INSERT policies';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'peki_race_forecast_snapshots'
      and (cmd not in ('SELECT','INSERT') or roles <> array['authenticated']::name[])
  ) then
    raise exception 'unexpected forecast history policy';
  end if;
end $$;

insert into auth.users (id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002');

set session authorization authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', false);
insert into public.peki_race_forecast_snapshots (
  user_id, forecast_key, target_distance_km, current_low_seconds, current_high_seconds,
  race_day_low_seconds, race_day_high_seconds, data_quality, model_keys
) values (
  '10000000-0000-4000-8000-000000000001', 'race-v1-aaaaaaaaaaaaaaaa', 10,
  3000, 3300, 3000, 3300, 'limited', array['riegel-1.06']
);
do $$
begin
  if (select count(*) from public.peki_race_forecast_snapshots) <> 1 then
    raise exception 'owner cannot read its forecast snapshot';
  end if;
end $$;

select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', false);
do $$
begin
  if (select count(*) from public.peki_race_forecast_snapshots) <> 0 then
    raise exception 'cross-user snapshot read was not isolated';
  end if;
  begin
    insert into public.peki_race_forecast_snapshots (
      user_id, forecast_key, target_distance_km, current_low_seconds, current_high_seconds,
      data_quality, model_keys
    ) values (
      '10000000-0000-4000-8000-000000000001', 'race-v1-bbbbbbbbbbbbbbbb', 10,
      3000, 3300, 'limited', array['riegel-1.06']
    );
    raise exception 'cross-user snapshot insert unexpectedly succeeded';
  exception when insufficient_privilege or check_violation then
    null;
  end;
end $$;
reset session authorization;
reset request.jwt.claim.sub;

select 'PEKI race forecast snapshot RLS and privilege allowlist passed' as result;
