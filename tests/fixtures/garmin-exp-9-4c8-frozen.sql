-- Phase 9.4c.8: 'frozen' with reservations still open (after garmin-exp-9-4c8-draining.sql). No reservation, finalization
-- or EXP booking; a retry may still read its reservation. The time-zone migration must refuse to run in this state
-- (checked by the CI step right after this file). Synthetic data only.
select set_config('request.jwt.claim.role','service_role',false);
select public.set_exp_award_maintenance('frozen', 'ci948: freeze with open reservations');
do $$
declare
  ud uuid := 'c9480000-0000-4000-8000-000000000004';
  ub uuid := 'c9480000-0000-4000-8000-000000000002';
  ck uuid := 'c9480000-0000-4000-8000-0000000004a1';
  r jsonb;
  v_tx bigint := (select count(*) from public.experience_transactions);
  v_status jsonb;
begin
  -- Finalizing an open reservation (any Edge version): refused, nothing written, still open.
  perform public.ci948_expect(format($q$select public.finalize_activity_award(%L, %L, 'eligible', 140, 'pose_validated',
    '1.0.0', '{}'::jsonb)$q$, ud, ck), 'MP503');
  if (select status from public.activity_award_attempts where request_key = ck) <> 'pending' then
    raise exception 'ci948: a frozen finalization changed the reservation';
  end if;
  -- A retry still reads its reservation (no write); a new reservation or EXP booking is refused.
  r := public.reserve_camera_exercise_award(ud, ck,
    public.ci948_camera_payload(ck, (select at from public.ci948_state where key = 'camera_at')));
  if r->>'status' <> 'pending' then raise exception 'ci948: frozen retry %', r; end if;
  perform public.ci948_expect(format('select public.ci948_shot(%L, %L, %L, 10)', ub,
    'c9480000-0000-4000-8000-0000000002a1', '2025-01-15T00:30:00Z'), 'MP503');
  perform public.ci948_expect(format($q$insert into public.experience_transactions(user_id, exp_amount, transaction_type,
    idempotency_key) values (%L, 10, 'bonus', 'ci948:frozen-bonus')$q$, ub), 'MP503');
  if (select count(*) from public.experience_transactions) <> v_tx then raise exception 'ci948: EXP booked while frozen'; end if;
  v_status := public.exp_award_maintenance_status();
  if v_status->>'state' <> 'frozen' or (v_status->>'safe_for_timezone_migration')::boolean
     or (v_status->>'open_reservations')::integer = 0 then
    raise exception 'ci948: frozen with open reservations must not be safe: %', v_status;
  end if;
end $$;
