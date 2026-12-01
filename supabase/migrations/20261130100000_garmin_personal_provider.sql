-- Additive Phase 6.10.4 storage. Existing activities, EXP and PEKI rows are untouched.
create table if not exists public.garmin_activity_imports (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_activity_id text not null check (length(provider_activity_id) between 1 and 128),
  activity_type text not null check (activity_type in ('running','walking','cycling','swimming','strength','yoga')),
  started_at timestamptz not null,
  duration_seconds integer check (duration_seconds is null or duration_seconds > 0),
  moving_duration_seconds integer check (moving_duration_seconds is null or moving_duration_seconds > 0),
  distance_meters numeric check (distance_meters is null or distance_meters >= 0),
  average_heart_rate_bpm integer check (average_heart_rate_bpm is null or average_heart_rate_bpm between 1 and 300),
  maximum_heart_rate_bpm integer check (maximum_heart_rate_bpm is null or maximum_heart_rate_bpm between 1 and 300),
  calories_kcal integer check (calories_kcal is null or calories_kcal >= 0),
  elevation_gain_meters numeric check (elevation_gain_meters is null or elevation_gain_meters >= 0),
  average_cadence_steps_per_minute numeric check (average_cadence_steps_per_minute is null or average_cadence_steps_per_minute >= 0),
  data_quality text not null check (data_quality in ('complete','partial')),
  possible_duplicate_activity_id uuid references public.activities(id),
  possible_duplicate_activity_ids uuid[] not null default '{}',
  possible_duplicate_count integer not null default 0 check (possible_duplicate_count >= 0),
  linked_activity_id uuid references public.activities(id),
  imported_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, provider_activity_id)
);
create unique index if not exists garmin_activity_imports_linked_activity_uidx on public.garmin_activity_imports(user_id, linked_activity_id) where linked_activity_id is not null;
create index if not exists garmin_activity_imports_user_started_idx
  on public.garmin_activity_imports (user_id, started_at desc);

create table if not exists public.garmin_sync_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_successful_sync_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in ('garmin_auth_failed','garmin_rate_limited','garmin_unavailable','garmin_response_shape','garmin_result_limit','configuration_missing')),
  sync_lock_until timestamptz,
  sync_lock_token uuid,
  updated_at timestamptz not null default now()
);

alter table public.garmin_activity_imports enable row level security;
alter table public.garmin_sync_state enable row level security;
revoke all on public.garmin_activity_imports, public.garmin_sync_state from public, anon, authenticated, service_role;
grant select on public.garmin_activity_imports, public.garmin_sync_state to authenticated;
grant select on public.garmin_activity_imports, public.garmin_sync_state to service_role;

drop policy if exists garmin_activity_imports_select_own on public.garmin_activity_imports;
create policy garmin_activity_imports_select_own on public.garmin_activity_imports
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists garmin_sync_state_select_own on public.garmin_sync_state;
create policy garmin_sync_state_select_own on public.garmin_sync_state
  for select to authenticated using (auth.uid() = user_id);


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
    user_id, provider_activity_id, activity_type, started_at, duration_seconds, moving_duration_seconds,
    distance_meters, average_heart_rate_bpm, maximum_heart_rate_bpm, calories_kcal,
    elevation_gain_meters, average_cadence_steps_per_minute, data_quality,
    possible_duplicate_activity_id, possible_duplicate_activity_ids, possible_duplicate_count, updated_at
  )
  select p_user_id, r.provider_activity_id, r.activity_type, r.started_at, r.duration_seconds, r.moving_duration_seconds,
    r.distance_meters, r.average_heart_rate_bpm, r.maximum_heart_rate_bpm, r.calories_kcal,
    r.elevation_gain_meters, r.average_cadence_steps_per_minute, r.data_quality,
    r.possible_duplicate_activity_id, coalesce(r.possible_duplicate_activity_ids, '{}'::uuid[]),
    coalesce(r.possible_duplicate_count, 0), coalesce(r.updated_at, now())
  from jsonb_to_recordset(p_rows) as r(
    provider_activity_id text, activity_type text, started_at timestamptz,
    duration_seconds integer, moving_duration_seconds integer, distance_meters numeric,
    average_heart_rate_bpm integer, maximum_heart_rate_bpm integer, calories_kcal integer,
    elevation_gain_meters numeric, average_cadence_steps_per_minute numeric, data_quality text,
    possible_duplicate_activity_id uuid, possible_duplicate_activity_ids uuid[],
    possible_duplicate_count integer, updated_at timestamptz
  )
  on conflict (user_id, provider_activity_id) do update set
    activity_type = excluded.activity_type,
    started_at = excluded.started_at,
    duration_seconds = excluded.duration_seconds,
    moving_duration_seconds = excluded.moving_duration_seconds,
    distance_meters = excluded.distance_meters,
    average_heart_rate_bpm = excluded.average_heart_rate_bpm,
    maximum_heart_rate_bpm = excluded.maximum_heart_rate_bpm,
    calories_kcal = excluded.calories_kcal,
    elevation_gain_meters = excluded.elevation_gain_meters,
    average_cadence_steps_per_minute = excluded.average_cadence_steps_per_minute,
    data_quality = excluded.data_quality,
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

create or replace function public.link_garmin_activity(p_user_id uuid, p_provider_activity_id text, p_activity_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_import public.garmin_activity_imports%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' or p_user_id is null then
    raise exception 'service role required' using errcode = '42501';
  end if;
  select * into v_import
    from public.garmin_activity_imports
   where user_id = p_user_id and provider_activity_id = p_provider_activity_id
   for update;
  if not found or v_import.linked_activity_id is not null then return false; end if;
  if not (p_activity_id = any(v_import.possible_duplicate_activity_ids)
      or p_activity_id = v_import.possible_duplicate_activity_id) then return false; end if;
  if not exists(select 1 from public.activities where id=p_activity_id and user_id=p_user_id) then return false; end if;
  update public.garmin_activity_imports
     set linked_activity_id=p_activity_id, updated_at=now()
   where user_id=p_user_id and provider_activity_id=p_provider_activity_id;
  return true;
end;
$$;
revoke all on function public.link_garmin_activity(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.link_garmin_activity(uuid, text, uuid) to service_role;

create or replace function public.claim_garmin_sync(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_token uuid := gen_random_uuid();
  v_claimed_token uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' or p_user_id is null then
    raise exception 'service role required' using errcode = '42501';
  end if;
  insert into public.garmin_sync_state (user_id, sync_lock_until, sync_lock_token, updated_at)
  values (p_user_id, now() + interval '5 minutes', v_new_token, now())
  on conflict (user_id) do update
    set sync_lock_until = now() + interval '5 minutes',
        sync_lock_token = v_new_token,
        last_error_code = null,
        updated_at = now()
    where public.garmin_sync_state.sync_lock_until is null
       or public.garmin_sync_state.sync_lock_until <= now()
  returning sync_lock_token into v_claimed_token;
  return v_claimed_token;
end;
$$;
revoke all on function public.claim_garmin_sync(uuid) from public, anon, authenticated, service_role;
grant execute on function public.claim_garmin_sync(uuid) to service_role;

create or replace function public.finish_garmin_sync(p_user_id uuid, p_lock_token uuid, p_success boolean, p_error_code text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_finished boolean;
begin
  if coalesce(auth.role(), '') <> 'service_role' or p_user_id is null or p_lock_token is null then
    raise exception 'service role and current lease token required' using errcode = '42501';
  end if;
  if p_error_code is not null and p_error_code not in ('garmin_auth_failed','garmin_rate_limited','garmin_unavailable','garmin_response_shape','garmin_result_limit','configuration_missing') then
    raise exception 'unsupported error code' using errcode = '22023';
  end if;
  update public.garmin_sync_state
     set last_successful_sync_at = case when p_success then now() else last_successful_sync_at end,
         last_error_code = case when p_success then null else p_error_code end,
         sync_lock_until = null,
         sync_lock_token = null,
         updated_at = now()
   where user_id = p_user_id
     and sync_lock_token = p_lock_token
     and sync_lock_until > now()
  returning true into v_finished;
  return coalesce(v_finished, false);
end;
$$;
revoke all on function public.finish_garmin_sync(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.finish_garmin_sync(uuid, uuid, boolean, text) to service_role;

create or replace function public.clear_garmin_data(p_user_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted bigint := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' or p_user_id is null then
    raise exception 'service role required' using errcode = '42501';
  end if;
  perform 1 from public.garmin_sync_state where user_id = p_user_id for update;
  if exists (select 1 from public.garmin_sync_state where user_id = p_user_id and sync_lock_until > now()) then
    raise exception 'Garmin sync is still running' using errcode = '55000';
  end if;
  delete from public.garmin_activity_imports where user_id = p_user_id;
  get diagnostics v_deleted = row_count;
  delete from public.garmin_sync_state where user_id = p_user_id;
  return v_deleted;
end;
$$;
revoke all on function public.clear_garmin_data(uuid) from public, anon, authenticated, service_role;
grant execute on function public.clear_garmin_data(uuid) to service_role;
