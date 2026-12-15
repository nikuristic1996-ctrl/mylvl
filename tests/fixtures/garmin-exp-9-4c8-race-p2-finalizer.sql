-- Phase 9.4c.8 race, phase 2, session "finalizer": books X while draining and keeps its transaction open across the freeze
-- and the migration start. The migration must wait for it and then run on the committed booking.
select set_config('request.jwt.claim.role','service_role',false);
begin;
select public.ci948r_book('c9480000-0000-4000-8000-0000000000f1', 'c9480000-0000-4000-8000-0000000000a1')->>'xp' as booked;
select pg_sleep(4);
commit;
insert into public.ci948r_log(event) values ('p2_finalizer_committed');
