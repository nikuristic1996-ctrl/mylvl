-- CREATE OR REPLACE preserves the existing trigger binding, owner and grants.
create or replace function public.resolve_activity_award_season()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_enabled boolean;
  v_anchor timestamptz;
  v_first_name text;
  v_index integer;
  v_number integer;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_key text;
  v_name text;
  v_season_id uuid;
begin
  select enabled, first_start_at, first_season_name
    into v_enabled, v_anchor, v_first_name
    from public.season_schedule_config where singleton = true;
  if not coalesce(v_enabled, false) or v_anchor is null or now() < v_anchor then
    new.season_id := null;
    return new;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(731904210);
  v_index := floor(extract(epoch from (now() - v_anchor)) / 7257600)::integer + 1;
  if v_index < 1 or v_index > 500 then
    raise exception 'Season schedule is outside the supported 500-season range';
  end if;

  for v_number in 1..v_index loop
    v_starts_at := v_anchor + ((v_number - 1) * interval '2016 hours');
    v_ends_at := v_starts_at + interval '2016 hours';
    v_key := 'season-' || pg_catalog.lpad(v_number::text, 2, '0');
    -- BEFORE INSERT runs before ON CONFLICT. Under the schedule lock, reuse
    -- only the exact scheduled window. Other windows still face the overlap guard.
    if exists (select from public.seasons s where s.season_key = v_key
               and s.starts_at = v_starts_at and s.ends_at = v_ends_at) then
      continue;
    end if;
    v_name := case when v_number = 1 then v_first_name
      else 'Season ' || pg_catalog.lpad(v_number::text, 2, '0') end;
    insert into public.seasons(season_key, name, starts_at, ends_at)
      values (v_key, v_name, v_starts_at, v_ends_at)
      on conflict (season_key) do nothing;
  end loop;

  select id into v_season_id from public.seasons
    where starts_at <= now() and now() < ends_at
    order by starts_at desc limit 1;
  if v_season_id is null then
    raise exception 'No season window is available for the current UTC time';
  end if;

  perform public.archive_ended_seasons();
  new.season_id := v_season_id;
  return new;
end;
$$;
