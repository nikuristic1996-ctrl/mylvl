-- Phase 6.10.4.6: durable, server-only Garmin activity awards.
-- Additive only: existing imports, activities, EXP, PEKI plans and seasons are not rewritten.
begin;

alter table public.garmin_activity_imports
  add column if not exists exp_award_status text not null default 'history_only',
  add column if not exists exp_award_reason text;

-- This one-way activation boundary prevents a first automatic run from awarding history already imported before opt-in.
alter table public.garmin_sync_state
  add column if not exists automatic_exp_awards_activated_at timestamptz;

-- Preserve unknown provider sports as reviewable history instead of dropping the import.
alter table public.garmin_activity_imports
  drop constraint if exists garmin_activity_imports_activity_type_check;
alter table public.garmin_activity_imports
  add constraint garmin_activity_imports_activity_type_check
  check (activity_type in ('running','walking','cycling','swimming','strength','yoga','other'));
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.garmin_activity_imports'::regclass and conname='garmin_import_exp_award_status_check') then
    alter table public.garmin_activity_imports add constraint garmin_import_exp_award_status_check
      check (exp_award_status in ('history_only','awaiting_data','pre_registration','unsupported','duplicate_suppressed','duplicate_review','pending','awarded','ineligible','requires_review'));
  end if;
end $$;

-- This ledger intentionally has no FK to Garmin imports, activities or EXP transactions.
-- Deleting/re-importing a provider summary therefore cannot erase an award's idempotency record.
create table if not exists public.garmin_activity_award_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider = 'garmin-personal'),
  provider_activity_id text not null check (length(provider_activity_id) between 1 and 128),
  request_key uuid not null default gen_random_uuid(),
  activity_id uuid,
  transaction_id uuid,
  status text not null check (status in ('awaiting_data','pre_registration','unsupported','duplicate_suppressed','duplicate_review','pending','awarded','ineligible','requires_review')),
  reason text,
  activity_started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider, provider_activity_id),
  unique (user_id, request_key)
);
alter table public.garmin_activity_award_ledger enable row level security;
revoke all on public.garmin_activity_award_ledger from public, anon, authenticated, service_role;

create or replace function public.activate_garmin_auto_awards(p_user_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_activated_at timestamptz;
begin
  if coalesce(
    nullif(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
    (nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    ''
  ) <> 'service_role'
     or p_user_id is null then
    raise exception 'service role required' using errcode = '42501';
  end if;

  update public.garmin_sync_state
     set automatic_exp_awards_activated_at =
       coalesce(automatic_exp_awards_activated_at, transaction_timestamp())
   where user_id = p_user_id
   returning automatic_exp_awards_activated_at into v_activated_at;

  if not found then
    raise exception 'Garmin sync state is unavailable' using errcode = '55000';
  end if;
  return v_activated_at;
end;
$$;revoke all on function public.activate_garmin_auto_awards(uuid) from public, anon, authenticated, service_role;
grant execute on function public.activate_garmin_auto_awards(uuid) to service_role;

create or replace function public.preview_garmin_activity_awards(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if coalesce(
    nullif(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
    (nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    ''
  ) <> 'service_role' or p_user_id is null then
    raise exception 'service role required' using errcode = '42501';
  end if;

  with owner_data as (
    select u.created_at,
      case when exists(select 1 from public.profiles p where p.id=u.id
                       and exists(select 1 from pg_catalog.pg_timezone_names z where z.name=p.timezone))
           then (select p.timezone from public.profiles p where p.id=u.id)
           else 'UTC' end as timezone
    from auth.users u where u.id=p_user_id
  ), activity_rows as (
    select g.provider_activity_id, g.activity_type, g.started_at, g.duration_seconds,
      g.elapsed_duration_seconds, g.moving_duration_seconds, g.distance_meters,
      g.average_heart_rate_bpm, g.maximum_heart_rate_bpm, g.calories_kcal,
      g.elevation_gain_meters, g.average_cadence_steps_per_minute,
      (g.started_at at time zone o.timezone)::date as local_date,
      coalesce((select l.status from public.garmin_activity_award_ledger l
        where l.user_id=g.user_id and l.provider='garmin-personal'
          and l.provider_activity_id=g.provider_activity_id), null) as ledger_status,
      o.created_at as account_created_at, g.data_quality, g.linked_activity_id, g.possible_duplicate_count,
      case
        when g.duration_seconds is null or g.distance_meters is null or g.duration_seconds <= 0 or g.distance_meters <= 0 then false
        when g.duration_seconds > 172800 then false
        when g.distance_meters > case g.activity_type when 'running' then 250000 when 'cycling' then 1500000 when 'swimming' then 120000 else 0 end then false
        when g.activity_type='running' and (g.duration_seconds::numeric/(g.distance_meters::numeric/1000)) not between 90 and 3600 then false
        when g.activity_type='cycling' and (g.duration_seconds::numeric/(g.distance_meters::numeric/1000)) not between 10 and 3600 then false
        when g.activity_type='swimming' and (g.duration_seconds::numeric/(g.distance_meters::numeric/100)) not between 10 and 3600 then false
        when g.average_heart_rate_bpm is not null and g.average_heart_rate_bpm not between 20 and 260 then false
        when g.maximum_heart_rate_bpm is not null and g.maximum_heart_rate_bpm not between 20 and 260 then false
        when g.calories_kcal is not null and g.calories_kcal > 30000 then false
        when g.elevation_gain_meters is not null and g.elevation_gain_meters not between 0 and 30000 then false
        when g.average_cadence_steps_per_minute is not null and g.average_cadence_steps_per_minute not between 0 and 300 then false
        else true end as metrics_plausible,
      (select count(*) from public.activities a
       where a.user_id=g.user_id
         and public.canonical_activity_type(a.activity_type)=g.activity_type
         and a.activity_date between g.started_at - interval '15 minutes' and g.started_at + interval '15 minutes'
         and a.duration_minutes is not null
         and abs(a.duration_minutes - coalesce(g.duration_seconds,0)::numeric / 60) <= 5
         and a.distance_km is not null
         and abs(a.distance_km - coalesce(g.distance_meters,0)::numeric / 1000)
             <= greatest(0.05, coalesce(g.distance_meters,0)::numeric / 1000 * 0.02)
         and a.metadata ->> 'demo' is distinct from 'true') as matching_activity_count,
      coalesce((select sum(aa.metric_amount) from public.activity_award_attempts aa
        where aa.user_id=g.user_id and aa.local_date=(g.started_at at time zone o.timezone)::date
          and aa.activity_type=g.activity_type and aa.counts_toward_cap
          and aa.status in ('pending','awarded')),0)
      + coalesce((select sum(case g.activity_type
          when 'swimming' then coalesce(a.distance_meters, a.distance_km * 1000, a.distance * 1000)
          else coalesce(a.distance_km, a.distance, a.distance_meters / 1000) end)
        from public.activities a
        where a.user_id=g.user_id
          and public.canonical_activity_type(a.activity_type)=g.activity_type
          and (a.activity_date at time zone o.timezone)::date=(g.started_at at time zone o.timezone)::date
          and exists (select 1 from public.experience_transactions et
            where et.user_id=a.user_id and et.activity_id=a.id
              and et.transaction_type='activity' and et.exp_amount>0)
          and not exists (select 1 from public.activity_award_attempts old_attempt
            where old_attempt.user_id=a.user_id and old_attempt.activity_id=a.id)),0) as daily_metric_before
    from public.garmin_activity_imports g cross join owner_data o
    where g.user_id=p_user_id
  )
  select jsonb_build_object(
    'activities', coalesce(jsonb_agg(jsonb_build_object(
      'provider_activity_id', provider_activity_id,
      'activity_type', activity_type,
      'started_at', started_at,
      'local_date', local_date,
      'duration_seconds', duration_seconds,
      'elapsed_duration_seconds', elapsed_duration_seconds,
      'moving_duration_seconds', moving_duration_seconds,
      'distance_meters', distance_meters,
      'average_heart_rate_bpm', average_heart_rate_bpm,
      'maximum_heart_rate_bpm', maximum_heart_rate_bpm,
      'calories_kcal', calories_kcal,
      'elevation_gain_meters', elevation_gain_meters,
      'average_cadence_steps_per_minute', average_cadence_steps_per_minute,
      'possible_duplicate_count', coalesce(possible_duplicate_count,0),
      'daily_metric_before', daily_metric_before,
      'reason', case
        when ledger_status is not null then ledger_status
        when linked_activity_id is not null then 'duplicate_suppressed'
        when started_at < account_created_at then 'pre_registration'
        when started_at > now() then 'requires_review'
        when activity_type is null or activity_type not in ('running','cycling','swimming') then 'unsupported'
        when data_quality is distinct from 'complete' or duration_seconds is null or duration_seconds <= 0
          or distance_meters is null or distance_meters <= 0 then 'awaiting_data'
        when not metrics_plausible then 'requires_review'
        when matching_activity_count = 1 and exists (
          select 1 from public.garmin_activity_imports other_link
           where other_link.user_id=p_user_id and other_link.linked_activity_id in (
             select a.id from public.activities a
              where a.user_id=p_user_id
                and public.canonical_activity_type(a.activity_type)=activity_rows.activity_type
                and a.activity_date between activity_rows.started_at - interval '15 minutes' and activity_rows.started_at + interval '15 minutes'
                and a.duration_minutes is not null
                and abs(a.duration_minutes - coalesce(activity_rows.duration_seconds,0)::numeric / 60) <= 5
                and a.distance_km is not null
                and abs(a.distance_km - coalesce(activity_rows.distance_meters,0)::numeric / 1000)
                    <= greatest(0.05, coalesce(activity_rows.distance_meters,0)::numeric / 1000 * 0.02)
           )
        ) then 'duplicate_review'
        when matching_activity_count = 1 then 'duplicate_suppressed'
        when matching_activity_count > 1 then 'duplicate_review'
        when coalesce(possible_duplicate_count,0) > 0 then 'duplicate_review'
        else 'eligible' end
    ) order by started_at desc), '[]'::jsonb)
  ) into v_result from activity_rows;
  return coalesce(v_result, '{"activities":[]}'::jsonb);
end;
$$;
revoke all on function public.preview_garmin_activity_awards(uuid) from public, anon, authenticated, service_role;
grant execute on function public.preview_garmin_activity_awards(uuid) to service_role;

create or replace function public.reserve_garmin_activity_award(
  p_user_id uuid,
  p_provider_activity_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_import public.garmin_activity_imports%rowtype;
  v_ledger public.garmin_activity_award_ledger%rowtype;
  v_user_created_at timestamptz;
  v_timezone text;
  v_local_date date;
  v_type text;
  v_metric_type text;
  v_metric_amount numeric(12,3);
  v_daily_before numeric(12,3) := 0;
  v_request_key uuid;
  v_activity_id uuid;
  v_attempt public.activity_award_attempts%rowtype;
  v_activity public.activities%rowtype;
  v_season_id uuid;
  v_matches uuid[];
  v_reason text;
  v_sync_lock_until timestamptz;
  v_max_distance_meters numeric;
  v_pace_seconds_per_unit numeric;
begin
  if coalesce(
    nullif(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
    (nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    ''
  ) <> 'service_role' or p_user_id is null
     or p_provider_activity_id is null or length(p_provider_activity_id) not between 1 and 128 then
    raise exception 'service role and valid provider activity required' using errcode = '42501';
  end if;
  select sync_lock_until into v_sync_lock_until from public.garmin_sync_state
   where user_id=p_user_id for update;
  if not found then raise exception 'Garmin sync state is unavailable' using errcode = '55000'; end if;
  if v_sync_lock_until is not null and v_sync_lock_until > now() then
    raise exception 'Garmin sync is in progress' using errcode = '55P03';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    p_user_id::text || ':garmin-personal:' || p_provider_activity_id, 0));

  select * into v_import from public.garmin_activity_imports
   where user_id=p_user_id and provider_activity_id=p_provider_activity_id for update;
  if not found then raise exception 'Imported Garmin activity was not found' using errcode = 'P0002'; end if;

  select * into v_ledger from public.garmin_activity_award_ledger
   where user_id=p_user_id and provider='garmin-personal' and provider_activity_id=p_provider_activity_id
   for update;
  if found and v_ledger.status not in ('awaiting_data') then
    if v_ledger.status='pending' and v_ledger.activity_id is not null then
      select * into v_attempt from public.activity_award_attempts where user_id=p_user_id and activity_id=v_ledger.activity_id;
      select * into v_activity from public.activities where id=v_ledger.activity_id;
      return jsonb_build_object('duplicate',true,'request_key',v_ledger.request_key,'activity_id',v_ledger.activity_id,
        'status',v_ledger.status,'xp',coalesce(v_attempt.result_xp,0),
        'daily_metric_before',coalesce(v_attempt.daily_metric_before,0),'activity',to_jsonb(v_activity));
    end if;
    return jsonb_build_object('duplicate',true,'request_key',v_ledger.request_key,'activity_id',v_ledger.activity_id,
      'status',v_ledger.status,'xp',coalesce((select aa.result_xp from public.activity_award_attempts aa where aa.activity_id=v_ledger.activity_id),0));
  end if;

  select created_at into v_user_created_at from auth.users where id=p_user_id;
  if v_user_created_at is null then raise exception 'MYLVL account was not found'; end if;
  select p.timezone into v_timezone from public.profiles p where p.id=p_user_id;
  if v_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=v_timezone) then v_timezone := 'UTC'; end if;

  v_type := public.canonical_activity_type(v_import.activity_type);
  v_max_distance_meters := case v_type
    when 'running' then 250000
    when 'cycling' then 1500000
    when 'swimming' then 120000
    else null end;
  v_pace_seconds_per_unit := case
    when v_import.distance_meters > 0 and v_type='running' then v_import.duration_seconds::numeric/(v_import.distance_meters::numeric/1000)
    when v_import.distance_meters > 0 and v_type='cycling' then v_import.duration_seconds::numeric/(v_import.distance_meters::numeric/1000)
    when v_import.distance_meters > 0 and v_type='swimming' then v_import.duration_seconds::numeric/(v_import.distance_meters::numeric/100)
    else null end;
  v_request_key := coalesce(v_ledger.request_key, gen_random_uuid());
  v_activity_id := v_import.linked_activity_id;
  v_local_date := (v_import.started_at at time zone v_timezone)::date;

  if v_import.linked_activity_id is not null then v_reason := 'duplicate_suppressed';
  elsif v_import.started_at < v_user_created_at then v_reason := 'pre_registration';
  elsif v_type is null or v_type not in ('running','cycling','swimming') then v_reason := 'unsupported';
  elsif v_import.started_at > now() then v_reason := 'requires_review';
  elsif v_import.data_quality is distinct from 'complete' or v_import.duration_seconds is null or v_import.duration_seconds <= 0
     or v_import.distance_meters is null or v_import.distance_meters <= 0 then v_reason := 'awaiting_data';
  elsif v_import.duration_seconds > 172800
     or v_import.distance_meters > v_max_distance_meters
     or v_pace_seconds_per_unit is null
     or (v_type='running' and v_pace_seconds_per_unit not between 90 and 3600)
     or (v_type='cycling' and v_pace_seconds_per_unit not between 10 and 3600)
     or (v_type='swimming' and v_pace_seconds_per_unit not between 10 and 3600)
     or (v_import.average_heart_rate_bpm is not null and v_import.average_heart_rate_bpm not between 20 and 260)
     or (v_import.maximum_heart_rate_bpm is not null and v_import.maximum_heart_rate_bpm not between 20 and 260)
     or (v_import.calories_kcal is not null and v_import.calories_kcal > 30000)
     or (v_import.elevation_gain_meters is not null and v_import.elevation_gain_meters not between 0 and 30000)
     or (v_import.average_cadence_steps_per_minute is not null and v_import.average_cadence_steps_per_minute not between 0 and 300)
  then v_reason := 'requires_review';
  else
    -- Serialize both Garmin and Screenshot/Manual arrival orders before matching.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    p_user_id::text || ':' || v_local_date::text || ':' || v_type, 0));
    select array_agg(a.id) into v_matches
    from public.activities a
    where a.user_id=p_user_id
      and public.canonical_activity_type(a.activity_type)=v_type
      and a.activity_date between v_import.started_at - interval '15 minutes' and v_import.started_at + interval '15 minutes'
      and abs(a.duration_minutes - v_import.duration_seconds::numeric / 60) <= 5
      and a.distance_km is not null
      and abs(a.distance_km - v_import.distance_meters::numeric / 1000)
          <= greatest(0.05, v_import.distance_meters::numeric / 1000 * 0.02)
      and a.metadata ->> 'demo' is distinct from 'true';
    if coalesce(cardinality(v_matches),0)=1 then
      v_activity_id := v_matches[1];
      if exists(select 1 from public.garmin_activity_imports other_link
        where other_link.user_id=p_user_id and other_link.linked_activity_id=v_activity_id
          and other_link.provider_activity_id<>p_provider_activity_id) then
        v_reason := 'duplicate_review';
      else
        v_reason := 'duplicate_suppressed';
        update public.garmin_activity_imports
          set linked_activity_id=v_activity_id, exp_award_status='duplicate_suppressed',
              exp_award_reason='existing_activity_match', updated_at=now()
          where user_id=p_user_id and provider_activity_id=p_provider_activity_id
            and linked_activity_id is null;
      end if;
    elsif coalesce(cardinality(v_matches),0)>1 or coalesce(v_import.possible_duplicate_count,0)>0 then v_reason := 'duplicate_review';
    end if;
  end if;

  if v_reason is not null then
    insert into public.garmin_activity_award_ledger(user_id,provider,provider_activity_id,request_key,activity_id,status,reason,activity_started_at)
    values (p_user_id,'garmin-personal',p_provider_activity_id,v_request_key,v_activity_id,v_reason,v_reason,v_import.started_at)
    on conflict (user_id,provider,provider_activity_id) do update
      set activity_id=coalesce(public.garmin_activity_award_ledger.activity_id,excluded.activity_id), status=excluded.status, reason=excluded.reason, activity_started_at=excluded.activity_started_at, updated_at=now()
    returning * into v_ledger;
    update public.garmin_activity_imports set exp_award_status=v_ledger.status, exp_award_reason=v_ledger.reason, updated_at=now()
     where user_id=p_user_id and provider_activity_id=p_provider_activity_id;
    return jsonb_build_object('duplicate',false,'request_key',v_ledger.request_key,'activity_id',v_ledger.activity_id,
      'status',v_ledger.status,'xp',0,'reason',v_ledger.reason);
  end if;

  v_metric_type := case v_type when 'running' then 'distanceKm' when 'cycling' then 'distanceKm' when 'swimming' then 'distanceMeters' end;
  v_metric_amount := case when v_metric_type='distanceMeters' then v_import.distance_meters
    else v_import.distance_meters / 1000 end;
  select coalesce(sum(aa.metric_amount),0) into v_daily_before
    from public.activity_award_attempts aa
   where aa.user_id=p_user_id and aa.local_date=v_local_date and aa.activity_type=v_type
     and aa.metric_type=v_metric_type and aa.counts_toward_cap and aa.status in ('pending','awarded');
  -- Legacy awards may predate activity_award_attempts. Count their activity-day metric
  -- only when an activity EXP transaction exists, and never double-count rows with attempts.
  select v_daily_before + coalesce(sum(case v_type
      when 'swimming' then coalesce(a.distance_meters, a.distance_km * 1000, a.distance * 1000)
      else coalesce(a.distance_km, a.distance, a.distance_meters / 1000) end),0)
    into v_daily_before
    from public.activities a
   where a.user_id=p_user_id
     and public.canonical_activity_type(a.activity_type)=v_type
     and (a.activity_date at time zone v_timezone)::date=v_local_date
     and exists (select 1 from public.experience_transactions et
       where et.user_id=a.user_id and et.activity_id=a.id
         and et.transaction_type='activity' and et.exp_amount>0)
     and not exists (select 1 from public.activity_award_attempts old_attempt
       where old_attempt.user_id=a.user_id and old_attempt.activity_id=a.id);
  select s.id into v_season_id from public.seasons s where s.starts_at<=now() and now()<s.ends_at order by s.starts_at desc limit 1;

  insert into public.activities(
    user_id,activity_type,duration,duration_minutes,distance,distance_km,distance_meters,
    calories,active_calories,activity_date,source,source_key,notes,metadata,validation_status,
    validation_method,request_key
  ) values (
    p_user_id,case v_type when 'running' then 'Running' when 'cycling' then 'Cycling' else 'Swimming' end,
    greatest(1,ceil(v_import.duration_seconds::numeric/60)::integer),
    v_import.duration_seconds::numeric/60,
    v_import.distance_meters::numeric/1000,
    v_import.distance_meters::numeric/1000,
    case when v_type='swimming' then v_import.distance_meters else null end,
    v_import.calories_kcal,v_import.calories_kcal,v_import.started_at,'garmin',
    'garmin:'||p_provider_activity_id,'Garmin import',
    jsonb_build_object('provider','garmin-personal','provider_activity_id',p_provider_activity_id,
      'timer_duration_seconds',v_import.duration_seconds,'elapsed_duration_seconds',v_import.elapsed_duration_seconds,
      'moving_duration_seconds',v_import.moving_duration_seconds,'average_heart_rate_bpm',v_import.average_heart_rate_bpm,
      'maximum_heart_rate_bpm',v_import.maximum_heart_rate_bpm,'calories_kcal',v_import.calories_kcal,
      'elevation_gain_meters',v_import.elevation_gain_meters,
      'average_cadence_steps_per_minute',v_import.average_cadence_steps_per_minute),
    'provider_verified','garmin_personal_api',v_request_key
  ) returning id into v_activity_id;

  insert into public.activity_award_attempts(
    user_id,activity_id,request_key,activity_type,metric_type,local_date,metric_amount,daily_metric_before,
    counts_toward_cap,season_id,status,result_metadata
  ) values (
    p_user_id,v_activity_id,v_request_key,v_type,v_metric_type,v_local_date,v_metric_amount,v_daily_before,
    true,v_season_id,'pending','{}'::jsonb
  ) returning * into v_attempt;
  insert into public.garmin_activity_award_ledger(
    user_id,provider,provider_activity_id,request_key,activity_id,status,activity_started_at
  ) values (p_user_id,'garmin-personal',p_provider_activity_id,v_request_key,v_activity_id,'pending',v_import.started_at)
  on conflict (user_id,provider,provider_activity_id) do update
    set activity_id=excluded.activity_id,status='pending',reason=null,updated_at=now()
  returning * into v_ledger;
  update public.garmin_activity_imports set linked_activity_id=v_activity_id,
    exp_award_status='pending',exp_award_reason=null,updated_at=now()
   where user_id=p_user_id and provider_activity_id=p_provider_activity_id;
  select * into v_activity from public.activities where id=v_activity_id;
  return jsonb_build_object('duplicate',false,'request_key',v_request_key,'attempt_id',v_attempt.id,
    'activity_id',v_activity_id,'status','pending','xp',0,'daily_metric_before',v_daily_before,'activity',to_jsonb(v_activity));
end;
$$;
revoke all on function public.reserve_garmin_activity_award(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.reserve_garmin_activity_award(uuid,text) to service_role;

create or replace function public.sync_garmin_award_ledger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_status text;
begin
  v_status := case new.status
    when 'awarded' then 'awarded'
    when 'requires_review' then 'requires_review'
    when 'ineligible' then 'ineligible'
    else 'pending' end;
  update public.garmin_activity_award_ledger l
     set status=v_status, transaction_id=new.transaction_id, reason=nullif(new.result_metadata->>'reason',''), updated_at=now()
   where l.user_id=new.user_id and l.activity_id=new.activity_id;
  update public.garmin_activity_imports g
     set exp_award_status=v_status, exp_award_reason=nullif(new.result_metadata->>'reason',''), updated_at=now()
   where g.user_id=new.user_id
     and g.provider_activity_id=(select l.provider_activity_id from public.garmin_activity_award_ledger l where l.user_id=new.user_id and l.activity_id=new.activity_id limit 1);
  return new;
end;
$$;
revoke all on function public.sync_garmin_award_ledger() from public, anon, authenticated, service_role;
create trigger activity_award_attempts_sync_garmin_ledger
  after update of status on public.activity_award_attempts
  for each row execute function public.sync_garmin_award_ledger();



-- On re-import after a user clears Garmin summaries, restore the existing durable
-- link/status from the ledger without creating another activity or award.
create or replace function public.restore_garmin_activity_award_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_ledger public.garmin_activity_award_ledger%rowtype;
begin
  select * into v_ledger from public.garmin_activity_award_ledger l
   where l.user_id=new.user_id and l.provider='garmin-personal'
     and l.provider_activity_id=new.provider_activity_id;
  if found then
    new.exp_award_status := v_ledger.status;
    new.exp_award_reason := v_ledger.reason;
    if new.linked_activity_id is null and v_ledger.activity_id is not null
       and exists(select 1 from public.activities a where a.id=v_ledger.activity_id and a.user_id=new.user_id)
       and not exists(select 1 from public.garmin_activity_imports x
          where x.user_id=new.user_id and x.linked_activity_id=v_ledger.activity_id
            and x.provider_activity_id<>new.provider_activity_id) then
      new.linked_activity_id := v_ledger.activity_id;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.restore_garmin_activity_award_link() from public, anon, authenticated, service_role;
create trigger garmin_import_restore_award_link
  before insert or update on public.garmin_activity_imports
  for each row execute function public.restore_garmin_activity_award_link();

-- Cross-arrival-order duplicate guard: screenshot imports can match a provider-created Garmin activity
-- using a modest timestamp/duration tolerance; legacy source matching remains unchanged.
create or replace function public.reserve_screenshot_activity_award(
  p_user_id uuid,
  p_request_key uuid,
  p_activity jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text := public.canonical_activity_type(p_activity ->> 'activity_type');
  v_source text := coalesce(p_activity ->> 'source','manual');
  v_date timestamptz := nullif(p_activity ->> 'activity_date','')::timestamptz;
  v_duration numeric := nullif(p_activity ->> 'duration_minutes','')::numeric;
  v_distance numeric := nullif(p_activity ->> 'distance_km','')::numeric;
  v_timezone text;
  v_local_date date;
  v_activity public.activities%rowtype;
  v_attempt public.activity_award_attempts%rowtype;
begin
  if p_user_id is null or p_request_key is null then raise exception 'User and idempotency key are required'; end if;
  if v_source not in ('screenshot','manual')
    or (v_source='screenshot' and coalesce((p_activity ->> 'screenshot_confirmed')::boolean,false) is not true)
  then return public.reserve_activity_award(p_user_id,p_request_key,p_activity); end if;
  if v_type is null or v_date is null or v_duration is null or v_duration <= 0 then raise exception 'Activity data is invalid'; end if;

  select timezone into v_timezone from public.profiles where id=p_user_id;
  if v_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=v_timezone) then v_timezone := 'UTC'; end if;
  v_local_date := (v_date at time zone v_timezone)::date;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text || ':' || v_local_date::text || ':' || v_type,0));

  select * into v_activity from public.activities a
   where a.user_id=p_user_id
     and public.canonical_activity_type(a.activity_type)=v_type
     and (
       (a.source='garmin'
        and a.activity_date between v_date - interval '15 minutes' and v_date + interval '15 minutes'
        and abs(a.duration_minutes-v_duration)<=5
        and (v_distance is null or (a.distance_km is not null and abs(a.distance_km-v_distance)<=greatest(0.05,v_distance*0.02))))
       or
       (a.source<>'garmin'
        and a.activity_date between v_date - interval '3 minutes' and v_date + interval '3 minutes'
        and abs(a.duration_minutes-v_duration)<=2
        and (v_distance is null or (a.distance_km is not null and abs(a.distance_km-v_distance)<=0.05))
       )
     )
     and a.metadata ->> 'demo' is distinct from 'true'
   order by abs(extract(epoch from (a.activity_date-v_date))) limit 1;
  if found then
    select * into v_attempt from public.activity_award_attempts where activity_id=v_activity.id;
    return jsonb_build_object('duplicate',true,'possible_match',true,'activity_id',v_activity.id,
      'attempt_id',v_attempt.id,'status',coalesce(v_attempt.status,v_activity.validation_status),
      'xp',coalesce(v_attempt.result_xp,0),'activity',to_jsonb(v_activity));
  end if;
  return public.reserve_activity_award(p_user_id,p_request_key,p_activity);
end;
$$;
revoke all on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) to service_role;

commit;
