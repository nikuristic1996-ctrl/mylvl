-- Session "reserve" (9.4c.6 race): a new screenshot booking on the same Zurich day, started while the migration runs.
-- It waits for the profile lock, then reserves on the Zurich day and books with the updated Edge semantics.
select set_config('request.jwt.claim.role','service_role',false);
select clock_timestamp() as started \gset
do $$
declare r jsonb; v_before numeric;
begin
  r := public.reserve_screenshot_activity_award('c9460000-0000-4000-8000-0000000000f1', 'c9460000-0000-4000-8000-0000000000f5',
    public.ci946r_payload('c9460000-0000-4000-8000-0000000000f5', '2025-01-15T12:00:00Z', 5));
  v_before := (r->>'daily_metric_before')::numeric;
  -- 25 km awarded + 10 km still open (re-issued, refused above) on the Zurich day 15 Jan.
  if r->>'status' <> 'pending' or v_before is distinct from 35 then raise exception 'ci946r: new reservation snapshot: %', r; end if;
  perform public.finalize_activity_award('c9460000-0000-4000-8000-0000000000f1', 'c9460000-0000-4000-8000-0000000000f5',
    'eligible', public.ci946r_xp(5, v_before), 'user_confirmed', '1.0.0', jsonb_build_object('daily_metric_before', v_before));
end $$;
insert into public.ci946r_log values ('reserve_started', :'started'), ('reserve_finished', clock_timestamp());
