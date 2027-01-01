-- Synthetic users in the disposable PostgreSQL 17 clone only.
begin;
set local request.jwt.claim.role = 'service_role';
insert into auth.users(id,created_at) values ('83601000-0000-4000-8000-000000000001','2020-01-01');
insert into public.profiles(id,username,timezone) values ('83601000-0000-4000-8000-000000000001','K4','UTC') on conflict do nothing;
\if :baseline
\else
-- Verify that installation preserves even the ACLs inherited from the host.
create temporary table original_resolver as
  select oid, proowner, proacl, proconfig, prosecdef from pg_proc
  where oid='public.resolve_activity_award_season()'::regprocedure;
\ir ../../supabase/migrations/20270101050000_reuse_award_season.sql
do $security$
declare
  principal text;
  priv text;
  f regprocedure := 'public.resolve_activity_award_season()'::regprocedure;
begin
  if not exists (select from pg_proc p join original_resolver o using(oid) where p.oid=f
      and p.proowner=o.proowner and p.proowner='postgres'::regrole and p.proacl is not distinct from o.proacl
      and p.prosecdef and p.proconfig=o.proconfig and 'search_path=""'=any(p.proconfig))
    or exists (select from pg_proc p, lateral aclexplode(p.proacl) a where p.oid=f and a.grantee=0)
    or exists (select from pg_class c, lateral aclexplode(c.relacl) a where c.oid='public.seasons'::regclass and a.grantee=0)
    or not (select relrowsecurity from pg_class where oid='public.seasons'::regclass)
    or (select count(*) from pg_policy where polrelid='public.seasons'::regclass)<>1
    or not exists(select from pg_policy where polrelid='public.seasons'::regclass and polname='Season schedule is readable by signed-in users')
  then raise exception 'K4 resolver or season security changed'; end if;
  foreach principal in array array['anon','authenticated','service_role'] loop
    if has_function_privilege(principal,f,'EXECUTE') is distinct from (principal='service_role')
    then raise exception 'Unexpected resolver privilege for %',principal; end if;
    foreach priv in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'] loop
      if has_table_privilege(principal,'public.seasons',priv) is distinct from (principal='authenticated' and priv='SELECT')
      then raise exception 'Unexpected % on seasons for %',priv,principal; end if;
    end loop;
  end loop;
end;
$security$;
savepoint acl_probe;
create role k4_inherited nologin;
grant update on public.seasons to k4_inherited;
grant k4_inherited to authenticated;
do $probe$ begin
  if not has_table_privilege('authenticated','public.seasons','UPDATE') then raise exception 'Inherited UPDATE missed'; end if;
end $probe$;
rollback to acl_probe;
-- Same award path with the default, disabled schedule.
do $off$
declare
  u uuid := '83601000-0000-4000-8000-000000000001';
  k uuid := gen_random_uuid();
begin
  perform public.reserve_screenshot_activity_award(u,k,
    '{"source":"screenshot","screenshot_confirmed":true,"activity_type":"running","activity_date":"2024-12-01T10:00Z","duration_minutes":25,"distance_km":4}');
  perform public.finalize_activity_award(u,k,'eligible',400,'user_confirmed','1.0.0','{}');
  if not exists(select from public.experience_transactions where user_id=u and season_id is null and exp_amount=400)
    or exists(select from public.seasons) then raise exception 'Disabled season changed'; end if;
end;
$off$;
\endif
select public.activate_first_season(now());
update public.seasons set name='Updated', starts_at=starts_at, ends_at=ends_at where season_key='season-01';

\if :baseline
do $test$
begin
  perform public.reserve_screenshot_activity_award('83601000-0000-4000-8000-000000000001',gen_random_uuid(),
    '{"source":"screenshot","screenshot_confirmed":true,"activity_type":"running","activity_date":"2025-01-01T10:00Z","duration_minutes":30,"distance_km":5}');
  raise exception 'Expected K4 on the unchanged resolver';
exception when raise_exception then
  if sqlerrm <> 'Season windows cannot overlap' then raise; end if;
  raise notice 'K4 reproduced on Main: %',sqlerrm;
end;
$test$;
\else
do $test$
declare
  u uuid := '83601000-0000-4000-8000-000000000001';
  v uuid := '83601000-0000-4000-8000-000000000002';
  season uuid := (select id from public.seasons where season_key='season-01');
  key1 uuid := gen_random_uuid();
  bad_key uuid := gen_random_uuid();
  a jsonb := '{"source":"screenshot","screenshot_confirmed":true,"activity_type":"running","activity_date":"2025-01-01T10:00Z","duration_minutes":30,"distance_km":5}';
  r jsonb;
begin
  insert into auth.users(id,created_at) values(v,'2020-01-01');
  insert into public.profiles(id,username,timezone) values(v,'K4B','UTC') on conflict do nothing;
  -- now() is fixed at the exact season start throughout this transaction.
  r := public.reserve_screenshot_activity_award(u,key1,a);
  if r->>'status' is distinct from 'pending' then raise exception 'Screenshot failed: %',r; end if;
  perform public.finalize_activity_award(u,key1,'eligible',500,'user_confirmed','1.0.0','{}');
  perform public.finalize_activity_award(u,key1,'eligible',500,'user_confirmed','1.0.0','{}');
  perform public.reserve_screenshot_activity_award(u,key1,a);
  perform public.reserve_screenshot_activity_award(u,gen_random_uuid(),a);
  r := public.reserve_activity_award(u,gen_random_uuid(),a || '{"source":"manual","activity_date":"2025-02-01T10:00Z","screenshot_confirmed":false}');
  if r->>'status' is distinct from 'ineligible' or not exists (
    select from public.activity_award_attempts where activity_id=(r->>'activity_id')::uuid and season_id=season and result_xp=0
  ) then raise exception 'Manual changed: %',r; end if;

  insert into public.garmin_sync_state(user_id) values(u) on conflict do nothing;
  insert into public.garmin_exp_award_activation(user_id,activated_at) values(u,'2020-01-02') on conflict do nothing;
  insert into public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality)
    values(u,'k4','running',now(),2400,6000,'complete');
  r := public.reserve_garmin_activity_award(u,'k4','confirmed');
  if r->>'status' is distinct from 'pending' then raise exception 'Garmin failed: %',r; end if;
  perform public.finalize_activity_award(u,(r->>'request_key')::uuid,'eligible',600,'provider_verified','1.0.0','{}');
  perform public.reserve_garmin_activity_award(u,'k4','confirmed');
  perform public.reserve_screenshot_activity_award(v,key1,a);
  perform public.finalize_activity_award(v,key1,'eligible',500,'user_confirmed','1.0.0','{}');

  begin
    perform public.reserve_screenshot_activity_award(u,bad_key,a || '{"activity_date":"2025-03-01T10:00Z"}');
    perform public.finalize_activity_award(u,bad_key,'eligible',500,'user_confirmed','missing-rule','{}');
    raise exception 'invalid booking accepted';
  exception when raise_exception then
    if sqlerrm <> 'Unknown EXP rule version' then raise; end if;
  end;
  if exists (select from public.activity_award_attempts where request_key=bad_key)
     or exists (select from public.activities where request_key=bad_key)
     or (select count(*) from public.experience_transactions where user_id=u and season_id=season)<>2
     or not exists (select from public.user_progress where user_id=u and total_exp=1500 and current_level=public.permanent_level_for_exp(1500))
     or not exists (select from public.season_progress where user_id=u and season_id=season and season_exp=1100 and season_level=public.season_level_for_exp(1100))
     or not exists (select from public.season_progress where user_id=v and season_id=season and season_exp=500)
     or (select count(*) from public.seasons)<>1
  then raise exception 'Incorrect totals, rollback or season identity'; end if;
  raise notice 'K4 totals: off 400 + active 500 screenshot + 600 Garmin = 1500 permanent, 1100 seasonal, 500 separate user';

  -- Simulate arrival at exactly the next boundary, preserving the 2016-hour window.
  update public.season_schedule_config set first_start_at=now()-interval '2016 hours';
  update public.seasons set starts_at=now()-interval '2016 hours', ends_at=now() where id=season;
  key1 := gen_random_uuid();
  perform public.reserve_screenshot_activity_award(u,key1,a || '{"activity_date":"2025-04-01T10:00Z"}');
  perform public.finalize_activity_award(u,key1,'eligible',500,'user_confirmed','1.0.0','{}');
  if not exists (select from public.seasons s join public.season_progress p on p.season_id=s.id
       where s.season_key='season-02' and s.starts_at=now() and p.user_id=u and p.season_exp=500)
     or not exists (select from public.season_history where user_id=u and season_id=season and season_exp=1100)
  then raise exception 'Incorrect season boundary'; end if;
  begin
    insert into public.seasons(season_key,name,starts_at,ends_at) values('overlap','Overlap',now(),now()+interval '2016 hours');
    raise exception 'Overlapping insert accepted';
  exception when raise_exception then
    if sqlerrm <> 'Season windows cannot overlap' then raise; end if;
  end;
  begin
    update public.seasons set starts_at=starts_at+interval '1 second', ends_at=ends_at+interval '1 second' where id=season;
    raise exception 'Overlapping update accepted';
  exception when raise_exception then
    if sqlerrm <> 'Season windows cannot overlap' then raise; end if;
  end;
  raise notice 'K4 exact start, rollover, archive, legitimate edits and true overlaps passed';
end;
$test$;
set local role authenticated;
set local request.jwt.claim.sub = '83601000-0000-4000-8000-000000000002';
do $test$
begin
  if (select count(*) from public.season_progress)<>1 or exists(select from public.season_progress where user_id<>auth.uid())
  then raise exception 'Cross-user season access'; end if;
end;
$test$;
reset role;
\endif
rollback;
