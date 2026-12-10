-- Phase 6.18: database safety of the automatic PEKI adaptation.
--
-- 1. Undo protection. An adaptation the user undid (reverted_at set) is not applied
--    again to the same workout with the same action in the same plan, under any
--    idempotency key. Status: 'reverted_by_user'. Plan identity is the immutable
--    plan.planId of new plans; plans saved before planId existed keep their
--    createdAt as identity (prefixed, so it never equals a planId). No stored plan
--    is changed or re-created.
--    The trigger peki_guard_plan_identity makes the identity fields (planId,
--    createdAt) immutable at the table itself, so every write path is covered: the
--    save RPC, direct UPDATE/upsert under RLS, the completion RPC and the server's
--    apply/revert. They change only in an explicit plan replacement: the previous
--    plan is archived unchanged at the end of the history, the rest of the history
--    is unchanged, the new plan has a different identity and starts fresh (no
--    adjustments, every workout planned without feedback or link). A normal edit
--    can never pass as a new plan, and the undo protection cannot be escaped by
--    editing planId or createdAt.
--
-- 2. Activity basis bound to the analysed data. The peki-adaptive Edge Function
--    reads activities and Garmin imports only through peki_read_activity_basis.
--    That function returns the rows AND the SHA-256 fingerprint of exactly those
--    rows, computed in one statement, i.e. from one database snapshot. The Edge
--    Function analyses these rows and sends the fingerprint with the adaptation.
--    peki_apply_adaptation recomputes the fingerprint with the same function after
--    it has locked the plan row, and answers 'stale' on any difference.
--
--    What this guarantees: an adaptation is written only if the training data
--    visible to the apply statement is identical, value by value in every column
--    that is read, to the data the decision was computed from. The fingerprint
--    identifies content, not time, so A -> B -> A cannot pass with an analysis of
--    B: the analysed rows are B, their fingerprint is B's, the database holds A.
--    If the data really is B again when apply runs (B -> C -> B), the analysed
--    data equals the current data, so the decision is still made on current data.
--
--    What it does not do: it takes no lock on activities or Garmin imports. A
--    change committed after the apply statement took its snapshot (or still
--    uncommitted then) is not seen. Such a change neither reads nor writes
--    peki_coach_state, so the result equals running the adaptation first and the
--    change immediately after it; the app evaluates again after an activity is
--    saved. Writers that touch the plan conflict on the plan row lock and the
--    exact-version check. Because no new lock is taken, Garmin sync, EXP awards and
--    activity saves never wait for PEKI, and no new deadlock is possible.
--
-- 3. Same data set for analysis and check: filter (user, date >= since), order and
--    columns are defined once, in peki_read_activity_basis. At most 1001 rows per
--    table (in the deterministic order) reach the JSON aggregation; more than 1000
--    rows in the window is an explicit error, never a silently cut history.
--
-- Privileges: peki_read_activity_basis is SECURITY INVOKER (row level security
-- decides what a caller sees, as for the Edge Function's previous direct SELECTs)
-- and EXECUTE is granted to authenticated only; it additionally refuses a
-- p_user_id other than the caller's own. The identity guard is a trigger function
-- without EXECUTE grants. No table, RLS policy, data or other grant changes. All
-- functions are owned by postgres.

create or replace function public.peki_read_activity_basis(p_user_id uuid, p_since timestamptz)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
set timezone = 'UTC'
as $$
declare
  v_activity_count bigint;
  v_import_count bigint;
  v_activities jsonb;
  v_imports jsonb;
begin
  if p_user_id is null or p_since is null then
    raise exception 'invalid activity basis request' using errcode = '22023';
  end if;
  if current_user in ('anon', 'authenticated') and auth.uid() is distinct from p_user_id then
    raise exception 'activity basis is only available for the signed-in user' using errcode = '42501';
  end if;
  if p_since < now() - interval '120 days' or p_since > now() then
    raise exception 'invalid activity basis window' using errcode = '22023';
  end if;
  -- One statement, one snapshot: both tables and the fingerprint describe the same state.
  -- At most 1001 rows per table reach the aggregation (deterministic order: the keys are
  -- unique per user); the 1001st only proves that the limit is exceeded.
  -- Columns: ACTIVITY_COLUMNS and GARMIN_TIMELINE_COLUMNS of the Edge Function.
  select a.n, a.rows, g.n, g.rows
    into v_activity_count, v_activities, v_import_count, v_imports
    from (select count(*) as n,
                 coalesce(jsonb_agg(jsonb_build_object(
                   'id', x.id, 'activity_type', x.activity_type, 'activity_date', x.activity_date,
                   'duration_minutes', x.duration_minutes, 'distance_km', x.distance_km, 'source', x.source,
                   'source_key', x.source_key, 'validation_status', x.validation_status, 'metadata', x.metadata)
                   order by x.activity_date desc, x.id), '[]'::jsonb) as rows
            from (select b.id, b.activity_type, b.activity_date, b.duration_minutes, b.distance_km, b.source,
                         b.source_key, b.validation_status, b.metadata
                    from public.activities b
                   where b.user_id = p_user_id and b.activity_date >= p_since
                   order by b.activity_date desc, b.id
                   limit 1001) x) a,
         (select count(*) as n,
                 coalesce(jsonb_agg(jsonb_build_object(
                   'provider_activity_id', y.provider_activity_id, 'activity_type', y.activity_type, 'started_at', y.started_at,
                   'duration_seconds', y.duration_seconds, 'elapsed_duration_seconds', y.elapsed_duration_seconds,
                   'moving_duration_seconds', y.moving_duration_seconds, 'distance_meters', y.distance_meters,
                   'average_heart_rate_bpm', y.average_heart_rate_bpm, 'maximum_heart_rate_bpm', y.maximum_heart_rate_bpm,
                   'calories_kcal', y.calories_kcal, 'elevation_gain_meters', y.elevation_gain_meters,
                   'average_cadence_steps_per_minute', y.average_cadence_steps_per_minute, 'data_quality', y.data_quality,
                   'linked_activity_id', y.linked_activity_id, 'exp_award_status', y.exp_award_status,
                   'exp_award_reason', y.exp_award_reason, 'possible_duplicate_count', y.possible_duplicate_count)
                   order by y.started_at desc, y.provider_activity_id), '[]'::jsonb) as rows
            from (select c.provider_activity_id, c.activity_type, c.started_at, c.duration_seconds,
                         c.elapsed_duration_seconds, c.moving_duration_seconds, c.distance_meters,
                         c.average_heart_rate_bpm, c.maximum_heart_rate_bpm, c.calories_kcal, c.elevation_gain_meters,
                         c.average_cadence_steps_per_minute, c.data_quality, c.linked_activity_id, c.exp_award_status,
                         c.exp_award_reason, c.possible_duplicate_count
                    from public.garmin_activity_imports c
                   where c.user_id = p_user_id and c.started_at >= p_since
                   order by c.started_at desc, c.provider_activity_id
                   limit 1001) y) g;
  if v_activity_count > 1000 or v_import_count > 1000 then
    raise exception 'activity basis exceeds 1000 rows per table' using errcode = '54000';
  end if;
  return jsonb_build_object(
    'since', p_since,
    'fingerprint', 'v2:' || encode(sha256(convert_to(v_activities::text || '#' || v_imports::text, 'UTF8')), 'hex'),
    'activities', v_activities,
    'imports', v_imports);
end;
$$;
alter function public.peki_read_activity_basis(uuid,timestamptz) owner to postgres;
revoke all on function public.peki_read_activity_basis(uuid,timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.peki_read_activity_basis(uuid,timestamptz) to authenticated;

-- Plan identity guard at the table: covers every write path (see header, point 1).
create or replace function public.peki_guard_plan_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old_plan jsonb := old.state->'plan';
  v_new_plan jsonb := new.state->'plan';
  v_old_identity text;
  v_new_identity text;
begin
  if jsonb_typeof(v_old_plan) is distinct from 'object' then
    return new;  -- no plan yet: nothing to protect
  end if;
  if jsonb_typeof(v_new_plan) is distinct from 'object' then
    raise exception 'a PEKI plan cannot be removed' using errcode = '22023';
  end if;
  if (v_new_plan->'planId') is not distinct from (v_old_plan->'planId')
     and (v_new_plan->'createdAt') is not distinct from (v_old_plan->'createdAt') then
    return new;  -- same plan: the normal case
  end if;
  v_old_identity := coalesce('id:' || nullif(v_old_plan->>'planId',''), 'createdAt:' || (v_old_plan->>'createdAt'));
  v_new_identity := coalesce('id:' || nullif(v_new_plan->>'planId',''), 'createdAt:' || (v_new_plan->>'createdAt'));
  if (new.state->'history') is distinct from (coalesce(old.state->'history', '[]'::jsonb) || jsonb_build_array(v_old_plan))
     or v_new_identity is not distinct from v_old_identity
     or v_new_identity is null
     or (v_new_plan ? 'planId' and (jsonb_typeof(v_new_plan->'planId') is distinct from 'string'
         or v_new_plan->>'planId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
     or jsonb_typeof(v_new_plan->'adjustments') is distinct from 'array'
     or jsonb_array_length(v_new_plan->'adjustments') <> 0
     or jsonb_typeof(v_new_plan->'weeks') is distinct from 'array'
     or exists (
       select 1 from jsonb_array_elements(v_new_plan->'weeks') w(value)
        where jsonb_typeof(w.value->'workouts') is distinct from 'array'
           or exists (select 1 from jsonb_array_elements(w.value->'workouts') x(value)
                       where x.value->>'status' is distinct from 'planned'
                          or x.value ? 'feedback' or x.value ? 'linkedActivityId')) then
    raise exception 'PEKI plan identity (planId, createdAt) changes only in an explicit plan replacement' using errcode = '22023';
  end if;
  return new;
end;
$$;
alter function public.peki_guard_plan_identity() owner to postgres;
revoke all on function public.peki_guard_plan_identity() from public, anon, authenticated, service_role;
drop trigger if exists peki_coach_state_guard_plan_identity on public.peki_coach_state;
create trigger peki_coach_state_guard_plan_identity
before update on public.peki_coach_state
for each row execute function public.peki_guard_plan_identity();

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
  v_plan_identity text;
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
  -- Phase 6.18: the caller states which training data it analysed: the window start and
  -- the fingerprint that peki_read_activity_basis returned together with those rows.
  -- Both are mandatory, so an older caller without them is refused outright.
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
  -- Phase 6.18: the training data must still be exactly the data that was analysed.
  -- The fingerprint is recomputed by the same function that delivered the analysed rows,
  -- after the plan row lock (see the migration header for what this guarantees).
  v_basis_fingerprint := public.peki_read_activity_basis(p_user_id, v_basis_since)->>'fingerprint';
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
  -- Phase 6.18: an adaptation the user explicitly undid is never re-applied to the same
  -- workout with the same action within the same plan, whatever its key. Plan identity:
  -- the immutable plan.planId; plans created before it existed fall back to createdAt
  -- (prefixed, so the two kinds can never be equal). Other actions, other workouts and a
  -- newly confirmed plan stay possible.
  v_plan_identity := coalesce('id:' || nullif(v_current #>> '{plan,planId}',''), 'createdAt:' || (v_current #>> '{plan,createdAt}'));
  if exists (
    select 1 from public.peki_adaptation_events e
     where e.user_id = p_user_id and e.target_workout_id = v_target_id
       and e.action = v_action and e.reverted_at is not null
       and coalesce('id:' || nullif(e.before_state #>> '{plan,planId}',''), 'createdAt:' || (e.before_state #>> '{plan,createdAt}'))
           is not distinct from v_plan_identity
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
alter function public.peki_apply_adaptation(uuid,jsonb,timestamptz,text,jsonb,jsonb) owner to postgres;
