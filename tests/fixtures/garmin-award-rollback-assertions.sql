-- Force a failure after the award RPC starts its insert path and prove it rolls back all rows.
create or replace function public.ci_fail_garmin_activity_insert()
returns trigger language plpgsql as $$
begin
  if new.source_key='garmin:ci-garmin-rollback' then raise exception 'synthetic rollback probe'; end if;
  return new;
end $$;
create trigger ci_fail_garmin_activity_insert before insert on public.activities
for each row execute function public.ci_fail_garmin_activity_insert();
do $$
declare v_user uuid := '11111111-1111-4111-8111-111111111111';
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  begin
    perform public.reserve_garmin_activity_award(v_user,'ci-garmin-rollback');
    raise exception 'Synthetic activity insert was expected to fail';
  exception when others then
    if sqlerrm='Synthetic activity insert was expected to fail' then raise; end if;
  end;
  if exists(select 1 from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-rollback')
    or exists(select 1 from public.activities where user_id=v_user and source_key='garmin:ci-garmin-rollback')
    or exists(select 1 from public.activity_award_attempts where user_id=v_user
      and activity_id in (select id from public.activities where source_key='garmin:ci-garmin-rollback')) then
    raise exception 'A failed activity reservation left partial rows behind';
  end if;
end $$;
drop trigger ci_fail_garmin_activity_insert on public.activities;
drop function public.ci_fail_garmin_activity_insert();
