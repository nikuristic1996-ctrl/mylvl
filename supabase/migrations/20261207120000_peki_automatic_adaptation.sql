-- PEKI automatic adaptation: durable audit/idempotency and narrowly scoped atomic state updates.
-- This migration never reads or changes activities, EXP, Garmin, seasons, or profiles.
create table if not exists public.peki_adaptation_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  rule_version text not null,
  trigger text not null check (trigger in ('app_open','activity_saved','workout_feedback','workout_missed','sport_saved','scheduled_review')),
  action text not null check (action in ('hold_for_pain','rest_for_pain','reduce_effort','account_for_sport','redistribute_remaining','progress_long_run','refresh_pace')),
  target_workout_id text not null,
  reason_key text not null,
  confidence text not null check (confidence in ('limited','moderate')),
  before_snapshot jsonb not null check (jsonb_typeof(before_snapshot) = 'object'),
  after_snapshot jsonb not null check (jsonb_typeof(after_snapshot) = 'object'),
  data_basis_keys jsonb not null check (jsonb_typeof(data_basis_keys) = 'array'),
  heuristic_keys jsonb not null check (jsonb_typeof(heuristic_keys) = 'array'),
  evidence_claim_ids text[] not null default '{}',
  before_state jsonb not null check (jsonb_typeof(before_state) = 'object'),
  applied_state_md5 text not null check (applied_state_md5 ~ '^[0-9a-f]{32}$'),
  applied_at timestamptz not null default now(),
  reverted_at timestamptz,
  unique (user_id, idempotency_key)
);
alter table public.peki_adaptation_events enable row level security;
revoke all on public.peki_adaptation_events from public, anon, authenticated;
grant select on public.peki_adaptation_events to authenticated;
grant select, insert, update on public.peki_adaptation_events to service_role;
drop policy if exists peki_adaptation_events_select_own on public.peki_adaptation_events;
create policy peki_adaptation_events_select_own on public.peki_adaptation_events
  for select to authenticated using (auth.uid() = user_id);

-- All ordinary PEKI writes use compare-and-swap to avoid overwriting an automatic
-- server update from another device. This is SECURITY INVOKER and remains RLS-bound.
create or replace function public.peki_save_coach_state(
  p_state jsonb,
  p_expected_state jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_state jsonb;
  v_updated_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_state is null or jsonb_typeof(p_state) is distinct from 'object'
     or p_state->>'schemaVersion' is distinct from '1' then
    raise exception 'invalid PEKI state document' using errcode = '22023';
  end if;

  if p_expected_state is null then
    insert into public.peki_coach_state(user_id, state)
    values (v_user_id, p_state)
    on conflict (user_id) do nothing
    returning state, updated_at into v_state, v_updated_at;
  else
    update public.peki_coach_state
       set state = p_state
     where user_id = v_user_id and state = p_expected_state
     returning state, updated_at into v_state, v_updated_at;
  end if;
  if not found then
    raise exception 'PEKI state changed on another device; reload before saving' using errcode = '40001';
  end if;
  return jsonb_build_object('state', v_state, 'updatedAt', v_updated_at);
end;
$$;
revoke all on function public.peki_save_coach_state(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.peki_save_coach_state(jsonb,jsonb) to authenticated;

-- Only the server Edge Function calls this RPC. It locks the owned plan row,
-- checks the exact version and validates that exactly one eligible future planned
-- workout changed. It never accepts an arbitrary replacement of unrelated state.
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
  if (p_event - array['idempotencyKey','ruleVersion','trigger','action','targetWorkoutId','reasonKey','confidence','before','after','dataBasisKeys','heuristicKeys','evidenceClaimIds','basePlanFingerprint']::text[]) <> '{}'::jsonb
     or not (p_event ?& array['idempotencyKey','ruleVersion','trigger','action','targetWorkoutId','reasonKey','confidence','before','after','dataBasisKeys','heuristicKeys','evidenceClaimIds','basePlanFingerprint'])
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
  if v_current #> '{plan,profile,automaticAdaptationEnabled}' is distinct from 'true'::jsonb
     or p_next_state #> '{plan,profile,automaticAdaptationEnabled}' is distinct from 'true'::jsonb then
    return jsonb_build_object('status','disabled');
  end if;
  if p_next_state->>'schemaVersion' is distinct from v_current->>'schemaVersion'
     or (p_next_state - array['plan']::text[]) is distinct from (v_current - array['plan']::text[])
     or (p_next_state->'plan' - array['weeks','adjustments']::text[]) is distinct from (v_current->'plan' - array['weeks','adjustments']::text[])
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
     or (p_next_state->'plan'->'adjustments' - (v_new_count - 1)) is distinct from (v_current->'plan'->'adjustments')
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
    before_snapshot,after_snapshot,data_basis_keys,heuristic_keys,evidence_claim_ids,before_state,applied_state_md5
  ) values (
    p_user_id,v_key,p_event->>'ruleVersion',p_event->>'trigger',v_action,v_target_id,p_event->>'reasonKey',p_event->>'confidence',
    p_event->'before',p_event->'after',p_event->'dataBasisKeys',p_event->'heuristicKeys',
    array(select jsonb_array_elements_text(p_event->'evidenceClaimIds')),v_current,md5(p_next_state::text)
  ) returning id into v_event_id;

  update public.peki_coach_state set state = p_next_state
   where user_id = p_user_id;
  return jsonb_build_object('status','applied','state',p_next_state,'eventId',v_event_id);
end;
$$;
revoke all on function public.peki_apply_adaptation(uuid,jsonb,timestamptz,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.peki_apply_adaptation(uuid,jsonb,timestamptz,text,jsonb,jsonb) to service_role;

-- Safe rollback is available only if the exact post-apply PEKI state is still current
-- and the target workout remains future/planned. Any intervening edit blocks rollback.
create or replace function public.peki_revert_adaptation(p_user_id uuid, p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_event public.peki_adaptation_events%rowtype;
  v_state jsonb;
  v_target jsonb;
  v_matches integer := 0;
begin
  v_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role'
  );
  if v_role is distinct from 'service_role' then
    raise exception 'server role required' using errcode = '42501';
  end if;
  -- Match the apply/save lock order: plan row first, audit row second.
  select s.state into v_state from public.peki_coach_state s where s.user_id = p_user_id for update;
  if not found then return jsonb_build_object('status','stale'); end if;
  select * into v_event from public.peki_adaptation_events e
   where e.id = p_event_id and e.user_id = p_user_id
   for update;
  if not found or v_event.reverted_at is not null then
    return jsonb_build_object('status','ineligible');
  end if;
  if md5(v_state::text) is distinct from v_event.applied_state_md5 then
    return jsonb_build_object('status','stale');
  end if;
  select x.value into v_target
    from jsonb_array_elements(v_state->'plan'->'weeks') w(value),
         jsonb_array_elements(w.value->'workouts') x(value)
   where x.value->>'id' = v_event.target_workout_id and x.value->>'status' = 'planned'
     and nullif(x.value->>'date','')::date > (now() at time zone 'Europe/Zurich')::date;
  if not found then
    return jsonb_build_object('status','ineligible');
  end if;
  update public.peki_coach_state set state = v_event.before_state where user_id = p_user_id;
  update public.peki_adaptation_events set reverted_at = now() where id = p_event_id and user_id = p_user_id;
  return jsonb_build_object('status','reverted','state',v_event.before_state);
end;
$$;
revoke all on function public.peki_revert_adaptation(uuid,uuid) from public, anon, authenticated;
grant execute on function public.peki_revert_adaptation(uuid,uuid) to service_role;
