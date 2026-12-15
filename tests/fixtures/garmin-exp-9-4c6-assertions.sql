-- Phase 9.4c.6: assertions after supabase/proposals/garmin_exp_awards_9_4c2.sql ran twice on the data of
-- garmin-exp-9-4c6-pre-migration.sql. Real RPC paths only (reserve_* and finalize_activity_award). Synthetic data only.
select set_config('request.jwt.claim.role','service_role',false);

-- Expects one statement to be refused with MP412 (stale or unconfirmed snapshot); the refusal must not write anything.
create or replace function public.ci946_expect_mp412(p_sql text) returns void language plpgsql as $$
declare v_tx bigint; v_open bigint;
begin
  select count(*) into v_tx from public.experience_transactions;
  select count(*) into v_open from public.activity_award_attempts where status = 'pending';
  begin
    execute p_sql;
  exception when others then
    if sqlstate <> 'MP412' then raise exception 'ci946: expected MP412, got % (%) for %', sqlstate, sqlerrm, p_sql; end if;
    if (select count(*) from public.experience_transactions) <> v_tx
       or (select count(*) from public.activity_award_attempts where status = 'pending') <> v_open then
      raise exception 'ci946: a refused finalization wrote data: %', p_sql;
    end if;
    return;
  end;
  raise exception 'ci946: statement was not refused: %', p_sql;
end $$;

-- 1. Completed EXP state is unchanged by the migration (twice): transactions, total EXP, level, season, finalized attempts.
do $$
declare v_diff integer;
begin
  select count(*) into v_diff from (
    select kind, key, value from public.ci946_snapshot where kind in ('tx','progress','season','final_attempt')
    except
    select * from (
      select 'tx', et.id::text,
             concat_ws('|', et.user_id, et.activity_id, et.exp_amount, et.transaction_type, et.created_at, et.idempotency_key, et.season_id)
        from public.experience_transactions et
      union all select 'progress', up.user_id::text, concat_ws('|', up.total_exp, up.current_level) from public.user_progress up
      union all select 'season', sp.user_id::text || ':' || sp.season_id::text, concat_ws('|', sp.season_exp, sp.season_level)
        from public.season_progress sp
      union all select 'final_attempt', aa.id::text,
             concat_ws('|', aa.status, aa.result_xp, aa.transaction_id, aa.daily_metric_before, aa.metric_amount, aa.season_id)
        from public.activity_award_attempts aa where aa.status <> 'pending') now_state
  ) changed;
  if v_diff <> 0 then raise exception 'ci946: % completed EXP rows changed during the migration', v_diff; end if;
  -- Finalized attempts are never re-issued; open ones keep their original snapshot in daily_metric_before_recorded.
  if exists (select 1 from public.activity_award_attempts where status <> 'pending'
               and (basis_reissued_at is not null or daily_metric_before_recorded is not null)) then
    raise exception 'ci946: a finalized attempt was re-issued';
  end if;
  if exists (select 1 from public.ci946_snapshot s join public.activity_award_attempts aa on aa.id::text = s.key
              where s.kind = 'open_attempt'
                and coalesce(aa.daily_metric_before_recorded, aa.daily_metric_before)::text is distinct from s.value) then
    raise exception 'ci946: an original open snapshot was not preserved';
  end if;
  -- Second run re-issued nothing new: one re-issue time (first run) for every re-issued reservation.
  if (select count(distinct basis_reissued_at) from public.activity_award_attempts where basis_reissued_at is not null) <> 1 then
    raise exception 'ci946: the second migration run re-issued reservations again';
  end if;
end $$;

-- 2. Re-issued snapshots (Zurich day, all sources) and untouched ones.
do $$ begin
  if (select array[daily_metric_before, daily_metric_before_recorded]::text from public.activity_award_attempts
       where request_key = 'c9460000-0000-4000-8000-0000000001a2') <> '{25.000,0.000}'
     or (select basis_reissued_at is null or local_date <> '2025-01-15' from public.activity_award_attempts
       where request_key = 'c9460000-0000-4000-8000-0000000001a2') then
    raise exception 'ci946: U1 open 10 km reservation must be re-issued with the Zurich snapshot 25';
  end if;
  if (select array[aa.daily_metric_before, aa.daily_metric_before_recorded]::text from public.activity_award_attempts aa
        join public.garmin_activity_award_ledger l on l.activity_id = aa.activity_id
       where l.provider_activity_id = 'ci946-g10') <> '{25.000,0.000}' then
    raise exception 'ci946: U2 Garmin reservation must be re-issued with the Zurich snapshot 25';
  end if;
  -- Camera / Nose Counter: the shifted 40 push-ups now share their Zurich day; each counts every other attempt.
  if (select array_agg(daily_metric_before::text || '/' || daily_metric_before_recorded::text order by request_key)
        from public.activity_award_attempts where request_key in ('c9460000-0000-4000-8000-0000000003a1','c9460000-0000-4000-8000-0000000003a2'))
     <> array['54.000/0.000','50.000/10.000'] then
    raise exception 'ci946: camera / Nose Counter snapshots were not re-issued as expected';
  end if;
  -- Unchanged snapshot (U5) and Garmin g5 (alone on its day): not re-issued.
  if exists (select 1 from public.activity_award_attempts aa
              where (aa.request_key = 'c9460000-0000-4000-8000-0000000005a1'
                 or aa.activity_id = (select activity_id from public.garmin_activity_award_ledger where provider_activity_id = 'ci946-g5'))
                and (aa.basis_reissued_at is not null or aa.status <> 'pending')) then
    raise exception 'ci946: an open reservation with an unchanged snapshot was re-issued';
  end if;
end $$;

-- 3. Screenshot (Codex reproduction): the stale snapshot can no longer be booked; a retry books exactly 750 EXP.
do $$
declare
  u1 uuid := 'c9460000-0000-4000-8000-000000000001';
  k uuid := 'c9460000-0000-4000-8000-0000000001a2';
  r jsonb;
begin
  -- Old Edge (deployed today): no snapshot in the metadata, EXP from the received snapshot 0.
  perform public.ci946_expect_mp412(format('select public.ci946_finalize(%L, %L, 1000, 0, false)', u1, k));
  -- Updated Edge still holding the old snapshot: confirms 0, the reservation holds 25.
  perform public.ci946_expect_mp412(format('select public.ci946_finalize(%L, %L, 1000, 0, true)', u1, k));
  -- Malformed confirmation.
  perform public.ci946_expect_mp412(format($q$select public.finalize_activity_award(%L, %L, 'eligible', 750, 'user_confirmed', '1.0.0', '{"daily_metric_before":"25"}'::jsonb)$q$, u1, k));
  -- Legitimate retry: the reservation RPC returns the current snapshot, the EXP are computed from it.
  r := public.reserve_screenshot_activity_award(u1, k, public.ci946_shot_payload(k, '2025-01-15T00:30:00Z', 10));
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 25 then
    raise exception 'ci946: retry must return the re-issued snapshot 25: %', r;
  end if;
  r := public.ci946_finalize(u1, k, public.ci946_xp(10, (r->>'daily_metric_before')::numeric), (r->>'daily_metric_before')::numeric, true);
  if (r->>'xp')::integer <> 750 or r->>'status' <> 'awarded' then raise exception 'ci946: expected 750 EXP: %', r; end if;
  if (select string_agg(exp_amount::text, ',' order by created_at) from public.experience_transactions where user_id = u1) <> '2500,750'
     or (select total_exp from public.user_progress where user_id = u1) <> 3250 then
    raise exception 'ci946: U1 must hold exactly 2500 + 750 EXP';
  end if;
  -- Finalizing the completed booking again (old and new Edge, any EXP): duplicate result, nothing booked twice.
  r := public.ci946_finalize(u1, k, 1000, 0, false);
  if not (r->>'duplicate')::boolean or (r->>'xp')::integer <> 750 then raise exception 'ci946: re-finalize: %', r; end if;
  r := public.ci946_finalize(u1, k, 750, 25, true);
  if not (r->>'duplicate')::boolean then raise exception 'ci946: re-finalize (new Edge): %', r; end if;
  if (select count(*) from public.experience_transactions where user_id = u1) <> 2 then
    raise exception 'ci946: a repeated finalization booked EXP twice';
  end if;
end $$;

-- 4. Garmin reservation of the old Edge (two-argument RPC, before the migration).
do $$
declare
  u2 uuid := 'c9460000-0000-4000-8000-000000000002';
  k uuid;
  k5 uuid;
  r jsonb;
begin
  select request_key into k from public.garmin_activity_award_ledger where user_id = u2 and provider_activity_id = 'ci946-g10';
  select request_key into k5 from public.garmin_activity_award_ledger where user_id = u2 and provider_activity_id = 'ci946-g5';
  -- The old Edge can neither reserve again (22023) nor finalize what it reserved before the migration (MP412).
  begin
    perform public.reserve_garmin_activity_award(u2, 'ci946-g10');
    raise exception 'ci946: old two-argument reservation was accepted';
  exception when sqlstate '22023' then null;
  end;
  perform public.ci946_expect_mp412(format('select public.ci946_finalize(%L, %L, 1000, 0, false)', u2, k));
  -- Even the correct snapshot and EXP are refused until the reservation was re-checked under the booking-mode rules.
  perform public.ci946_expect_mp412(format('select public.ci946_finalize(%L, %L, 750, 25, true)', u2, k));
  -- g5 keeps its snapshot, but it was reserved under the old rules: refused as well.
  perform public.ci946_expect_mp412(format('select public.ci946_finalize(%L, %L, 500, 0, false)', u2, k5));
  perform public.ci946_expect_mp412(format('select public.ci946_finalize(%L, %L, 500, 0, true)', u2, k5));
  -- Automatic path without activation boundary: skipped, nothing changes (ledger stays pending without a mode).
  r := public.reserve_garmin_activity_award(u2, 'ci946-g10', 'automatic');
  if r->>'status' <> 'skipped' or r->>'reason' <> 'before_activation' then raise exception 'ci946: automatic recheck: %', r; end if;
  if (select award_mode from public.garmin_activity_award_ledger where request_key = k) is not null then
    raise exception 'ci946: a skipped automatic recheck stamped a booking mode';
  end if;
  -- Owner confirmation: re-checked under the current rules, current snapshot returned, then booked with 750 EXP.
  r := public.reserve_garmin_activity_award(u2, 'ci946-g10', 'confirmed');
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 25 then raise exception 'ci946: confirmed recheck: %', r; end if;
  if (select award_mode from public.garmin_activity_award_ledger where request_key = k) <> 'confirmed'
     or (select exp_award_mode from public.garmin_activity_imports where user_id = u2 and provider_activity_id = 'ci946-g10') <> 'confirmed' then
    raise exception 'ci946: the re-checked Garmin reservation must carry the confirmed mode';
  end if;
  r := public.ci946_finalize(u2, k, public.ci946_xp(10, 25), 25, true);
  if (r->>'xp')::integer <> 750 then raise exception 'ci946: Garmin booking expected 750 EXP: %', r; end if;
  if (select status from public.garmin_activity_award_ledger where request_key = k) <> 'awarded' then
    raise exception 'ci946: Garmin ledger was not marked awarded';
  end if;
  r := public.reserve_garmin_activity_award(u2, 'ci946-g5', 'confirmed');
  r := public.ci946_finalize(u2, k5, public.ci946_xp(5, (r->>'daily_metric_before')::numeric), (r->>'daily_metric_before')::numeric, true);
  if (r->>'xp')::integer <> 500 then raise exception 'ci946: Garmin g5 expected 500 EXP: %', r; end if;
  -- Repeated reservation and finalization of booked items: no second booking.
  r := public.reserve_garmin_activity_award(u2, 'ci946-g10', 'confirmed');
  if not (r->>'duplicate')::boolean or r->>'status' <> 'awarded' then raise exception 'ci946: Garmin re-reserve: %', r; end if;
  r := public.ci946_finalize(u2, k, 1000, 0, false);
  if not (r->>'duplicate')::boolean then raise exception 'ci946: Garmin re-finalize: %', r; end if;
  if (select string_agg(exp_amount::text, ',' order by created_at) from public.experience_transactions where user_id = u2) <> '2500,750,500' then
    raise exception 'ci946: U2 must hold exactly 2500 + 750 + 500 EXP';
  end if;
end $$;

-- 5. Camera and Nose Counter through their real reservation RPCs (same request key and payload as before the migration).
do $$
declare
  u3 uuid := 'c9460000-0000-4000-8000-000000000003';
  v_at timestamptz := (select at from public.ci946_state where key = 'now');
  r jsonb;
begin
  perform public.ci946_expect_mp412(format($q$select public.finalize_activity_award(%L, %L, 'eligible', 30, 'pose_validated', '1.0.0', '{}'::jsonb)$q$,
    u3, 'c9460000-0000-4000-8000-0000000003a2'));
  perform public.ci946_expect_mp412(format($q$select public.finalize_activity_award(%L, %L, 'eligible', 30, 'user_confirmed', '1.0.0', '{"daily_metric_before":0}'::jsonb)$q$,
    u3, 'c9460000-0000-4000-8000-0000000003a1'));
  r := public.reserve_camera_exercise_award(u3, 'c9460000-0000-4000-8000-0000000003a2',
    public.ci946_camera_payload('c9460000-0000-4000-8000-0000000003a2', v_at));
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 50 then raise exception 'ci946: camera retry: %', r; end if;
  r := public.finalize_activity_award(u3, 'c9460000-0000-4000-8000-0000000003a2', 'eligible', 28, 'pose_validated', '1.0.0',
    jsonb_build_object('daily_metric_before', (r->>'daily_metric_before')::numeric));
  if r->>'status' <> 'awarded' then raise exception 'ci946: camera booking: %', r; end if;
  r := public.reserve_nose_counter_award(u3, 'c9460000-0000-4000-8000-0000000003a1',
    public.ci946_nose_payload('c9460000-0000-4000-8000-0000000003a1', v_at));
  if r->>'status' <> 'pending' or (r->>'daily_metric_before')::numeric <> 54 then raise exception 'ci946: Nose Counter retry: %', r; end if;
  r := public.finalize_activity_award(u3, 'c9460000-0000-4000-8000-0000000003a1', 'eligible', 20, 'user_confirmed', '1.0.0',
    jsonb_build_object('daily_metric_before', (r->>'daily_metric_before')::numeric));
  if r->>'status' <> 'awarded' then raise exception 'ci946: Nose Counter booking: %', r; end if;
  -- New camera session after the migration: Zurich day, the old Edge (no confirmation) still works for it.
  r := public.reserve_camera_exercise_award(u3, 'c9460000-0000-4000-8000-0000000003a3',
    public.ci946_camera_payload('c9460000-0000-4000-8000-0000000003a3', now()));
  if (r->>'daily_metric_before')::numeric <> 64 then raise exception 'ci946: new camera snapshot: %', r; end if;
  r := public.finalize_activity_award(u3, 'c9460000-0000-4000-8000-0000000003a3', 'eligible', 10, 'pose_validated', '1.0.0', '{}'::jsonb);
  if r->>'status' <> 'awarded' then raise exception 'ci946: new camera booking with the old Edge: %', r; end if;
end $$;

-- 6. Manual entries, an unchanged open snapshot (old Edge still works) and a completed booking finalized again.
do $$
declare r jsonb;
begin
  r := public.reserve_activity_award('c9460000-0000-4000-8000-000000000004', 'c9460000-0000-4000-8000-0000000004a1',
    jsonb_build_object('activity_type','Running','activity_date','2025-01-14T23:40:00Z','duration_minutes',20,'distance_km',3,
      'source','manual','source_key','ci946:manual'));
  if not (r->>'duplicate')::boolean or r->>'status' <> 'ineligible' then raise exception 'ci946: manual retry: %', r; end if;
  r := public.reserve_activity_award('c9460000-0000-4000-8000-000000000004', 'c9460000-0000-4000-8000-0000000004a2',
    jsonb_build_object('activity_type','Running','activity_date','2025-01-15T08:00:00Z','duration_minutes',20,'distance_km',3,
      'source','manual','source_key','ci946:manual-2'));
  if r->>'status' <> 'ineligible' then raise exception 'ci946: new manual entry: %', r; end if;
  -- U5: reserved before the migration, snapshot unchanged -> the deployed Edge books it with the same EXP.
  r := public.ci946_finalize('c9460000-0000-4000-8000-000000000005', 'c9460000-0000-4000-8000-0000000005a1', public.ci946_xp(5, 0), 0, false);
  if (r->>'xp')::integer <> 500 then raise exception 'ci946: unchanged snapshot with the old Edge: %', r; end if;
  -- U6: booked before the migration; finalizing again books nothing.
  r := public.ci946_finalize('c9460000-0000-4000-8000-000000000006', 'c9460000-0000-4000-8000-0000000006a1', 1200, 0, false);
  if not (r->>'duplicate')::boolean or (r->>'xp')::integer <> 1200 then raise exception 'ci946: completed booking: %', r; end if;
  if (select count(*) from public.experience_transactions where user_id = 'c9460000-0000-4000-8000-000000000006') <> 1 then
    raise exception 'ci946: completed booking was booked twice';
  end if;
  -- No reservation of the 9.4c.6 users is left open.
  if exists (select 1 from public.activity_award_attempts where user_id::text like 'c9460000-%' and status = 'pending') then
    raise exception 'ci946: an open reservation stayed blocked';
  end if;
end $$;

-- 7. Grants: finalize stays service-role only, the guard runs only as a trigger, the new columns are not client-writable.
do $$ begin
  if has_function_privilege('authenticated', 'public.finalize_activity_award(uuid,uuid,text,integer,text,text,jsonb)', 'EXECUTE')
     or has_function_privilege('anon', 'public.finalize_activity_award(uuid,uuid,text,integer,text,text,jsonb)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.finalize_activity_award(uuid,uuid,text,integer,text,text,jsonb)', 'EXECUTE') then
    raise exception 'ci946: finalize_activity_award grants changed';
  end if;
  if has_function_privilege('authenticated', 'public.activity_award_attempts_finalize_guard()', 'EXECUTE')
     or has_function_privilege('service_role', 'public.activity_award_attempts_finalize_guard()', 'EXECUTE') then
    raise exception 'ci946: the finalization guard function is directly executable';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'activity_award_attempts_finalize_guard' and not tgisinternal and tgenabled = 'O') then
    raise exception 'ci946: the finalization guard trigger is missing or disabled';
  end if;
  if has_column_privilege('authenticated', 'public.activity_award_attempts', 'basis_reissued_at', 'UPDATE')
     or has_column_privilege('authenticated', 'public.activity_award_attempts', 'daily_metric_before', 'UPDATE') then
    raise exception 'ci946: award attempt snapshot columns are client-writable';
  end if;
end $$;

drop function public.ci946_expect_mp412(text);
drop function public.ci946_finalize(uuid, uuid, integer, numeric, boolean);
drop function public.ci946_xp(numeric, numeric);
drop function public.ci946_shot_payload(uuid, timestamptz, numeric);
drop function public.ci946_row(text, timestamptz, numeric);
drop function public.ci946_camera_payload(uuid, timestamptz);
drop function public.ci946_nose_payload(uuid, timestamptz);
drop table public.ci946_state;
drop table public.ci946_snapshot;
