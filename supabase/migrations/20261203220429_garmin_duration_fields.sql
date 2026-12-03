-- Add the separately measured Garmin elapsed duration without rewriting existing imports.
alter table public.garmin_activity_imports
  add column if not exists elapsed_duration_seconds integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.garmin_activity_imports'::regclass
       and conname = 'garmin_activity_imports_elapsed_duration_seconds_check'
  ) then
    alter table public.garmin_activity_imports
      add constraint garmin_activity_imports_elapsed_duration_seconds_check
      check (elapsed_duration_seconds is null or elapsed_duration_seconds > 0);
  end if;
end;
$$;

comment on column public.garmin_activity_imports.duration_seconds is
  'Garmin root duration field, stored as rounded whole seconds (timer duration).';
comment on column public.garmin_activity_imports.elapsed_duration_seconds is
  'Garmin root elapsedDuration field, stored as rounded whole seconds (elapsed time including pauses).';
comment on column public.garmin_activity_imports.moving_duration_seconds is
  'Garmin root movingDuration field, stored as rounded whole seconds (moving duration).';

create or replace function public.upsert_garmin_activity_imports(p_user_id uuid, p_lock_token uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' or p_user_id is null then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'invalid Garmin import batch' using errcode = '22023';
  end if;
  perform 1 from public.garmin_sync_state
   where user_id = p_user_id and sync_lock_token = p_lock_token and sync_lock_until > now()
   for update;
  if not found then
    raise exception 'Garmin sync lease is no longer current' using errcode = '55000';
  end if;
  insert into public.garmin_activity_imports (
    user_id, provider_activity_id, activity_type, started_at, duration_seconds, elapsed_duration_seconds, moving_duration_seconds,
    distance_meters, average_heart_rate_bpm, maximum_heart_rate_bpm, calories_kcal,
    elevation_gain_meters, average_cadence_steps_per_minute, data_quality,
    possible_duplicate_activity_id, possible_duplicate_activity_ids, possible_duplicate_count, updated_at
  )
  select p_user_id, r.provider_activity_id, r.activity_type, r.started_at, r.duration_seconds, r.elapsed_duration_seconds, r.moving_duration_seconds,
    r.distance_meters, r.average_heart_rate_bpm, r.maximum_heart_rate_bpm, r.calories_kcal,
    r.elevation_gain_meters, r.average_cadence_steps_per_minute,
    case when r.duration_seconds is not null and r.distance_meters is not null then 'complete' else 'partial' end,
    r.possible_duplicate_activity_id, coalesce(r.possible_duplicate_activity_ids, '{}'::uuid[]),
    coalesce(r.possible_duplicate_count, 0), coalesce(r.updated_at, now())
  from jsonb_to_recordset(p_rows) as r(
    provider_activity_id text, activity_type text, started_at timestamptz,
    duration_seconds integer, elapsed_duration_seconds integer, moving_duration_seconds integer, distance_meters numeric,
    average_heart_rate_bpm integer, maximum_heart_rate_bpm integer, calories_kcal integer,
    elevation_gain_meters numeric, average_cadence_steps_per_minute numeric, data_quality text,
    possible_duplicate_activity_id uuid, possible_duplicate_activity_ids uuid[],
    possible_duplicate_count integer, updated_at timestamptz
  )
  on conflict (user_id, provider_activity_id) do update set
    activity_type = excluded.activity_type,
    started_at = excluded.started_at,
    duration_seconds = coalesce(excluded.duration_seconds, public.garmin_activity_imports.duration_seconds),
    elapsed_duration_seconds = coalesce(excluded.elapsed_duration_seconds, public.garmin_activity_imports.elapsed_duration_seconds),
    moving_duration_seconds = coalesce(excluded.moving_duration_seconds, public.garmin_activity_imports.moving_duration_seconds),
    distance_meters = coalesce(excluded.distance_meters, public.garmin_activity_imports.distance_meters),
    average_heart_rate_bpm = coalesce(excluded.average_heart_rate_bpm, public.garmin_activity_imports.average_heart_rate_bpm),
    maximum_heart_rate_bpm = coalesce(excluded.maximum_heart_rate_bpm, public.garmin_activity_imports.maximum_heart_rate_bpm),
    calories_kcal = coalesce(excluded.calories_kcal, public.garmin_activity_imports.calories_kcal),
    elevation_gain_meters = coalesce(excluded.elevation_gain_meters, public.garmin_activity_imports.elevation_gain_meters),
    average_cadence_steps_per_minute = coalesce(excluded.average_cadence_steps_per_minute, public.garmin_activity_imports.average_cadence_steps_per_minute),
    data_quality = case
      when coalesce(excluded.duration_seconds, public.garmin_activity_imports.duration_seconds) is not null
       and coalesce(excluded.distance_meters, public.garmin_activity_imports.distance_meters) is not null
      then 'complete'
      else 'partial'
    end,
    possible_duplicate_activity_id = excluded.possible_duplicate_activity_id,
    possible_duplicate_activity_ids = excluded.possible_duplicate_activity_ids,
    possible_duplicate_count = excluded.possible_duplicate_count,
    updated_at = excluded.updated_at;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.upsert_garmin_activity_imports(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.upsert_garmin_activity_imports(uuid, uuid, jsonb) to service_role;
