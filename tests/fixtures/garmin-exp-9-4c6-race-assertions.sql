-- Phase 9.4c.6 race assertions: migration committed, in-flight booking kept, stale finalization refused, new booking on
-- the Zurich day, and the refused reservation books exactly 750 EXP on a legitimate retry.
select set_config('request.jwt.claim.role','service_role',false);
do $$
declare u uuid := 'c9460000-0000-4000-8000-0000000000f1'; r jsonb;
begin
  if (select timezone from public.profiles where id = u) <> 'Europe/Zurich' then raise exception 'ci946r: migration not applied'; end if;
  -- Both parallel sessions started while the migration was already waiting (it started before them and re-issued at its
  -- transaction start) and could only finish after the in-flight booking committed, i.e. they waited for the migration.
  if (select count(*) from public.ci946r_log) <> 5 then raise exception 'ci946r: a session did not log its timing'; end if;
  if exists (select 1 from public.ci946r_log l where l.event like '%_started'
              and l.at <= (select max(basis_reissued_at) from public.activity_award_attempts where user_id = u)) then
    raise exception 'ci946r: a parallel session started before the migration';
  end if;
  if exists (select 1 from public.ci946r_log l where l.event like '%_finished'
              and l.at < (select at - interval '1 second' from public.ci946r_log where event = 'hold_committed')) then
    raise exception 'ci946r: a parallel session did not wait for the migration';
  end if;
  -- The booking that was in flight when the migration started stays as booked (800 EXP, not re-issued).
  if (select array[status, result_xp::text, (basis_reissued_at is null)::text] from public.activity_award_attempts
       where request_key = 'c9460000-0000-4000-8000-0000000000f4') <> array['awarded','800','true'] then
    raise exception 'ci946r: the in-flight booking changed';
  end if;
  -- The stale 10 km is still open, re-issued with the Zurich snapshot 25, original 0 kept.
  if (select array[status, daily_metric_before::text, daily_metric_before_recorded::text, (basis_reissued_at is not null)::text]
        from public.activity_award_attempts where request_key = 'c9460000-0000-4000-8000-0000000000f3')
     <> array['pending','25.000','0.000','true'] then
    raise exception 'ci946r: the stale reservation was not re-issued as expected';
  end if;
  -- The parallel new booking: 5 km after 35 km on the Zurich day -> 250 EXP.
  if (select result_xp from public.activity_award_attempts where request_key = 'c9460000-0000-4000-8000-0000000000f5') <> 250 then
    raise exception 'ci946r: the parallel new booking has wrong EXP';
  end if;
  -- Legitimate retry of the refused reservation with the current snapshot: exactly 750 EXP.
  r := public.reserve_screenshot_activity_award(u, 'c9460000-0000-4000-8000-0000000000f3',
    public.ci946r_payload('c9460000-0000-4000-8000-0000000000f3', '2025-01-15T00:30:00Z', 10));
  if (r->>'daily_metric_before')::numeric is distinct from 25 then raise exception 'ci946r: retry snapshot: %', r; end if;
  r := public.finalize_activity_award(u, 'c9460000-0000-4000-8000-0000000000f3', 'eligible', public.ci946r_xp(10, 25),
    'user_confirmed', '1.0.0', jsonb_build_object('daily_metric_before', 25));
  if (r->>'xp')::integer <> 750 then raise exception 'ci946r: retry expected 750 EXP: %', r; end if;
  if (select string_agg(exp_amount::text, ',' order by exp_amount desc) from public.experience_transactions where user_id = u)
     <> '2500,800,750,250' or (select total_exp from public.user_progress where user_id = u) <> 4300 then
    raise exception 'ci946r: unexpected EXP after the race';
  end if;
end $$;
drop table public.ci946r_log;
drop function public.ci946r_payload(uuid, timestamptz, numeric);
drop function public.ci946r_xp(numeric, numeric);
