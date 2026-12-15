-- Phase 9.4c.4 race result: both runs booked once, each saw the legacy 20 km and exactly one of them the other's 8 km.
do $$
declare u uuid := 'c9440000-0000-4000-8000-000000000002';
begin
  if (select array_agg(aa.daily_metric_before order by aa.daily_metric_before) from public.activity_award_attempts aa
        join public.garmin_activity_award_ledger l on l.activity_id = aa.activity_id
       where l.user_id = u and l.provider_activity_id in ('ci944-race-a','ci944-race-b')) <> array[20, 28]::numeric[] then
    raise exception 'ci944 race: parallel bookings did not serialize on the Zurich day';
  end if;
  -- 20 km legacy: first 8 km at full rate (800), second 2 km full + 6 km half (500).
  if (select sum(et.exp_amount) from public.experience_transactions et join public.garmin_activity_award_ledger l on l.activity_id = et.activity_id
       where l.user_id = u and l.provider_activity_id in ('ci944-race-a','ci944-race-b')) <> 1300
     or (select count(*) from public.experience_transactions et join public.garmin_activity_award_ledger l on l.activity_id = et.activity_id
       where l.user_id = u and l.provider_activity_id in ('ci944-race-a','ci944-race-b')) <> 2 then
    raise exception 'ci944 race: unexpected EXP after parallel bookings';
  end if;
end $$;
drop function if exists public.ci944_shot(uuid, uuid, timestamptz, numeric, boolean);
drop function if exists public.ci944_finalize(uuid, jsonb, uuid);
drop function if exists public.ci944_row(text, timestamptz, numeric);
drop function if exists public.ci944_sync(uuid, jsonb);
drop table if exists public.ci944_snapshot;
