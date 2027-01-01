-- Synthetic users in the disposable PostgreSQL 17 clone only.
begin;
set local request.jwt.claim.role = 'service_role';
insert into auth.users(id,created_at) values ('83601000-0000-4000-8000-000000000001','2020-01-01');
insert into public.profiles(id,username,timezone) values ('83601000-0000-4000-8000-000000000001','K4','UTC') on conflict do nothing;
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
\endif
rollback;
