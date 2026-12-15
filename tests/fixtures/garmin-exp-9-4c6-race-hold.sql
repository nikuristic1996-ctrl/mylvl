-- Session "hold" (9.4c.6 race): a booking that is in flight when the migration starts. It commits first.
select set_config('request.jwt.claim.role','service_role',false);
begin;
select public.finalize_activity_award('c9460000-0000-4000-8000-0000000000f1', 'c9460000-0000-4000-8000-0000000000f4',
  'eligible', public.ci946r_xp(8, 0), 'user_confirmed', '1.0.0', '{}');
select pg_sleep(6);
commit;
insert into public.ci946r_log values ('hold_committed', clock_timestamp());
