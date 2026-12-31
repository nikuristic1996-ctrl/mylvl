-- PROPOSAL ONLY – NOT A MIGRATION, NOT APPLIED. Lives outside supabase/migrations on purpose.
-- Apply only after explicit user approval; then copy it to supabase/migrations/<timestamp>_garmin_activity_sections.sql,
-- record the production version in supabase/production-migrations.json and keep its CI step.
--
-- Why: recognised sections of a recorded run (warm-up, fast sections, recoveries, cool-down) as input for the evaluation
-- of quality sessions. One small document per already imported Garmin activity: kinds, seconds, metres, reliability.
-- Not stored: the FIT file, positions, heart rate, times of day, device data.
-- Additive: no existing table, row, function, EXP or activity is changed; existing imports simply have no row here.
-- Deleting an import (clear_garmin_data) or the account deletes the row as well (on delete cascade).
-- Rollback: drop function public.store_garmin_activity_sections(uuid, text, jsonb); drop table public.garmin_activity_sections;
create table public.garmin_activity_sections (
  user_id uuid not null,
  provider_activity_id text not null,
  -- StoredSections of shared/domain/activitySections/handover.ts
  sections jsonb not null check (jsonb_typeof(sections) = 'object' and octet_length(sections::text) <= 20000),
  detection_version integer not null check (detection_version between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, provider_activity_id),
  foreign key (user_id, provider_activity_id) references public.garmin_activity_imports (user_id, provider_activity_id) on delete cascade
);
alter table public.garmin_activity_sections enable row level security;
revoke all on public.garmin_activity_sections from public, anon, authenticated, service_role;
grant select on public.garmin_activity_sections to authenticated, service_role;
create policy garmin_activity_sections_select_own on public.garmin_activity_sections
  for select to authenticated using ((select auth.uid()) = user_id);

-- Only write path. Idempotent: the same result again changes nothing; a result of an older version never replaces a newer one.
create function public.store_garmin_activity_sections(p_user_id uuid, p_provider_activity_id text, p_sections jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' or p_user_id is null then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_sections is null or jsonb_typeof(p_sections) <> 'object'
     or coalesce(jsonb_typeof(p_sections->'v'), '') <> 'number' or coalesce(p_sections->>'v', '') !~ '^[0-9]{1,4}$'
     or coalesce(jsonb_typeof(p_sections->'sections'), '') <> 'array' then
    raise exception 'invalid sections' using errcode = '22023';
  end if;
  if jsonb_array_length(p_sections->'sections') > 120 or exists (
    select 1 from jsonb_object_keys(p_sections) k where k not in ('v','status','source','reliability','pattern','reasons','sections'))
    or exists (select 1 from jsonb_array_elements(p_sections->'sections') s where jsonb_typeof(s) <> 'object') then
    raise exception 'invalid sections' using errcode = '22023';
  end if;
  -- Nothing but the agreed keys: no position, heart rate or text can be stored by mistake.
  if exists (select 1 from jsonb_array_elements(p_sections->'sections') s, jsonb_object_keys(s) k
              where k not in ('k','s','e','m','cut','int','tr','st','ts','tm')) then
    raise exception 'invalid sections' using errcode = '22023';
  end if;
  perform 1 from public.garmin_activity_imports
   where user_id = p_user_id and provider_activity_id = p_provider_activity_id and activity_type = 'running';
  if not found then
    raise exception 'unknown running activity' using errcode = 'P0002';
  end if;
  insert into public.garmin_activity_sections as t (user_id, provider_activity_id, sections, detection_version)
  values (p_user_id, p_provider_activity_id, p_sections, (p_sections->>'v')::integer)
  on conflict (user_id, provider_activity_id) do update
    set sections = excluded.sections, detection_version = excluded.detection_version, updated_at = now()
    where t.sections is distinct from excluded.sections and excluded.detection_version >= t.detection_version;
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;
revoke all on function public.store_garmin_activity_sections(uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.store_garmin_activity_sections(uuid, text, jsonb) to service_role;
