-- Session "stale" (9.4c.6 race): the deployed Edge finalizes the 10 km reservation with the snapshot 0 it received before
-- the migration. Started while the migration waits; it must wait as well and then be refused (MP412).
select set_config('request.jwt.claim.role','service_role',false);
select clock_timestamp() as started \gset
do $$
begin
  perform public.finalize_activity_award('c9460000-0000-4000-8000-0000000000f1', 'c9460000-0000-4000-8000-0000000000f3',
    'eligible', public.ci946r_xp(10, 0), 'user_confirmed', '1.0.0', '{}');
  raise exception 'ci946r: the stale finalization was booked';
exception when sqlstate 'MP412' then
  raise notice 'ci946r: stale finalization refused (MP412)';
end $$;
insert into public.ci946r_log values ('stale_started', :'started'), ('stale_finished', clock_timestamp());
