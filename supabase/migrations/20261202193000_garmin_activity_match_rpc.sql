-- Narrow, read-only access for Garmin duplicate matching.
-- This function is intentionally scoped to one owner and a bounded time range;
-- it avoids granting service_role broad SELECT access to public.activities.
begin;

create or replace function public.garmin_activity_match_candidates(
  p_user_id uuid,
  p_from timestamptz,
  p_until timestamptz
)
returns table (
  id uuid,
  activity_type text,
  activity_date timestamptz,
  distance_km numeric,
  distance numeric
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_user_id is null or p_from is null or p_until is null
     or p_until <= p_from or p_until - p_from > interval '369 days' then
    raise exception 'invalid Garmin activity match range' using errcode = '22023';
  end if;

  return query
  select a.id,
         a.activity_type,
         a.activity_date,
         nullif(to_jsonb(a) ->> 'distance_km', '')::numeric,
         nullif(to_jsonb(a) ->> 'distance', '')::numeric
    from public.activities as a
   where a.user_id = p_user_id
     and a.activity_date >= p_from
     and a.activity_date < p_until
   order by a.activity_date;
end;
$$;

revoke all on function public.garmin_activity_match_candidates(uuid, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.garmin_activity_match_candidates(uuid, timestamptz, timestamptz)
  to service_role;

commit;
