-- Phase 9.4c.8 race, phase 1, session "reserve": a reservation that started while bookings were still open (it passed the
-- state check) and commits only after the gate evidence was read and the migration started. The migration must see it.
select set_config('request.jwt.claim.role','service_role',false);
begin;
select public.ci948r_shot('c9480000-0000-4000-8000-0000000000f1', 'c9480000-0000-4000-8000-0000000000a2',
  '2025-03-02T10:00:00Z', 6)->>'status' as reserved;
select pg_sleep(5);
commit;
insert into public.ci948r_log(event) values ('p1_reserve_committed');
