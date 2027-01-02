-- PROPOSAL ONLY – NOT A MIGRATION, NOT APPLIED (order 83623, docs/RUN_DETAILS.md). Lives outside supabase/migrations on purpose.
-- Apply only after explicit approval; then copy it to supabase/migrations/<timestamp>_activity_run_details.sql, record the
-- production version in supabase/production-migrations.json, add the table to tests/native/account-seed.sql and keep its CI step.
--
-- Why: extended data of a run (heart rate, zones, splits, recorded series, effort) in a structured and optional form.
-- One small document per run and origin. Origins stay side by side: `recorded` (device), `screenshot` (read and confirmed),
-- `entered` (typed in). Health data: no position, no time of day, no device data, no picture, no recognised text.
-- Additive: no existing table, row, function, EXP, duplicate rule or the activity basis of Coach Peki is changed.
-- Deletion: with the activity, with the Garmin import (clear_garmin_data), with the account; own rows also one by one.
-- Rollback: drop table public.activity_run_details; drop function public.run_details_ok(jsonb, text); drop function public.run_detail_numbers_ok(jsonb, jsonb);

-- Every key of p_rules that is present holds a number inside [min, max].
create function public.run_detail_numbers_ok(p_value jsonb, p_rules jsonb) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(bool_and(case when jsonb_typeof(p_value->r.key) = 'number'
                            then (p_value->>r.key)::numeric between (r.value->>0)::numeric and (r.value->>1)::numeric else false end), true)
    from jsonb_each(p_rules) r where p_value ? r.key;
$$;

-- Same contract as `runDetailsOk` in shared/domain/activity/runDetails.ts (both run the same cases: tests/fixtures/run-details-cases.mjs).
create function public.run_details_ok(p jsonb, p_origin text) returns boolean
language plpgsql immutable parallel safe set search_path = '' as $$
declare
  v_numbers constant jsonb := '{"averageHeartRateBpm":[30,240],"maximumHeartRateBpm":[30,240],"elevationGainMeters":[0,30000],"averagePaceSecondsPerKm":[120,1800],"rpe":[1,10],"appEffortScore":[0,10]}';
  v_columns constant jsonb := '{"meters":[0,1000000],"heartRateBpm":[30,240],"paceSecondsPerKm":[60,7200],"elevationMeters":[-500,9000]}';
  e jsonb; c record; v_last numeric; v_zones integer[] := '{}'; n integer;
begin
  if p is null or p_origin is null or p_origin not in ('recorded','screenshot','entered') or jsonb_typeof(p) <> 'object' or p->'v' is distinct from '1'::jsonb
     or octet_length(p::text) > 200000 or (select count(*) from jsonb_object_keys(p)) < 2
     or exists (select 1 from jsonb_object_keys(p) k where k not in ('v','recovery','zones','splits','series') and not v_numbers ? k)
     or not public.run_detail_numbers_ok(p, v_numbers) then return false; end if;
  if p ? 'averageHeartRateBpm' and p ? 'maximumHeartRateBpm' and (p->>'averageHeartRateBpm')::numeric > (p->>'maximumHeartRateBpm')::numeric then return false; end if;
  if p ? 'rpe' and mod((p->>'rpe')::numeric, 1) <> 0 then return false; end if;
  if p ? 'recovery' and (jsonb_typeof(p->'recovery') <> 'string' or p->>'recovery' not in ('fresh','normal','tired','very_tired')) then return false; end if;
  if p ? 'zones' then
    if jsonb_typeof(p->'zones') <> 'array' or jsonb_array_length(p->'zones') not between 1 and 5 then return false; end if;
    for e in select value from jsonb_array_elements(p->'zones') loop
      if jsonb_typeof(e) <> 'object' or not e ? 'zone' or not (e ? 'seconds' or e ? 'sharePercent')
         or exists (select 1 from jsonb_object_keys(e) k where k not in ('zone','seconds','sharePercent','fromBpm','toBpm'))
         or not public.run_detail_numbers_ok(e, '{"zone":[1,5],"seconds":[0,172800],"sharePercent":[0,100],"fromBpm":[30,240],"toBpm":[30,240]}') then return false; end if;
      if mod((e->>'zone')::numeric, 1) <> 0 or (e->>'zone')::numeric::integer = any(v_zones) then return false; end if;
      v_zones := v_zones || (e->>'zone')::numeric::integer;
    end loop;
  end if;
  if p ? 'splits' then
    if jsonb_typeof(p->'splits') <> 'array' or jsonb_array_length(p->'splits') not between 1 and 200 then return false; end if;
    v_last := 0;
    for e in select value from jsonb_array_elements(p->'splits') with ordinality t(value, i) order by i loop
      if jsonb_typeof(e) <> 'object' or not e ? 'index' or (select count(*) from jsonb_object_keys(e)) < 2
         or exists (select 1 from jsonb_object_keys(e) k where k not in ('index','paceSecondsPerKm','meters','seconds','averageHeartRateBpm','elevationGainMeters'))
         or not public.run_detail_numbers_ok(e, '{"index":[1,500],"paceSecondsPerKm":[120,1800],"meters":[1,100000],"seconds":[1,172800],"averageHeartRateBpm":[30,240],"elevationGainMeters":[0,10000]}') then return false; end if;
      if mod((e->>'index')::numeric, 1) <> 0 or (e->>'index')::numeric <= v_last then return false; end if;
      v_last := (e->>'index')::numeric;
    end loop;
  end if;
  if p ? 'series' then
    -- A screenshot or a typed value is never a recorded series.
    e := p->'series';
    if p_origin <> 'recorded' or jsonb_typeof(e) <> 'object' or coalesce(jsonb_typeof(e->'seconds'), '') <> 'array'
       or exists (select 1 from jsonb_object_keys(e) k where k not in ('seconds','everyNth') and not v_columns ? k) then return false; end if;
    n := jsonb_array_length(e->'seconds');
    if n not between 2 and 2000 or exists (select 1 from jsonb_array_elements(e->'seconds') x where jsonb_typeof(x) <> 'number') then return false; end if;
    if exists (select 1 from (select x::numeric as s, lag(x::numeric) over (order by i) as before from jsonb_array_elements_text(e->'seconds') with ordinality t(x, i)) q
                where s not between 0 and 172800 or s <= before) then return false; end if;
    if not exists (select 1 from jsonb_object_keys(e) k where v_columns ? k) then return false; end if;
    for c in select key, value from jsonb_each(v_columns) where e ? key loop
      if jsonb_typeof(e->c.key) <> 'array' or jsonb_array_length(e->c.key) <> n
         or exists (select 1 from jsonb_array_elements(e->c.key) x where jsonb_typeof(x) not in ('number','null')) then return false; end if;
      if exists (select 1 from jsonb_array_elements(e->c.key) x where jsonb_typeof(x) = 'number' and (x #>> '{}')::numeric not between (c.value->>0)::numeric and (c.value->>1)::numeric) then return false; end if;
    end loop;
    if e ? 'everyNth' and not (public.run_detail_numbers_ok(e, '{"everyNth":[1,1000]}') and mod((e->>'everyNth')::numeric, 1) = 0) then return false; end if;
  end if;
  return true;
end;
$$;
revoke all on function public.run_detail_numbers_ok(jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.run_details_ok(jsonb, text) from public, anon, authenticated, service_role;
-- The CHECK constraint runs with the rights of the writing role.
grant execute on function public.run_detail_numbers_ok(jsonb, jsonb) to authenticated, service_role;
grant execute on function public.run_details_ok(jsonb, text) to authenticated, service_role;

create table public.activity_run_details (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  origin text not null,
  -- A confirmed or typed value belongs to a saved activity, a recording to its Garmin import (which may not be booked at all).
  activity_id uuid references public.activities(id) on delete cascade,
  provider_activity_id text,
  details jsonb not null check (public.run_details_ok(details, origin)),
  created_at timestamptz not null default now(),
  check (origin = 'recorded' and provider_activity_id is not null and activity_id is null
      or origin in ('screenshot','entered') and activity_id is not null and provider_activity_id is null),
  unique (activity_id, origin),
  unique (user_id, provider_activity_id),
  foreign key (user_id, provider_activity_id) references public.garmin_activity_imports (user_id, provider_activity_id) on delete cascade
);
create index activity_run_details_user_idx on public.activity_run_details (user_id);
alter table public.activity_run_details enable row level security;
revoke all on public.activity_run_details from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.activity_run_details to authenticated, service_role;
create policy activity_run_details_select_own on public.activity_run_details for select to authenticated using ((select auth.uid()) = user_id);
create policy activity_run_details_delete_own on public.activity_run_details for delete to authenticated using ((select auth.uid()) = user_id);
-- A browser can never claim a recording, and never attach values to the activity of somebody else.
create policy activity_run_details_insert_own on public.activity_run_details for insert to authenticated
  with check ((select auth.uid()) = user_id and origin in ('screenshot','entered') and exists (select 1 from public.activities a where a.id = activity_id and a.user_id = (select auth.uid())));
create policy activity_run_details_update_own on public.activity_run_details for update to authenticated
  using ((select auth.uid()) = user_id and origin in ('screenshot','entered'))
  with check ((select auth.uid()) = user_id and origin in ('screenshot','entered') and exists (select 1 from public.activities a where a.id = activity_id and a.user_id = (select auth.uid())));
