-- Additive operational diagnostics only. Existing Garmin rows are preserved.
alter table public.garmin_sync_state
  drop constraint if exists garmin_sync_state_last_error_code_check;

alter table public.garmin_sync_state
  add constraint garmin_sync_state_last_error_code_check
  check (last_error_code is null or last_error_code in (
    'garmin_auth_failed',
    'garmin_rate_limited',
    'garmin_unavailable',
    'garmin_response_shape',
    'garmin_result_limit',
    'configuration_missing',
    'garmin_token_unavailable',
    'garmin_activity_unavailable',
    'garmin_network_error',
    'garmin_timeout',
    'garmin_storage_error',
    'garmin_processing_error'
  ));

create or replace function public.finish_garmin_sync(
  p_user_id uuid,
  p_lock_token uuid,
  p_success boolean,
  p_error_code text default null
)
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
  if p_error_code is not null and p_error_code not in (
    'garmin_auth_failed',
    'garmin_rate_limited',
    'garmin_unavailable',
    'garmin_response_shape',
    'garmin_result_limit',
    'configuration_missing',
    'garmin_token_unavailable',
    'garmin_activity_unavailable',
    'garmin_network_error',
    'garmin_timeout',
    'garmin_storage_error',
    'garmin_processing_error'
  ) then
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
