-- Phase 9.4c.8: after the time-zone migration (supabase/proposals/garmin_exp_awards_9_4c2.sql, applied twice) inside the
-- frozen maintenance phase. Checks the state is still frozen (no automatic release), nothing booked before the migration
-- changed, then releases bookings and books on the Zurich day. Synthetic data only.
select set_config('request.jwt.claim.role','service_role',false);

-- 1. Still frozen, migration applied, nothing that was booked changed (EXP transactions, totals, levels, seasons,
--    activities and finalized attempts; only local_date may move to the Zurich day, the original is kept).
do $$
declare
  v_status jsonb := public.exp_award_maintenance_status();
  v_diff integer;
begin
  if v_status->>'state' <> 'frozen' or (v_status->>'timezone_migration_applied')::boolean is not true
     or (v_status->>'open_reservations')::integer <> 0 then
    raise exception 'ci948: after the migration bookings must still be frozen: %', v_status;
  end if;
  if exists (select 1 from public.profiles where timezone <> 'Europe/Zurich') then raise exception 'ci948: time zone'; end if;
  select count(*) into v_diff from (
    (select kind, key, value from public.ci944_snapshot where kind <> 'attempt_date'
     except
     select * from (
       select 'tx', et.id::text, concat_ws('|', et.user_id, et.activity_id, et.transaction_type, et.exp_amount, et.created_at, et.idempotency_key)
         from public.experience_transactions et
       union all select 'progress', up.user_id::text, concat_ws('|', up.total_exp, up.current_level) from public.user_progress up
       union all select 'season', sp.user_id::text || ':' || sp.season_id::text, concat_ws('|', sp.season_exp, sp.season_level) from public.season_progress sp
       union all select 'activity', a.id::text, concat_ws('|', a.user_id, a.activity_type, a.activity_date, a.distance_km, a.source) from public.activities a
       union all select 'attempt', aa.id::text, concat_ws('|', aa.user_id, aa.activity_id, aa.request_key, aa.status, aa.metric_amount,
         aa.daily_metric_before, aa.result_xp, aa.counts_toward_cap, aa.season_id, aa.transaction_id) from public.activity_award_attempts aa) now_state)
    union all
    (select 'attempt_date', aa.id::text, coalesce(aa.local_date_recorded, aa.local_date)::text from public.activity_award_attempts aa
     except select kind, key, value from public.ci944_snapshot where kind = 'attempt_date')
  ) changed;
  if v_diff <> 0 then raise exception 'ci948: % booked rows changed during the migration', v_diff; end if;
  if (select count(*) from public.ci944_snapshot where kind = 'tx') <> (select count(*) from public.experience_transactions) then
    raise exception 'ci948: EXP transactions were added or removed by the migration';
  end if;
  -- Frozen until the owner releases it: a new reservation is still refused.
  perform public.ci948_expect(format('select public.ci948_shot(%L, %L, %L, 10)', 'c9480000-0000-4000-8000-000000000002',
    'c9480000-0000-4000-8000-0000000002a1', '2025-01-15T00:30:00Z'), 'MP503');
end $$;

-- 2. Release (gate G5). The bookings after the release follow in garmin-exp-9-4c8-post-release.sql (after the 9.4c.4 and
--    9.4c.2 assertions, which compare the whole EXP state with the state before the migration).
select public.set_exp_award_maintenance('open', 'ci948: migration and Edge Functions verified');
