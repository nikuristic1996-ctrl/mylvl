-- Phase 9.4c.8 race, phase 1, session "old finalizer": holds the row lock of reservation X (the first step of
-- finalize_activity_award, same old function body) from before the freeze, and writes only after bookings were frozen.
-- The write must be refused (MP503); its transaction keeps the lock until it ends, so the migration has to wait for it.
select set_config('request.jwt.claim.role','service_role',false);
begin;
select 1 as locked from public.activity_award_attempts
 where user_id = 'c9480000-0000-4000-8000-0000000000f1' and request_key = 'c9480000-0000-4000-8000-0000000000a1' for update;
select pg_sleep(4);
do $$ begin
  perform public.ci948r_expect($q$select public.ci948r_book('c9480000-0000-4000-8000-0000000000f1',
    'c9480000-0000-4000-8000-0000000000a1')$q$, 'MP503');
  raise notice 'old finalizer refused (MP503)';
end $$;
select pg_sleep(1);
commit;
insert into public.ci948r_log(event) values ('p1_finalizer_ended');
