-- Phase 9.4c.8: after supabase/proposals/exp_award_maintenance_9_4c8.sql (applied twice), before the time-zone migration.
-- State 'open' (proposal changes nothing), then 'draining': new reservations of every source refused, open ones finish.
-- Synthetic data only (garmin-exp-9-4c8-pre-maintenance.sql).
select set_config('request.jwt.claim.role','service_role',false);

-- 1. Applied, still 'open': bookings work as before; the state is owner-only.
do $$
declare
  ug uuid := 'c9480000-0000-4000-8000-000000000007';
  r jsonb;
  v_role text;
begin
  if public.exp_award_maintenance_state() <> 'open' or (select count(*) from public.exp_award_maintenance) <> 1 then
    raise exception 'ci948: the proposal must start in state open with one state row';
  end if;
  r := public.ci948_book(ug, public.ci948_shot(ug, 'c9480000-0000-4000-8000-0000000007a1', '2025-06-01T10:00:00Z', 3));
  if (r->>'xp')::integer <> 300 then raise exception 'ci948: normal booking in state open failed: %', r; end if;
  foreach v_role in array array['anon','authenticated','service_role'] loop
    if has_function_privilege(v_role, 'public.set_exp_award_maintenance(text,text)', 'EXECUTE')
       or has_function_privilege(v_role, 'public.exp_award_maintenance_status()', 'EXECUTE')
       or has_function_privilege(v_role, 'public.exp_award_maintenance_state()', 'EXECUTE')
       or has_function_privilege(v_role, 'public.exp_award_attempt_calendar_shifted(uuid)', 'EXECUTE')
       or has_table_privilege(v_role, 'public.exp_award_maintenance', 'SELECT')
       or has_table_privilege(v_role, 'public.exp_award_maintenance', 'UPDATE') then
      raise exception 'ci948: % can reach the EXP maintenance state', v_role;
    end if;
  end loop;
  if not has_function_privilege('service_role', 'public.reserve_camera_exercise_award(uuid,uuid,jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.reserve_camera_exercise_award(uuid,uuid,jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.reserve_nose_counter_award(uuid,uuid,jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.reserve_screenshot_activity_award(uuid,uuid,jsonb)', 'EXECUTE') then
    raise exception 'ci948: reservation grants changed';
  end if;
  -- Explicit transitions only (open -> frozen skips draining), a reason is mandatory.
  perform public.ci948_expect($q$select public.set_exp_award_maintenance('frozen', 'ci948')$q$, '22023');
  perform public.ci948_expect($q$select public.set_exp_award_maintenance('paused', 'ci948')$q$, '22023');
  perform public.ci948_expect($q$select public.set_exp_award_maintenance('draining', '  ')$q$, '22023');
end $$;

-- 2. An open reservation whose daily-limit day changes with the time-zone switch (C): 25 km on 14 Jan 23:30 UTC awarded,
--    10 km on 15 Jan 00:30 UTC reserved with snapshot 0 (another UTC day, the same Zurich day). While draining it is
--    held (MP412, nothing written) and reported as calendar_shift_review: it would be booked on a snapshot that the switch
--    changes (1'000 instead of 750 EXP). Run inside a block that is rolled back afterwards.
do $$
declare
  uc uuid := 'c9480000-0000-4000-8000-000000000003';
  r jsonb;
  v_status jsonb;
begin
  begin
    perform public.ci948_book(uc, public.ci948_shot(uc, 'c9480000-0000-4000-8000-0000000003a0', '2025-01-14T23:30:00Z', 25));
    r := public.ci948_shot(uc, 'c9480000-0000-4000-8000-0000000003a1', '2025-01-15T00:30:00Z', 10);
    if (r->>'daily_metric_before')::numeric <> 0 then raise exception 'ci948: C snapshot %', r; end if;
    perform public.set_exp_award_maintenance('draining', 'ci948: calendar shift check');
    if not public.exp_award_attempt_calendar_shifted((r->>'attempt_id')::uuid) then
      raise exception 'ci948: C is not recognized as calendar-shifted';
    end if;
    perform public.ci948_expect(format('select public.ci948_book(%L, %L::jsonb)', uc, r), 'MP412');
    v_status := public.exp_award_maintenance_status();
    if not (v_status->'open_reservations_by_handling' @> '[{"source":"screenshot","handling":"calendar_shift_review","count":1}]')
       or (v_status->>'safe_for_timezone_migration')::boolean then
      raise exception 'ci948: C must be reported for review and block the migration: %', v_status;
    end if;
    if (select status from public.activity_award_attempts where id = (r->>'attempt_id')::uuid) <> 'pending'
       or exists (select 1 from public.experience_transactions et where et.activity_id = (r->>'activity_id')::uuid) then
      raise exception 'ci948: the held reservation was changed';
    end if;
    raise exception 'ci948-rollback' using errcode = 'P0003';
  exception when sqlstate 'P0003' then
    null;
  end;
  if public.exp_award_maintenance_state() <> 'open'
     or exists (select 1 from public.activity_award_attempts where user_id = uc) then
    raise exception 'ci948: the calendar-shift check was not rolled back';
  end if;
end $$;

-- 3. Draining: no new reservation from any source.
select public.set_exp_award_maintenance('draining', 'ci948: block new reservations');
do $$
declare
  uf uuid := 'c9480000-0000-4000-8000-000000000006';
  v_token uuid;
begin
  perform public.ci948_expect(format('select public.ci948_shot(%L, %L, %L, 5)', uf,
    'c9480000-0000-4000-8000-0000000006a1', '2025-06-02T10:00:00Z'), 'MP503');
  perform public.ci948_expect(format($q$select public.reserve_screenshot_activity_award(%L, %L, jsonb_build_object(
    'activity_type','Running','activity_date','2025-06-02T12:00:00Z','duration_minutes',30,'distance_km',5,'source','manual',
    'source_key','ci948:manual'))$q$, uf, 'c9480000-0000-4000-8000-0000000006a2'), 'MP503');
  perform public.ci948_expect(format('select public.reserve_camera_exercise_award(%L, %L, public.ci948_camera_payload(%L, now()))',
    uf, 'c9480000-0000-4000-8000-0000000006a3', 'c9480000-0000-4000-8000-0000000006a3'), 'MP503');
  perform public.ci948_expect(format('select public.reserve_nose_counter_award(%L, %L, public.ci948_nose_payload(%L, now()))',
    uf, 'c9480000-0000-4000-8000-0000000006a4', 'c9480000-0000-4000-8000-0000000006a4'), 'MP503');
  v_token := public.claim_garmin_sync(uf);
  perform public.upsert_garmin_activity_imports(uf, v_token, jsonb_build_array(
    public.ci948_row('ci948-f6', '2025-06-03T10:00:00Z', 6)));
  if public.finish_garmin_sync(uf, v_token, true, null) is not true then raise exception 'ci948: lease not finished'; end if;
  perform public.ci948_expect(format('select public.reserve_garmin_activity_award(%L, %L)', uf, 'ci948-f6'), 'MP503');
  -- Any other EXP booking that is not the finalization of an open reservation.
  perform public.ci948_expect(format($q$insert into public.experience_transactions(user_id, exp_amount, transaction_type,
    idempotency_key) values (%L, 10, 'bonus', 'ci948:bonus')$q$, uf), 'MP503');
  if exists (select 1 from public.activities where user_id = uf)
     or exists (select 1 from public.activity_award_attempts where user_id = uf)
     or exists (select 1 from public.experience_transactions where user_id = uf)
     or exists (select 1 from public.garmin_activity_award_ledger where user_id = uf) then
    raise exception 'ci948: a refused booking wrote data';
  end if;
end $$;

-- 4. Open reservations finish while draining. A (Codex P1): the retries return the stored snapshots 20 and 30 (screenshot
--    retry of section 3a) and book 1'000 + 500 = exactly 1'500 additional EXP.
do $$
declare
  ua uuid := 'c9480000-0000-4000-8000-000000000001';
  r jsonb;
  v_before bigint;
begin
  select coalesce(sum(exp_amount), 0) into v_before from public.experience_transactions where user_id = ua;
  r := public.ci948_shot(ua, 'c9480000-0000-4000-8000-0000000001a1', '2025-03-10T10:00:00Z', 10);
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 20 then raise exception 'ci948: A1 retry %', r; end if;
  if (public.ci948_book(ua, r)->>'xp')::integer <> 1000 then raise exception 'ci948: A1 must book 1000'; end if;
  r := public.ci948_shot(ua, 'c9480000-0000-4000-8000-0000000001a2', '2025-03-10T12:00:00Z', 10);
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 30 then raise exception 'ci948: A2 retry %', r; end if;
  if (public.ci948_book(ua, r)->>'xp')::integer <> 500 then raise exception 'ci948: A2 must book 500'; end if;
  if (select sum(exp_amount) from public.experience_transactions where user_id = ua) - v_before <> 1500 then
    raise exception 'ci948: A must receive exactly 1500 additional EXP';
  end if;
  -- Finalizing again: duplicate, no second EXP transaction.
  r := public.finalize_activity_award(ua, 'c9480000-0000-4000-8000-0000000001a1', 'eligible', 1000, 'user_confirmed', '1.0.0', '{}');
  if (r->>'duplicate')::boolean is not true
     or (select count(*) from public.experience_transactions where user_id = ua) <> 3 then
    raise exception 'ci948: re-finalization booked again';
  end if;
end $$;

-- 5. Camera and Nose Counter reservations after their windows (P2). Only the original reservation is returned, and only
--    for the same owner, request key and originally validated session; everything else stays refused.
do $$
declare
  ud uuid := 'c9480000-0000-4000-8000-000000000004';
  uf uuid := 'c9480000-0000-4000-8000-000000000006';
  v_camera timestamptz := (select at from public.ci948_state where key = 'camera_at');
  v_nose timestamptz := (select at from public.ci948_state where key = 'nose_at');
  ck uuid := 'c9480000-0000-4000-8000-0000000004a1';
  nk uuid := 'c9480000-0000-4000-8000-0000000004a2';
  r jsonb;
  v_rows bigint := (select count(*) from public.activities) + (select count(*) from public.activity_award_attempts);
begin
  -- Another user with the same session key and payload: no reservation of their own -> the window applies (refused).
  perform public.ci948_expect(format('select public.reserve_camera_exercise_award(%L, %L, public.ci948_camera_payload(%L, %L))',
    uf, ck, ck, v_camera), 'P0001');
  perform public.ci948_expect(format('select public.reserve_nose_counter_award(%L, %L, public.ci948_nose_payload(%L, %L))',
    uf, nk, nk, v_nose), 'P0001');
  -- The owner with a changed session (other reported count / push-ups / time): refused, nothing returned.
  perform public.ci948_expect(format('select public.reserve_camera_exercise_award(%L, %L, public.ci948_camera_payload(%L, %L, 16))',
    ud, ck, ck, v_camera), 'MP422');
  perform public.ci948_expect(format('select public.reserve_camera_exercise_award(%L, %L, public.ci948_camera_payload(%L, %L))',
    ud, ck, ck, v_camera - interval '1 minute'), 'MP422');
  perform public.ci948_expect(format('select public.reserve_nose_counter_award(%L, %L, public.ci948_nose_payload(%L, %L, 11))',
    ud, nk, nk, v_nose), 'MP422');
  -- The owner with a new request key for an old session: a new reservation, so the window applies (refused).
  perform public.ci948_expect(format('select public.reserve_camera_exercise_award(%L, %L, public.ci948_camera_payload(%L, %L))',
    ud, 'c9480000-0000-4000-8000-0000000004b1', 'c9480000-0000-4000-8000-0000000004b1', v_camera), 'P0001');
  perform public.ci948_expect(format('select public.reserve_nose_counter_award(%L, %L, public.ci948_nose_payload(%L, %L))',
    ud, 'c9480000-0000-4000-8000-0000000004b2', 'c9480000-0000-4000-8000-0000000004b2', v_nose), 'P0001');
  -- The exact retry returns the stored reservation with its snapshot; nothing new is written.
  r := public.reserve_camera_exercise_award(ud, ck, public.ci948_camera_payload(ck, v_camera));
  if r->>'status' <> 'pending' or (r->>'duplicate')::boolean is not true or not r ? 'daily_metric_before' then
    raise exception 'ci948: camera recovery %', r;
  end if;
  r := public.reserve_nose_counter_award(ud, nk, public.ci948_nose_payload(nk, v_nose));
  if r->>'status' <> 'pending' or (r->>'duplicate')::boolean is not true or not r ? 'daily_metric_before' then
    raise exception 'ci948: Nose Counter recovery %', r;
  end if;
  if (select count(*) from public.activities) + (select count(*) from public.activity_award_attempts) <> v_rows then
    raise exception 'ci948: a recovery or refused retry wrote data';
  end if;
end $$;

-- 6. Evidence while draining: the open reservations and how each can be resolved.
do $$
declare v_status jsonb := public.exp_award_maintenance_status();
begin
  if v_status->>'state' <> 'draining' or (v_status->>'safe_for_timezone_migration')::boolean
     or not (v_status->'open_reservations_by_handling' @> '[{"source":"camera","handling":"retry_after_window","count":1},
       {"source":"nose_counter","handling":"retry_after_window","count":1}]')
     or not (v_status->'open_reservations_by_handling' @> '[{"source":"garmin","handling":"garmin_requires_exp_switch"}]')
     or (v_status->>'open_reservations')::integer < 3 then
    raise exception 'ci948: unexpected draining status %', v_status;
  end if;
end $$;
