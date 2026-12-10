-- Phase 6.18: database safety of the automatic PEKI adaptation.
--
-- 1. An adaptation the user undid (reverted_at set) is not applied again to the
--    same workout with the same action in the same plan (plan.createdAt), even
--    under a new idempotency key. Status: 'reverted_by_user'.
-- 2. The caller passes the fingerprint of the training data it analysed
--    (p_event.activityBasis). peki_apply_adaptation recomputes it after locking
--    the plan row and returns 'stale' (reason activity_basis_changed) on any
--    difference.
--
-- Consistency argument for 2: the fingerprint is computed by a statement that
-- runs after the plan row lock is held; under READ COMMITTED that statement sees
-- every activity/Garmin change committed before it. A change committed after it
-- does not read or write peki_coach_state, so the history is equivalent to the
-- adaptation happening first and the change right after it (no read/write cycle,
-- the same outcome SERIALIZABLE would accept); that change then triggers a new
-- evaluation. Writers that do touch the plan (completion, feedback, plan saves)
-- conflict on the plan row lock and the exact-version check. No new locks, so no
-- new waits or deadlocks: the function still waits only for the plan row.
--
-- No table, data, RLS or grant to authenticated/anon changes. The only new
-- privilege is EXECUTE on the hash-only fingerprint function for service_role,
-- the role that already alone may call peki_apply_adaptation.

-- Hash of exactly the rows and columns the peki-adaptive Edge Function reads
-- (supabase/functions/peki-adaptive/handler.ts: ACTIVITY_COLUMNS and
-- GARMIN_TIMELINE_COLUMNS, from p_since). Changes outside the window or to other
-- columns do not affect it. Returns only a hash, never training data.
create or replace function public.peki_activity_basis_fingerprint(p_user_id uuid, p_since timestamptz)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_activities text;
  v_imports text;
begin
  v_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role'
  );
  if v_role is distinct from 'service_role' then
    raise exception 'server role required' using errcode = '42501';
  end if;
  if p_user_id is null or p_since is null then
    raise exception 'invalid fingerprint request' using errcode = '22023';
  end if;
  select coalesce(string_agg(jsonb_build_array(a.id, a.activity_type, a.activity_date, a.duration_minutes, a.distance_km,
                                               a.source, a.source_key, a.validation_status, a.metadata)::text, '|' order by a.id), '')
    into v_activities
    from public.activities a
   where a.user_id = p_user_id and a.activity_date >= p_since;
  select coalesce(string_agg(jsonb_build_array(g.provider_activity_id, g.activity_type, g.started_at, g.duration_seconds,
                                               g.elapsed_duration_seconds, g.moving_duration_seconds, g.distance_meters,
                                               g.average_heart_rate_bpm, g.maximum_heart_rate_bpm, g.calories_kcal,
                                               g.elevation_gain_meters, g.average_cadence_steps_per_minute, g.data_quality,
                                               g.linked_activity_id, g.exp_award_status, g.exp_award_reason,
                                               g.possible_duplicate_count)::text, '|' order by g.provider_activity_id), '')
    into v_imports
    from public.garmin_activity_imports g
   where g.user_id = p_user_id and g.started_at >= p_since;
  return 'v1:' || encode(sha256(convert_to(v_activities || '#' || v_imports, 'UTF8')), 'hex');
end;
$$;
revoke all on function public.peki_activity_basis_fingerprint(uuid,timestamptz) from public, anon, authenticated;
grant execute on function public.peki_activity_basis_fingerprint(uuid,timestamptz) to service_role;

create or replace function public.peki_apply_adaptation(
  p_user_id uuid,
  p_expected_state jsonb,
  p_expected_updated_at timestamptz,
  p_idempotency_key text,
  p_next_state jsonb,
  p_event jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_current jsonb;
  v_updated_at timestamptz;
  v_old_week jsonb;
  v_new_week jsonb;
  v_old_workout jsonb;
  v_new_workout jsonb;
  v_week jsonb;
  v_new_week_iter jsonb;
  v_workout jsonb;
  v_new_workout_iter jsonb;
  v_ord bigint;
  v_target_week_ord bigint;
  v_target_count integer := 0;
  v_old_count integer;
  v_new_count integer;
  v_action text;
  v_target_id text;
  v_key text;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
  v_event_date date;
  v_before_km numeric;
  v_after_km numeric;
  v_before_minutes numeric;
  v_after_minutes numeric;
  v_delta_km numeric;
  v_status text;
  v_event_id uuid;
  v_adjustments jsonb;
  v_result jsonb;
  v_basis_since timestamptz;
  v_basis_fingerprint text;
begin
  v_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role'
  );
  if v_role is distinct from 'service_role' then
    raise exception 'server role required' using errcode = '42501';
  end if;
  if p_user_id is null or p_expected_state is null or p_expected_updated_at is null
     or p_next_state is null or jsonb_typeof(p_event) is distinct from 'object'
     or coalesce(length(p_idempotency_key),0) < 32 or length(p_idempotency_key) > 240
     or p_event->>'idempotencyKey' is distinct from p_idempotency_key then
    raise exception 'invalid adaptation request' using errcode = '22023';
  end if;
  if (p_event - array['idempotencyKey','ruleVersion','trigger','action','targetWorkoutId','reasonKey','confidence','before','after','dataBasisKeys','heuristicKeys','evidenceClaimIds','basePlanFingerprint','activityBasis']::text[]) <> '{}'::jsonb
     or not (p_event ?& array['idempotencyKey','ruleVersion','trigger','action','targetWorkoutId','reasonKey','confidence','before','after','dataBasisKeys','heuristicKeys','evidenceClaimIds','basePlanFingerprint','activityBasis'])
     or p_event->>'trigger' not in ('app_open','activity_saved','workout_feedback','workout_missed','sport_saved','scheduled_review')
     or p_event->>'action' not in ('hold_for_pain','rest_for_pain','reduce_effort','account_for_sport','redistribute_remaining','progress_long_run','refresh_pace')
     or p_event->>'confidence' not in ('limited','moderate')
     or jsonb_typeof(p_event->'before') is distinct from 'object'
     or jsonb_typeof(p_event->'after') is distinct from 'object'
     or jsonb_typeof(p_event->'dataBasisKeys') is distinct from 'array'
     or jsonb_typeof(p_event->'heuristicKeys') is distinct from 'array'
     or jsonb_typeof(p_event->'evidenceClaimIds') is distinct from 'array'
     or jsonb_array_length(p_event->'dataBasisKeys') > 12
     or jsonb_array_length(p_event->'heuristicKeys') > 12
     or jsonb_array_length(p_event->'evidenceClaimIds') > 12
     or coalesce(length(p_event->>'targetWorkoutId'),0) < 1
     or length(p_event->>'targetWorkoutId') > 180
     or length(p_event->>'ruleVersion') > 40 or length(p_event->>'reasonKey') > 240
     or length(p_event->>'basePlanFingerprint') > 128
     or octet_length(p_event::text) > 12000 then
    raise exception 'unsupported adaptation event' using errcode = '22023';
  end if;
  -- Phase 6.18: the caller states which training data it analysed. Fingerprint and
  -- window start are mandatory, so an older caller without them is refused outright.
  if jsonb_typeof(p_event->'activityBasis') is distinct from 'object'
     or ((p_event->'activityBasis') - array['since','fingerprint']::text[]) <> '{}'::jsonb
     or jsonb_typeof(p_event->'activityBasis'->'since') is distinct from 'string'
     or jsonb_typeof(p_event->'activityBasis'->'fingerprint') is distinct from 'string'
     or length(p_event->'activityBasis'->>'fingerprint') not between 8 and 80
     or length(p_event->'activityBasis'->>'since') > 40 then
    raise exception 'unsupported adaptation event' using errcode = '22023';
  end if;
  begin
    v_basis_since := (p_event->'activityBasis'->>'since')::timestamptz;
  exception when others then
    raise exception 'unsupported adaptation event' using errcode = '22023';
  end;
  if v_basis_since < now() - interval '120 days' or v_basis_since > now() then
    raise exception 'unsupported adaptation event' using errcode = '22023';
  end if;

  select e.id into v_event_id
    from public.peki_adaptation_events e
   where e.user_id = p_user_id and e.idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('status','duplicate','eventId',v_event_id);
  end if;

  select s.state, s.updated_at into v_current, v_updated_at
    from public.peki_coach_state s
   where s.user_id = p_user_id
   for update;
  if not found then
    return jsonb_build_object('status','stale');
  end if;
  select e.id into v_event_id from public.peki_adaptation_events e
   where e.user_id = p_user_id and e.idempotency_key = p_idempotency_key;
  if found then return jsonb_build_object('status','duplicate','eventId',v_event_id); end if;
  if v_current is distinct from p_expected_state or v_updated_at is distinct from p_expected_updated_at then
    return jsonb_build_object('status','stale');
  end if;
  -- Phase 6.18: verify the training data basis inside this transaction, after the
  -- plan row lock. Every change committed before this statement is visible here
  -- (READ COMMITTED takes a new snapshot per statement); a change committed later
  -- did not read this plan and is ordered after the adaptation (see migration header).
  v_basis_fingerprint := public.peki_activity_basis_fingerprint(p_user_id, v_basis_since);
  if v_basis_fingerprint is distinct from p_event->'activityBasis'->>'fingerprint' then
    return jsonb_build_object('status','stale','reason','activity_basis_changed');
  end if;
  if v_current #> '{plan,profile,automaticAdaptationEnabled}' is distinct from 'true'::jsonb
     or p_next_state #> '{plan,profile,automaticAdaptationEnabled}' is distinct from 'true'::jsonb then
    return jsonb_build_object('status','disabled');
  end if;
  if p_next_state->>'schemaVersion' is distinct from v_current->>'schemaVersion'
     or (p_next_state - array['plan']::text[]) is distinct from (v_current - array['plan']::text[])
     or ((p_next_state->'plan') - array['weeks','adjustments']::text[]) is distinct from ((v_current->'plan') - array['weeks','adjustments']::text[])
     or jsonb_typeof(v_current->'plan'->'weeks') is distinct from 'array'
     or jsonb_typeof(p_next_state->'plan'->'weeks') is distinct from 'array'
     or jsonb_array_length(v_current->'plan'->'weeks') <> jsonb_array_length(p_next_state->'plan'->'weeks') then
    raise exception 'unrelated PEKI state changes are not allowed' using errcode = '22023';
  end if;

  v_action := p_event->>'action';
  v_target_id := p_event->>'targetWorkoutId';
  v_key := p_event->>'idempotencyKey';
  v_event_date := nullif(v_current #>> '{plan,profile,eventDate}','')::date;
  if exists (
    select 1 from public.peki_adaptation_events e
     where e.user_id = p_user_id and e.target_workout_id = v_target_id
       and e.action = v_action and e.reverted_at is null
       and e.applied_at > now() - interval '14 days'
  ) then
    return jsonb_build_object('status','cooldown');
  end if;
  -- Phase 6.18: an adaptation the user explicitly undid is never re-applied to the
  -- same workout with the same action within the same plan, whatever its key.
  -- Other actions, other workouts and a newly confirmed plan stay possible.
  if exists (
    select 1 from public.peki_adaptation_events e
     where e.user_id = p_user_id and e.target_workout_id = v_target_id
       and e.action = v_action and e.reverted_at is not null
       and (e.before_state #>> '{plan,createdAt}') is not distinct from (v_current #>> '{plan,createdAt}')
  ) then
    return jsonb_build_object('status','reverted_by_user');
  end if;

  for v_week, v_ord in
    select x.value, x.ordinality from jsonb_array_elements(v_current->'plan'->'weeks') with ordinality as x(value,ordinality)
  loop
    select y.value into v_new_week_iter from jsonb_array_elements(p_next_state->'plan'->'weeks') with ordinality as y(value,ordinality) where y.ordinality = v_ord;
    if (v_week - array['workouts','plannedKm']::text[]) is distinct from (v_new_week_iter - array['workouts','plannedKm']::text[])
       or jsonb_array_length(v_week->'workouts') <> jsonb_array_length(v_new_week_iter->'workouts') then
      raise exception 'training weeks or phases cannot be replaced' using errcode = '22023';
    end if;
    for v_workout in select z.value from jsonb_array_elements(v_week->'workouts') as z(value)
    loop
      select z.value into v_new_workout_iter
        from jsonb_array_elements(v_new_week_iter->'workouts') as z(value)
       where z.value->>'id' = v_workout->>'id';
      if not found then
        raise exception 'workout identity cannot change' using errcode = '22023';
      end if;
      if v_workout->>'id' = v_target_id then
        v_target_count := v_target_count + 1;
        v_target_week_ord := v_ord;
        v_old_week := v_week;
        v_new_week := v_new_week_iter;
        v_old_workout := v_workout;
        v_new_workout := v_new_workout_iter;
      elsif v_workout is distinct from v_new_workout_iter then
        raise exception 'only the selected workout may change' using errcode = '22023';
      end if;
    end loop;
  end loop;
  if v_target_count <> 1 then
    raise exception 'target workout is missing or ambiguous' using errcode = '22023';
  end if;
  if v_old_workout->>'status' is distinct from 'planned'
     or nullif(v_old_workout->>'date','')::date <= v_today
     or v_old_week->>'phase' in ('taper','race')
     or (v_event_date is not null and nullif(v_new_workout->>'date','')::date >= v_event_date) then
    return jsonb_build_object('status','ineligible');
  end if;
  if (v_old_workout - array['date','distanceKm','durationMinutes','runWalkIntervals','effort','paceSecondsPerKm']::text[])
     is distinct from
     (v_new_workout - array['date','distanceKm','durationMinutes','runWalkIntervals','effort','paceSecondsPerKm']::text[]) then
    raise exception 'workout status, feedback, links and identity are immutable to adaptations' using errcode = '22023';
  end if;
  if (p_event->'before'->>'date') is distinct from v_old_workout->>'date'
     or (p_event->'before'->>'distanceKm')::numeric is distinct from (v_old_workout->>'distanceKm')::numeric
     or p_event->'before'->>'effort' is distinct from v_old_workout->>'effort'
     or (p_event->'before'->>'durationMinutes') is distinct from v_old_workout->>'durationMinutes'
     or (p_event->'after'->>'date') is distinct from v_new_workout->>'date'
     or (p_event->'after'->>'distanceKm')::numeric is distinct from (v_new_workout->>'distanceKm')::numeric
     or p_event->'after'->>'effort' is distinct from v_new_workout->>'effort'
     or (p_event->'after'->>'durationMinutes') is distinct from v_new_workout->>'durationMinutes'
     or (p_event->'before'->>'runWalkIntervals') is distinct from v_old_workout->>'runWalkIntervals'
     or (p_event->'after'->>'runWalkIntervals') is distinct from v_new_workout->>'runWalkIntervals'
     or (v_old_workout->>'runWalkIntervals') is distinct from (v_new_workout->>'runWalkIntervals')
     or (p_event->'before'->'paceSecondsPerKm') is distinct from (v_old_workout->'paceSecondsPerKm')
     or (v_action <> 'refresh_pace' and (v_old_workout->'paceSecondsPerKm') is distinct from (v_new_workout->'paceSecondsPerKm')) then
    raise exception 'event snapshots do not match the stored workout change' using errcode = '22023';
  end if;
  v_before_km := coalesce((v_old_workout->>'distanceKm')::numeric,0);
  v_after_km := coalesce((v_new_workout->>'distanceKm')::numeric,0);
  v_before_minutes := coalesce((v_old_workout->>'durationMinutes')::numeric,0);
  v_after_minutes := coalesce((v_new_workout->>'durationMinutes')::numeric,0);
  v_delta_km := v_after_km - v_before_km;
  if v_after_km < 0 or v_after_km > 100 or v_after_minutes < 0 or v_after_minutes > 600 then
    raise exception 'workout load is outside supported bounds' using errcode = '22023';
  end if;
  if v_action in ('hold_for_pain','rest_for_pain','reduce_effort','account_for_sport','progress_long_run','refresh_pace')
     and v_new_workout->>'date' is distinct from v_old_workout->>'date' then
    return jsonb_build_object('status','ineligible');
  end if;
  if v_action in ('hold_for_pain','reduce_effort') and v_new_workout->>'effort' not ilike '%easy%' and v_new_workout->>'effort' not ilike '%rest%' then
    return jsonb_build_object('status','ineligible');
  end if;
  if v_action = 'progress_long_run' and v_new_workout->>'effort' is distinct from v_old_workout->>'effort' then
    return jsonb_build_object('status','ineligible');
  end if;
  if v_action = 'progress_long_run' then
    if v_old_workout->>'kind' is distinct from 'long'
       or v_old_week->>'phase' not in ('base','build')
       or v_event_date is not null and v_event_date <= v_today + 28
       or v_delta_km < 0 or v_delta_km > 0.5
       or (v_before_km = 0 and (v_before_minutes <= 0 or v_after_minutes <= v_before_minutes or v_after_minutes - v_before_minutes > 5))
       or (v_before_km > 0 and (v_delta_km <= 0 or v_delta_km / v_before_km > 0.03 or v_after_minutes < v_before_minutes)) then
      return jsonb_build_object('status','ineligible');
    end if;
  elsif v_action in ('hold_for_pain','reduce_effort') then
    if v_delta_km > 0 or v_after_minutes > v_before_minutes
       or (v_before_km = 0 and v_before_minutes > 0 and v_after_minutes = 0)
       or (v_before_km > 0 and v_after_km < v_before_km * 0.8)
       or (v_before_km = 0 and v_before_minutes > 0 and v_after_minutes < v_before_minutes * 0.8) then
      return jsonb_build_object('status','ineligible');
    end if;
  elsif v_action = 'rest_for_pain' then
    if v_after_km <> 0 or v_after_minutes <> 0 or v_new_workout->>'effort' not ilike '%rest%' then
      return jsonb_build_object('status','ineligible');
    end if;
  elsif v_action = 'account_for_sport' then
    if v_delta_km <> 0 or v_after_minutes <> v_before_minutes or v_new_workout->>'date' is distinct from v_old_workout->>'date'
       or v_new_workout->>'effort' not ilike '%easy%' then
      return jsonb_build_object('status','ineligible');
    end if;
  elsif v_action = 'redistribute_remaining' then
    if v_old_workout->>'kind' is distinct from 'easy'
       or v_new_workout->>'effort' is distinct from v_old_workout->>'effort'
       or v_delta_km <> 0 or v_after_minutes <> v_before_minutes
       or date_trunc('week', nullif(v_new_workout->>'date','')::date) is distinct from date_trunc('week', nullif(v_old_workout->>'date','')::date) then
      return jsonb_build_object('status','ineligible');
    end if;
    if exists (
      select 1
        from jsonb_array_elements(p_next_state->'plan'->'weeks') w(value),
             jsonb_array_elements(w.value->'workouts') x(value)
       where x.value->>'id' <> v_target_id
         and x.value->>'date' = v_new_workout->>'date'
         and x.value->>'status' = 'planned'
    ) then
      return jsonb_build_object('status','ineligible');
    end if;
  elsif v_action = 'refresh_pace' then
    if v_old_workout->>'kind' is distinct from 'quality'
       or v_new_workout->>'effort' is distinct from v_old_workout->>'effort'
       or v_delta_km <> 0 or v_after_minutes <> v_before_minutes
       or v_new_workout->>'date' is distinct from v_old_workout->>'date'
       or jsonb_typeof(v_new_workout->'paceSecondsPerKm') is distinct from 'object'
       or (v_new_workout->'paceSecondsPerKm'->>'min')::numeric < 120
       or (v_new_workout->'paceSecondsPerKm'->>'max')::numeric > 1800
       or (v_new_workout->'paceSecondsPerKm'->>'min')::numeric > (v_new_workout->'paceSecondsPerKm'->>'max')::numeric then
      return jsonb_build_object('status','ineligible');
    end if;
  end if;

  if v_action = 'progress_long_run' and exists (
    select 1 from public.peki_adaptation_events e
     where e.user_id = p_user_id and e.target_workout_id = v_target_id
       and e.action = 'progress_long_run' and e.reverted_at is null
       and e.applied_at > now() - interval '14 days'
  ) then
    return jsonb_build_object('status','cooldown');
  end if;

  v_old_count := jsonb_array_length(v_current->'plan'->'adjustments');
  v_new_count := jsonb_array_length(p_next_state->'plan'->'adjustments');
  if v_new_count <> v_old_count + 1
     or ((p_next_state->'plan'->'adjustments') - (v_new_count - 1)) is distinct from (v_current->'plan'->'adjustments')
     or p_next_state->'plan'->'adjustments'->(v_new_count - 1)->>'id' is distinct from v_key then
    raise exception 'exactly one audit entry must be appended' using errcode = '22023';
  end if;
  if ((v_new_week->>'plannedKm')::numeric - (v_old_week->>'plannedKm')::numeric) is distinct from v_delta_km
     and v_target_week_ord is not null then
    raise exception 'weekly distance summary must match the selected workout' using errcode = '22023';
  end if;
  for v_ord in 1..jsonb_array_length(v_current->'plan'->'weeks') loop
    select x.value into v_week from jsonb_array_elements(v_current->'plan'->'weeks') with ordinality x(value,ordinality) where x.ordinality = v_ord;
    select x.value into v_new_week_iter from jsonb_array_elements(p_next_state->'plan'->'weeks') with ordinality x(value,ordinality) where x.ordinality = v_ord;
    if v_ord <> v_target_week_ord and (v_week->>'plannedKm') is distinct from (v_new_week_iter->>'plannedKm') then
      raise exception 'unrelated weekly summaries cannot change' using errcode = '22023';
    end if;
  end loop;

  insert into public.peki_adaptation_events(
    user_id,idempotency_key,rule_version,trigger,action,target_workout_id,reason_key,confidence,
    before_snapshot,after_snapshot,data_basis_keys,heuristic_keys,evidence_claim_ids,before_state,applied_state
  ) values (
    p_user_id,v_key,p_event->>'ruleVersion',p_event->>'trigger',v_action,v_target_id,p_event->>'reasonKey',p_event->>'confidence',
    p_event->'before',p_event->'after',p_event->'dataBasisKeys',p_event->'heuristicKeys',
    array(select jsonb_array_elements_text(p_event->'evidenceClaimIds')),v_current,p_next_state
  ) returning id into v_event_id;

  update public.peki_coach_state set state = p_next_state
   where user_id = p_user_id;
  return jsonb_build_object('status','applied','state',p_next_state,'eventId',v_event_id);
end;
$$;
revoke all on function public.peki_apply_adaptation(uuid,jsonb,timestamptz,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.peki_apply_adaptation(uuid,jsonb,timestamptz,text,jsonb,jsonb) to service_role;
