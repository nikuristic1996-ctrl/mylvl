-- Phase 9.4c.10: the Codex reproduction (user H, garmin-exp-9-4c10-calendar.sql) after the drain: it was held while
-- draining (MP412) and the time-zone migration refused to run (CI step). It stays blocked until an authorized handling.
-- Here the documented Product-Owner option "abort the maintenance phase and book the reservation on the calendar it was
-- made with" is exercised explicitly; the historical EXP booking stays unchanged. Ends in state 'draining' with no open
-- reservation (garmin-exp-9-4c8-pre-migration.sql freezes again). Synthetic data only.
select set_config('request.jwt.claim.role','service_role',false);
do $$
declare
  uh uuid := public.ci94a_user(1);
  v_status jsonb := public.exp_award_maintenance_status();
  v_attempt record;
  r jsonb;
begin
  -- Before the handling: frozen, the only open reservation is H, reported as calendar_shift_review, not safe.
  if v_status->>'state' <> 'frozen' or (v_status->>'open_reservations')::integer <> 1
     or v_status->'open_reservations_by_handling' <> '[{"source":"garmin","handling":"calendar_shift_review","count":1}]'::jsonb
     or (v_status->>'safe_for_timezone_migration')::boolean or (v_status->>'timezone_migration_applied')::boolean then
    raise exception 'ci94a: H must block the migration: %', v_status;
  end if;
  select aa.*, to_jsonb(a) as activity into v_attempt
    from public.activity_award_attempts aa join public.activities a on a.id = aa.activity_id
   where aa.user_id = uh and aa.status = 'pending';
  if v_attempt.daily_metric_before <> 0 or not public.exp_award_attempt_calendar_shifted(v_attempt.id) then
    raise exception 'ci94a: H changed before the handling';
  end if;

  -- Authorized handling (explicit owner decision, never automatic): abort the maintenance phase, book on the
  -- reservation-time calendar (UTC: snapshot 0 -> 1'000 EXP), restart the maintenance phase.
  perform public.set_exp_award_maintenance('open', 'ci94a: PO decision - book H on its reservation calendar');
  r := public.ci948_book(uh, jsonb_build_object('status', 'pending', 'request_key', v_attempt.request_key,
    'daily_metric_before', v_attempt.daily_metric_before, 'activity', v_attempt.activity));
  if r->>'status' <> 'awarded' or (r->>'xp')::integer <> 1000 then raise exception 'ci94a: H booking %', r; end if;
  if (select array_agg(exp_amount order by exp_amount) from public.experience_transactions where user_id = uh)
       <> array[1000, 2500]
     or (select total_exp from public.user_progress where user_id = uh) <> 3500
     or (select status from public.garmin_activity_award_ledger where user_id = uh) <> 'awarded' then
    raise exception 'ci94a: H after the handling';
  end if;
  perform public.set_exp_award_maintenance('draining', 'ci94a: restart the maintenance phase');
  if (public.exp_award_maintenance_status()->>'open_reservations')::integer <> 0 then
    raise exception 'ci94a: open reservations remain';
  end if;
end $$;
drop function public.ci94a_user(integer);
