-- Phase 9.4c.8: last step before the time-zone migration. Every open reservation was resolved while draining
-- (tests/tools/drain-open-reservations.mjs); now bookings are frozen and the gate evidence must report a safe state.
-- Snapshots of everything the migration must not change are taken here. Synthetic data only.
select public.set_exp_award_maintenance('frozen', 'ci948: open reservations resolved, freeze for the migration');
do $$
declare v_status jsonb := public.exp_award_maintenance_status();
begin
  if v_status->>'state' <> 'frozen' or (v_status->>'open_reservations')::integer <> 0
     or (v_status->>'open_garmin_ledger_reservations')::integer <> 0
     or (v_status->>'other_sessions_writing_booking_tables')::integer <> 0
     or (v_status->>'safe_for_timezone_migration')::boolean is not true
     or (v_status->>'timezone_migration_applied')::boolean then
    raise exception 'ci948: gate evidence must report a safe frozen state: %', v_status;
  end if;
end $$;
-- The 9.4c.4 snapshot is taken again here: draining legitimately booked the open reservations before the migration.
drop table if exists public.ci944_snapshot;
create table public.ci944_snapshot as
select 'tx' as kind, et.id::text as key,
       concat_ws('|', et.user_id, et.activity_id, et.transaction_type, et.exp_amount, et.created_at, et.idempotency_key) as value
  from public.experience_transactions et
union all select 'progress', up.user_id::text, concat_ws('|', up.total_exp, up.current_level) from public.user_progress up
union all select 'season', sp.user_id::text || ':' || sp.season_id::text, concat_ws('|', sp.season_exp, sp.season_level)
  from public.season_progress sp
union all select 'activity', a.id::text, concat_ws('|', a.user_id, a.activity_type, a.activity_date, a.distance_km, a.source)
  from public.activities a
union all select 'attempt', aa.id::text,
       concat_ws('|', aa.user_id, aa.activity_id, aa.request_key, aa.status, aa.metric_amount, aa.daily_metric_before,
         aa.result_xp, aa.counts_toward_cap, aa.season_id, aa.transaction_id)
  from public.activity_award_attempts aa
union all select 'attempt_date', aa.id::text, aa.local_date::text from public.activity_award_attempts aa;
