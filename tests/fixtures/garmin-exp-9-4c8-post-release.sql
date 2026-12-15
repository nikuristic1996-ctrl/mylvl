-- Phase 9.4c.8: bookings after the maintenance phase was released (after garmin-exp-9-4c8-assertions.sql and the
-- 9.4c.4 / 9.4c.2 assertions). Synthetic data only.
select set_config('request.jwt.claim.role','service_role',false);
do $$
declare
  ua uuid := 'c9480000-0000-4000-8000-000000000001';
  ub uuid := 'c9480000-0000-4000-8000-000000000002';
  ud uuid := 'c9480000-0000-4000-8000-000000000004';
  ue uuid := 'c9480000-0000-4000-8000-000000000005';
  r jsonb;
  v_before bigint;
begin
  -- B (Codex P1): 25 km awarded on 14 Jan 23:30 UTC = 15 Jan in Zurich; the 10 km run of 15 Jan 00:30 UTC now counts it:
  -- 5 km full + 5 km x0.5 = exactly 750 additional EXP.
  select coalesce(sum(exp_amount), 0) into v_before from public.experience_transactions where user_id = ub;
  r := public.ci948_shot(ub, 'c9480000-0000-4000-8000-0000000002a1', '2025-01-15T00:30:00Z', 10);
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 25 then raise exception 'ci948: B %', r; end if;
  if (public.ci948_book(ub, r)->>'xp')::integer <> 750 then raise exception 'ci948: B must book 750'; end if;
  if (select sum(exp_amount) from public.experience_transactions where user_id = ub) - v_before <> 750 then
    raise exception 'ci948: B must receive exactly 750 additional EXP';
  end if;
  -- A (Codex P1) on a Zurich day after the switch: 20 km awarded, two open 10 km runs -> 1'000 + 500 = 1'500.
  select coalesce(sum(exp_amount), 0) into v_before from public.experience_transactions where user_id = ua;
  perform public.ci948_book(ua, public.ci948_shot(ua, 'c9480000-0000-4000-8000-0000000001b0', '2025-04-10T08:00:00Z', 20));
  r := public.ci948_shot(ua, 'c9480000-0000-4000-8000-0000000001b1', '2025-04-10T10:00:00Z', 10);
  perform public.ci948_shot(ua, 'c9480000-0000-4000-8000-0000000001b2', '2025-04-10T12:00:00Z', 10);
  perform public.ci948_book(ua, r);
  perform public.ci948_book(ua, public.ci948_shot(ua, 'c9480000-0000-4000-8000-0000000001b2', '2025-04-10T12:00:00Z', 10));
  if (select sum(exp_amount) from public.experience_transactions where user_id = ua) - v_before <> 2000 + 1500 then
    raise exception 'ci948: A after the switch must receive 2000 + exactly 1500 EXP';
  end if;
  -- Bookings finished while draining stay single: camera, Nose Counter and Garmin each once, re-finalizing is a duplicate.
  if (select count(*) from public.activity_award_attempts where user_id = ud and status = 'awarded' and result_xp > 0) <> 2
     or (select count(*) from public.experience_transactions where user_id = ud) <> 2
     or (select count(*) from public.experience_transactions where user_id = ue) <> 1
     or (select status from public.garmin_activity_award_ledger where user_id = ue) <> 'awarded' then
    raise exception 'ci948: drained camera, Nose Counter or Garmin bookings are not single';
  end if;
  r := public.finalize_activity_award(ud, 'c9480000-0000-4000-8000-0000000004a1', 'eligible', 999, 'pose_validated', '1.0.0', '{}');
  if (r->>'duplicate')::boolean is not true or (select count(*) from public.experience_transactions where user_id = ud) <> 2 then
    raise exception 'ci948: re-finalization after the maintenance phase booked again';
  end if;
  if exists (select 1 from public.activity_award_attempts where user_id::text like 'c9480000-%' and status = 'pending') then
    raise exception 'ci948: open reservations left';
  end if;
end $$;

drop function public.ci948_book(uuid, jsonb);
drop function public.ci948_shot(uuid, uuid, timestamptz, numeric);
drop function public.ci948_shot_payload(uuid, timestamptz, numeric);
drop function public.ci948_xp(numeric, numeric);
drop function public.ci948_row(text, timestamptz, numeric);
drop function public.ci948_camera_payload(uuid, timestamptz, integer);
drop function public.ci948_nose_payload(uuid, timestamptz, integer);
drop function public.ci948_expect(text, text);
drop table public.ci948_state;
