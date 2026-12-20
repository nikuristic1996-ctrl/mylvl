-- APPLIED TO PRODUCTION on 2026-12-20 as migration version 20261220184835 (Phase 9.5d.7a, R5). Exact copy of supabase/proposals/peki_scientific_server_9_5d5.sql at 7df9cac below this line; do not re-run.
-- PROPOSAL ONLY (Phase 9.5d.5, draft v3) – NOT A MIGRATION, NOT APPLIED. Lives outside supabase/migrations on purpose.
-- Replaces the 9.5d.2 draft (peki_plan_upgrade_9_5d2.sql, client-supplied documents via peki_upgrade_plan), which was
-- never applied. Needs explicit user approval before it is applied (CLAUDE.md: migrations only individually after
-- approval). After approval: copy to supabase/migrations/<timestamp>_peki_scientific_server.sql, apply that single
-- file, record the production version in supabase/production-migrations.json, then deploy the Edge Function
-- `peki-scientific` (separate approval). Applying it changes no existing row and activates nothing: mode = 'off'.
--
-- Purpose (Codex review P1/P2): the server is the only authority for scientific (2.x) Coach Peki plans.
--   1. Activation: peki_scientific_settings.mode ('off' default | 'pilot') AND an explicit per-account grant
--      (service_role only) AND the user's own opt-in (only possible after a grant). Kill switch: mode 'off' or a
--      revoked grant stops every new preview and every pending confirmation at once. No browser flag is involved.
--   2. Previews: the Edge Function computes and validates the complete next state with the shared domain modules and
--      stores it here (service_role, SECURITY DEFINER). Users have no table access. The browser never sends a plan.
--   3. Commit: peki_scientific_commit (service_role) writes exactly the stored next state after re-checking, under row
--      locks and in one transaction: replay (idempotent per request id), engine version, expiry and Europe/Zurich day,
--      access (kill switch), compare-and-swap against the state the preview was computed from, the activity basis
--      fingerprint (recomputed by peki_read_activity_basis), the link table and the structural document validation.
--      Every failure raises SQLSTATE MP4xx with the code as message (never class 40) and writes nothing.
--   4. Guard trigger on peki_coach_state (BEFORE INSERT OR UPDATE, every write path – PostgREST table writes,
--      peki_save_coach_state, peki_complete_linked_workout, peki_apply_adaptation/peki_revert_adaptation):
--      * a 2.x document is written only by peki_scientific_commit (per-transaction token bound to the preview row);
--      * otherwise a new 2.x plan or a change of a 2.x plan is refused, except workout status, a linked activity
--        (only with its peki_activity_links row, or – Phase 9.5d.6a – an eligible own Garmin history import
--        "garmin-import:<id>", each run at most once) and feedback – the completion/feedback path keeps working;
--      * a 2.x plan is never downgraded under the same planId (a new legacy plan with history is still allowed);
--      * every 2.x document written passes peki_scientific_document_errors (SQL mirror of planDocument.ts).
-- Not checked in SQL (by design): template variant segments and scientific dose rules that need the template library
-- (validated by the shared TypeScript core in the Edge Function before the preview is stored; afterwards the trigger
-- freezes every structural field of a 2.x plan).
-- New objects: 4 tables (RLS on, no grants for anon/authenticated/service_role), 14 functions (helpers owned by postgres,
-- no EXECUTE for clients). Changed object (Phase 9.5d.6a): public.peki_guard_plan_identity() gets one narrow case (first
-- planId of a legacy plan in the confirmed upgrade); owner, SECURITY INVOKER and grants unchanged. New permissions:
-- EXECUTE for authenticated on peki_scientific_status / peki_scientific_set_opt_in (own row only); EXECUTE for
-- service_role on the administration, preview and commit functions.
-- Rollback (in this order): drop trigger peki_coach_state_guard_scientific on public.peki_coach_state;
--   drop function public.peki_guard_scientific_state(), public.peki_scientific_commit(uuid,text,text),
--   public.peki_scientific_store_preview(uuid,text,text,jsonb,jsonb,timestamptz,text,text,date,timestamptz),
--   public.peki_scientific_set_mode(text,text), public.peki_scientific_set_grant(uuid,boolean,text),
--   public.peki_scientific_set_opt_in(boolean), public.peki_scientific_status(), public.peki_scientific_document_errors(jsonb,date),
--   public.peki_scientific_is_date(jsonb), public.peki_scientific_is_number(jsonb,numeric,numeric,boolean),
--   public.peki_scientific_require_service(), public.peki_scientific_access_of(uuid), public.peki_scientific_is_plan(jsonb),
--   public.peki_scientific_mask(jsonb);
--   drop table public.peki_scientific_previews, public.peki_scientific_access_log, public.peki_scientific_access,
--   public.peki_scientific_settings. Existing 2.x plans stay readable by the browser (display only).
--   Restore public.peki_guard_plan_identity() from supabase/migrations/20261210120000_peki_adaptation_safety.sql
--   (re-run its "create or replace function public.peki_guard_plan_identity()" block, owner and revoke lines):
--   this proposal adds one narrow case to it (Phase 9.5d.6a, first planId in the confirmed upgrade).

-- The 9.5d.2 draft is withdrawn (no-op where it was never applied).
drop trigger if exists peki_coach_state_guard_scientific_revision on public.peki_coach_state;
drop function if exists public.peki_guard_scientific_revision();
drop function if exists public.peki_upgrade_plan(jsonb, jsonb, text);

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.peki_scientific_settings (
  id boolean primary key default true check (id),
  mode text not null default 'off' check (mode in ('off', 'pilot')),
  updated_at timestamptz not null default now(),
  updated_by text not null default 'migration' check (length(updated_by) between 1 and 80)
);
insert into public.peki_scientific_settings(id) values (true) on conflict (id) do nothing;

create table if not exists public.peki_scientific_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted boolean not null default false,
  granted_at timestamptz,
  granted_by text check (granted_by is null or length(granted_by) between 1 and 80),
  opted_in_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz not null default now(),
  check (opted_in_at is null or granted)
);

create table if not exists public.peki_scientific_access_log (
  id bigint generated always as identity primary key,
  user_id uuid,
  event text not null check (event in ('mode_off', 'mode_pilot', 'grant', 'revoke', 'opt_in', 'opt_out')),
  actor text not null check (length(actor) between 1 and 80),
  created_at timestamptz not null default now()
);

create table if not exists public.peki_scientific_previews (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id text not null check (request_id ~ '^[A-Za-z0-9_-]{8,80}$'),
  kind text not null check (kind in ('create', 'upgrade', 'revision', 'undo')),
  expected_state jsonb,
  next_state jsonb not null check (jsonb_typeof(next_state) = 'object'),
  basis_since timestamptz not null,
  basis_fingerprint text not null check (length(basis_fingerprint) between 8 and 80),
  engine_version text not null check (engine_version ~ '^2\.\d+\.\d+$'),
  preview_day date not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  commit_token uuid,
  primary key (user_id, request_id)
);
create index if not exists peki_scientific_previews_expiry on public.peki_scientific_previews (expires_at);

alter table public.peki_scientific_settings enable row level security;
alter table public.peki_scientific_access enable row level security;
alter table public.peki_scientific_access_log enable row level security;
alter table public.peki_scientific_previews enable row level security;
revoke all on public.peki_scientific_settings, public.peki_scientific_access, public.peki_scientific_access_log,
  public.peki_scientific_previews from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Structural validation (SQL mirror of shared/domain/peki/scientific/planDocument.ts)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.peki_scientific_is_date(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null or jsonb_typeof(p) is distinct from 'string' or (p #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then
    return false;
  end if;
  return to_char(to_date(p #>> '{}', 'YYYY-MM-DD'), 'YYYY-MM-DD') = (p #>> '{}');
exception when others then
  return false;
end;
$$;

-- Number (optionally integer) within [lo, hi]. JSON has no NaN/Infinity; strings, null and booleans are refused.
create or replace function public.peki_scientific_is_number(p jsonb, lo numeric, hi numeric, integer_only boolean default false)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null and jsonb_typeof(p) = 'number' and (p::text)::numeric between lo and hi
     and (not integer_only or (p::text)::numeric = trunc((p::text)::numeric))
$$;

create or replace function public.peki_scientific_document_errors(p_state jsonb, p_today date)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_plan jsonb;
  v_profile jsonb;
  v_sci jsonb;
  v_distance numeric;
  v_max_seconds integer;
  v_max_km numeric;
  v_max_quality integer := 1800;  -- H.qualityTimeCaps X per-workout cap (30 min)
  v_event date;
  v_created date;
  v_window_start date;
  v_week jsonb;
  v_start date;
  v_w jsonb;
  v_s jsonb;
  v_ids text[] := '{}';
  v_adapted text[];
  v_races integer := 0;
  v_date date;
  v_race boolean;
  v_sum integer;
  v_work integer;
  v_seg jsonb;
  v_days text;
  v_count integer;
begin
  if p_state is null or jsonb_typeof(p_state) is distinct from 'object' or p_state->'schemaVersion' is distinct from '1'::jsonb
     or jsonb_typeof(p_state->'plan') is distinct from 'object'
     or (p_state ? 'history' and jsonb_typeof(p_state->'history') is distinct from 'array') then
    return 'document_shape';
  end if;
  v_plan := p_state->'plan';
  v_sci := v_plan->'scientific';
  if jsonb_typeof(v_plan->'engineVersion') is distinct from 'string' or v_plan->>'engineVersion' !~ '^2\.\d+\.\d+$'
     or jsonb_typeof(v_sci) is distinct from 'object' or (v_sci->'engineVersion') is distinct from (v_plan->'engineVersion')
     or not public.peki_scientific_is_number(v_sci->'revision', 0, 10000, true) then
    return 'engine_version';
  end if;
  -- Production-only restriction (not in the TypeScript mirror): a stored plan was built by the server pilot or under
  -- a release approval, never by the synthetic test context.
  if (v_sci->>'policy') is null or (v_sci->>'policy') not in ('pilot', 'approved') then
    return 'engine_version';
  end if;
  if jsonb_typeof(v_plan->'planId') is distinct from 'string'
     or v_plan->>'planId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or jsonb_typeof(v_plan->'createdAt') is distinct from 'string' or length(v_plan->>'createdAt') > 40 then
    return 'plan_identity';
  end if;
  begin
    v_created := ((v_plan->>'createdAt')::timestamptz at time zone 'Europe/Zurich')::date;
  exception when others then
    return 'plan_identity';
  end;
  v_profile := v_plan->'profile';
  if jsonb_typeof(v_profile) is distinct from 'object' or jsonb_typeof(v_profile->'distanceKm') is distinct from 'number' then
    return 'profile_invalid';
  end if;
  v_distance := (v_profile->>'distanceKm')::numeric;
  -- H.longRunAbsoluteCaps (X level) and H.marathonTrainingOuterDistanceKm, as in workoutBounds().
  case v_distance
    when 5 then v_max_seconds := 5400; v_max_km := 15;
    when 10 then v_max_seconds := 6300; v_max_km := 17;
    when 21.0975 then v_max_seconds := 8700; v_max_km := 24;
    when 42.195 then v_max_seconds := 10800; v_max_km := 32;
    else return 'profile_invalid';
  end case;
  if not public.peki_scientific_is_date(v_profile->'eventDate')
     or jsonb_typeof(v_profile->'eventName') is distinct from 'string' or length(v_profile->>'eventName') > 120 then
    return 'profile_invalid';
  end if;
  foreach v_days in array array['trainingDays', 'footballDays', 'footballMatchDays', 'otherSportDays'] loop
    if v_profile->v_days is null or v_profile->v_days = 'null'::jsonb then
      if v_days = 'trainingDays' then return 'profile_invalid'; end if;
      continue;
    end if;
    if jsonb_typeof(v_profile->v_days) is distinct from 'array' or jsonb_array_length(v_profile->v_days) > 7
       or (v_days = 'trainingDays' and jsonb_array_length(v_profile->v_days) = 0)
       or exists (select 1 from jsonb_array_elements(v_profile->v_days) d where not public.peki_scientific_is_number(d, 0, 6, true))
       or (select count(distinct d::text) from jsonb_array_elements(v_profile->v_days) d) <> jsonb_array_length(v_profile->v_days) then
      return 'profile_invalid';
    end if;
  end loop;
  v_event := (v_profile->>'eventDate')::date;
  if jsonb_typeof(v_plan->'weeks') is distinct from 'array' or jsonb_array_length(v_plan->'weeks') not between 1 and 80
     or jsonb_typeof(v_plan->'adjustments') is distinct from 'array' or jsonb_typeof(v_plan->'warnings') is distinct from 'array' then
    return 'document_shape';
  end if;
  select coalesce(array_agg(array_to_string((string_to_array(e->>'id', ':'))[4:array_length(string_to_array(e->>'id', ':'), 1) - 1], ':')), '{}')
    into v_adapted
    from jsonb_array_elements(v_plan->'adjustments') e
   where jsonb_typeof(e) = 'object' and split_part(e->>'id', ':', 1) = 'peki-adapt' and array_length(string_to_array(e->>'id', ':'), 1) >= 5;
  v_window_start := v_created - 7;

  for v_week in select value from jsonb_array_elements(v_plan->'weeks') loop
    if jsonb_typeof(v_week) is distinct from 'object' or not public.peki_scientific_is_number(v_week->'number', 1, 200, true)
       or not public.peki_scientific_is_date(v_week->'startsOn') or jsonb_typeof(v_week->'workouts') is distinct from 'array'
       or jsonb_array_length(v_week->'workouts') > 14 then
      return 'week_invalid';
    end if;
    v_start := (v_week->>'startsOn')::date;
    for v_w in select value from jsonb_array_elements(v_week->'workouts') loop
      if jsonb_typeof(v_w) is distinct from 'object' then return 'workout_shape'; end if;
      if jsonb_typeof(v_w->'id') is distinct from 'string' or v_w->>'id' !~ '^[A-Za-z0-9:._-]{1,180}$' then return 'workout_id'; end if;
      if (v_w->>'id') = any(v_ids) then return 'duplicate_workout_id'; end if;
      v_ids := v_ids || (v_w->>'id');
      if not public.peki_scientific_is_date(v_w->'date') then return 'workout_date'; end if;
      v_date := (v_w->>'date')::date;
      if v_date < v_start or v_date > v_start + 6 or v_date > v_event then return 'workout_outside_plan_window'; end if;
      if (v_w->>'kind') is null or jsonb_typeof(v_w->'kind') is distinct from 'string' or (v_w->>'kind') not in ('easy', 'quality', 'long', 'race') then return 'workout_kind'; end if;
      if (v_w->>'status') is null or jsonb_typeof(v_w->'status') is distinct from 'string' or (v_w->>'status') not in ('planned', 'completed', 'missed') then return 'workout_status'; end if;
      if jsonb_typeof(v_w->'title') is distinct from 'string' or length(v_w->>'title') > 200
         or jsonb_typeof(v_w->'structure') is distinct from 'string' or length(v_w->>'structure') > 2000
         or jsonb_typeof(v_w->'effort') is distinct from 'string' or length(v_w->>'effort') > 200
         or jsonb_typeof(v_w->'purpose') is distinct from 'string' or length(v_w->>'purpose') > 500 then
        return 'workout_shape';
      end if;
      if v_w ? 'linkedActivityId' and (jsonb_typeof(v_w->'linkedActivityId') is distinct from 'string'
         or v_w->>'linkedActivityId' !~ '^[A-Za-z0-9:._-]{1,180}$' or (v_w->>'status') <> 'completed') then
        return 'workout_link';
      end if;
      if v_w ? 'feedback' then
        if (v_w->>'status') = 'planned' or jsonb_typeof(v_w->'feedback') is distinct from 'object'
           or exists (select 1 from jsonb_object_keys(v_w->'feedback') k where k not in ('rpe', 'recovery', 'pain', 'note', 'savedAt'))
           or not public.peki_scientific_is_number(v_w->'feedback'->'rpe', 1, 10, true)
           or coalesce(v_w->'feedback'->>'recovery', '') not in ('fresh', 'normal', 'tired', 'very_tired')
           or jsonb_typeof(v_w->'feedback'->'recovery') is distinct from 'string'
           or coalesce(v_w->'feedback'->>'pain', '') not in ('none', 'mild', 'affects_workout')
           or jsonb_typeof(v_w->'feedback'->'pain') is distinct from 'string'
           or jsonb_typeof(v_w->'feedback'->'savedAt') is distinct from 'string' or length(v_w->'feedback'->>'savedAt') > 40
           or (v_w->'feedback' ? 'note' and (jsonb_typeof(v_w->'feedback'->'note') is distinct from 'string' or length(v_w->'feedback'->>'note') > 500)) then
          return 'workout_feedback';
        end if;
        begin
          perform (v_w->'feedback'->>'savedAt')::timestamptz;
        exception when others then
          return 'workout_feedback';
        end;
      end if;
      if not public.peki_scientific_is_number(v_w->'distanceKm', 0, 60)
         or (v_w ? 'durationMinutes' and not public.peki_scientific_is_number(v_w->'durationMinutes', 0, 360)) then
        return 'workout_number';
      end if;
      v_race := (v_w->>'kind') = 'race';
      if v_race then v_races := v_races + 1; end if;
      if v_w ? 'scientific' then
        v_s := v_w->'scientific';
        if v_date < v_window_start then return 'workout_outside_plan_window'; end if;
        if jsonb_typeof(v_s) is distinct from 'object' or jsonb_typeof(v_s->'templateId') is distinct from 'string'
           or v_s->>'templateId' !~ '^W(0[1-9]|1[0-9]|2[0-4])$' or jsonb_typeof(v_s->'variant') is distinct from 'string'
           or length(v_s->>'variant') not between 1 and 40 or jsonb_typeof(v_s->'templateVersion') is distinct from 'string' then
          return 'workout_template';
        end if;
        if ((v_s->>'templateId') = 'W24') is distinct from v_race then return 'race_invalid'; end if;
        if jsonb_typeof(v_s->'segments') is distinct from 'array' or jsonb_array_length(v_s->'segments') not between 1 and 80 then
          return 'workout_segments';
        end if;
        v_sum := 0; v_work := 0;
        for v_seg in select value from jsonb_array_elements(v_s->'segments') loop
          if jsonb_typeof(v_seg) is distinct from 'object'
             or coalesce(v_seg->>'part', '') not in ('warmup', 'work', 'recover', 'cooldown', 'walk', 'easy', 'rest', 'event')
             or coalesce(v_seg->>'zone', '') not in ('walk', 'easy', 'moderate', 'threshold', 'fastAerobic', 'racePace', 'strides', 'none', 'race')
             or not public.peki_scientific_is_number(v_seg->'seconds', case when v_race and v_seg->>'part' = 'event' then 0 else 1 end, 14400, true)
             or jsonb_typeof(v_seg->'rpe') is distinct from 'array' or jsonb_array_length(v_seg->'rpe') <> 2
             or not public.peki_scientific_is_number(v_seg->'rpe'->0, 0, 10) or not public.peki_scientific_is_number(v_seg->'rpe'->1, 0, 10)
             or (v_seg->'rpe'->>0)::numeric > (v_seg->'rpe'->>1)::numeric
             or (v_seg ? 'rep' and not public.peki_scientific_is_number(v_seg->'rep', 1, 50, true)) then
            return 'workout_segments';
          end if;
          v_sum := v_sum + (v_seg->>'seconds')::integer;
          if v_seg->>'part' = 'work' and v_seg->>'zone' in ('threshold', 'fastAerobic', 'racePace', 'moderate', 'strides') then
            v_work := v_work + (v_seg->>'seconds')::integer;
          end if;
        end loop;
        if not public.peki_scientific_is_number(v_s->'durationSeconds', 0, 86400, true) or (v_s->>'durationSeconds')::integer <> v_sum
           or not public.peki_scientific_is_number(v_s->'qualityWorkSeconds', 0, 86400, true) or (v_s->>'qualityWorkSeconds')::integer <> v_work then
          return 'workout_dose';
        end if;
        if coalesce(v_s->>'load', '') not in ('low', 'moderate', 'demanding', 'high')
           or coalesce(v_s->>'status', '') not in ('active', 'provisional', 'reviewRequired')
           or jsonb_typeof(v_s->'reasonCodes') is distinct from 'array' or jsonb_array_length(v_s->'reasonCodes') > 40
           or exists (select 1 from jsonb_array_elements(v_s->'reasonCodes') r where jsonb_typeof(r) is distinct from 'string' or length(r #>> '{}') > 60) then
          return 'workout_template';
        end if;
        if v_race then
          if v_date <> v_event or (v_s->>'durationSeconds')::integer <> 0 then return 'race_invalid'; end if;
          continue;
        end if;
        if (v_s->>'durationSeconds')::integer > v_max_seconds or (v_s->>'qualityWorkSeconds')::integer > v_max_quality
           or (v_w->>'distanceKm')::numeric > least(v_max_km, 42.194) then
          return 'workout_dose';
        end if;
        if v_w ? 'durationMinutes' and abs((v_w->>'durationMinutes')::numeric * 60 - (v_s->>'durationSeconds')::numeric) > 60 then
          return 'workout_dose';
        end if;
        if v_s ? 'distanceBandKm' then
          if jsonb_typeof(v_s->'distanceBandKm') is distinct from 'object'
             or not public.peki_scientific_is_number(v_s->'distanceBandKm'->'min', 0, least(v_max_km, 42.194))
             or not public.peki_scientific_is_number(v_s->'distanceBandKm'->'max', 0, least(v_max_km, 42.194))
             or (v_s->'distanceBandKm'->>'min')::numeric > (v_s->'distanceBandKm'->>'max')::numeric
             or (v_w->>'distanceKm')::numeric > (v_s->'distanceBandKm'->>'max')::numeric + 0.05 then
            return 'workout_dose';
          end if;
        elsif (v_w->>'distanceKm')::numeric <> 0 then
          return 'workout_dose';
        end if;
        if v_s ? 'paceBand' and (jsonb_typeof(v_s->'paceBand') is distinct from 'object'
           or not public.peki_scientific_is_number(v_s->'paceBand'->'min', 120, 1200, true)
           or not public.peki_scientific_is_number(v_s->'paceBand'->'max', 120, 1200, true)
           or (v_s->'paceBand'->>'min')::numeric > (v_s->'paceBand'->>'max')::numeric) then
          return 'workout_number';
        end if;
      else
        -- Kept 1.x workouts are protected history only (past, done, linked, with feedback or a legacy adaptation).
        if not (v_date <= p_today or (v_w->>'status') <> 'planned' or v_w ? 'feedback' or v_w ? 'linkedActivityId' or (v_w->>'id') = any(v_adapted)) then
          return 'legacy_workout_open';
        end if;
        if v_race then return 'race_invalid'; end if;
      end if;
    end loop;
  end loop;
  if v_races <> 1 then return 'race_invalid'; end if;
  return null;
exception when others then
  return 'document_shape';
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Access (activation, opt-in, kill switch)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.peki_scientific_require_service()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
              nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role') is distinct from 'service_role' then
    raise exception 'server role required' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.peki_scientific_access_of(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'mode', s.mode,
    'granted', coalesce(a.granted and a.revoked_at is null, false),
    'opted_in', coalesce(a.granted and a.revoked_at is null and a.opted_in_at is not null, false))
    from public.peki_scientific_settings s
    left join public.peki_scientific_access a on a.user_id = p_user_id
   where s.id
$$;

create or replace function public.peki_scientific_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  return public.peki_scientific_access_of(auth.uid());
end;
$$;

create or replace function public.peki_scientific_set_opt_in(p_opt_in boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_opt_in is null then
    raise exception 'invalid opt-in' using errcode = '22023';
  end if;
  update public.peki_scientific_access
     set opted_in_at = case when p_opt_in then coalesce(opted_in_at, now()) else null end, updated_at = now()
   where user_id = v_user and granted and revoked_at is null;
  if not found then
    raise exception 'not_granted' using errcode = 'MP403';
  end if;
  insert into public.peki_scientific_access_log(user_id, event, actor) values (v_user, case when p_opt_in then 'opt_in' else 'opt_out' end, 'user');
  return public.peki_scientific_access_of(v_user);
end;
$$;

create or replace function public.peki_scientific_set_grant(p_user_id uuid, p_granted boolean, p_actor text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.peki_scientific_require_service();
  if p_user_id is null or p_granted is null or p_actor is null or length(p_actor) not between 1 and 80 then
    raise exception 'invalid grant request' using errcode = '22023';
  end if;
  if p_granted then
    insert into public.peki_scientific_access(user_id, granted, granted_at, granted_by, opted_in_at, revoked_at, updated_at)
    values (p_user_id, true, now(), p_actor, null, null, now())
    on conflict (user_id) do update set granted = true, granted_at = now(), granted_by = p_actor, revoked_at = null, updated_at = now();
  else
    -- Revoking also removes the opt-in: a later grant needs a fresh, explicit opt-in.
    update public.peki_scientific_access set granted = false, opted_in_at = null, revoked_at = now(), updated_at = now() where user_id = p_user_id;
  end if;
  insert into public.peki_scientific_access_log(user_id, event, actor) values (p_user_id, case when p_granted then 'grant' else 'revoke' end, p_actor);
  return public.peki_scientific_access_of(p_user_id);
end;
$$;

create or replace function public.peki_scientific_set_mode(p_mode text, p_actor text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.peki_scientific_require_service();
  if p_mode is null or p_mode not in ('off', 'pilot') or p_actor is null or length(p_actor) not between 1 and 80 then
    raise exception 'invalid mode request' using errcode = '22023';
  end if;
  update public.peki_scientific_settings set mode = p_mode, updated_at = now(), updated_by = p_actor where id;
  insert into public.peki_scientific_access_log(user_id, event, actor) values (null, 'mode_' || p_mode, p_actor);
  return p_mode;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Preview store and commit (service_role only; called by the Edge Function peki-scientific)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.peki_scientific_store_preview(
  p_user_id uuid, p_request_id text, p_kind text, p_expected_state jsonb, p_next_state jsonb,
  p_basis_since timestamptz, p_basis_fingerprint text, p_engine_version text, p_preview_day date, p_expires_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/Zurich')::date;
  v_access jsonb;
  v_error text;
begin
  perform public.peki_scientific_require_service();
  if p_user_id is null or p_request_id is null or p_request_id !~ '^[A-Za-z0-9_-]{8,80}$'
     or p_kind is null or p_kind not in ('create', 'upgrade', 'revision', 'undo')
     or p_engine_version is null or p_engine_version !~ '^2\.\d+\.\d+$'
     or p_next_state is null or octet_length(p_next_state::text) > 2000000
     or p_basis_since is null or p_basis_since < now() - interval '120 days' or p_basis_since > now()
     or p_basis_fingerprint is null or length(p_basis_fingerprint) not between 8 and 80
     or p_preview_day is distinct from v_today
     or p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '31 minutes'
     or (p_next_state->'plan'->>'engineVersion') is distinct from p_engine_version then
    raise exception 'invalid preview' using errcode = '22023';
  end if;
  v_access := public.peki_scientific_access_of(p_user_id);
  if v_access->>'mode' is distinct from 'pilot' or (v_access->'granted') is distinct from 'true'::jsonb or (v_access->'opted_in') is distinct from 'true'::jsonb then
    raise exception 'not_enabled' using errcode = 'MP403';
  end if;
  v_error := public.peki_scientific_document_errors(p_next_state, v_today);
  if v_error is not null then
    raise exception 'rejected' using errcode = 'MP422', detail = v_error;
  end if;
  -- Housekeeping for this user only: previews older than a day are no longer needed for replays.
  delete from public.peki_scientific_previews where user_id = p_user_id and expires_at < now() - interval '1 day';
  insert into public.peki_scientific_previews(user_id, request_id, kind, expected_state, next_state, basis_since, basis_fingerprint,
                                               engine_version, preview_day, expires_at)
  values (p_user_id, p_request_id, p_kind, p_expected_state, p_next_state, p_basis_since, p_basis_fingerprint,
          p_engine_version, p_preview_day, p_expires_at)
  on conflict (user_id, request_id) do nothing;
  return case when found then 'stored' else 'duplicate' end;
end;
$$;

create or replace function public.peki_scientific_commit(p_user_id uuid, p_request_id text, p_engine_version text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_preview public.peki_scientific_previews%rowtype;
  v_current jsonb;
  v_exists boolean;
  v_access jsonb;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
  v_token uuid;
  v_bad integer;
begin
  perform public.peki_scientific_require_service();
  if p_user_id is null or p_request_id is null or p_request_id !~ '^[A-Za-z0-9_-]{8,80}$' or p_engine_version is null then
    raise exception 'not_found' using errcode = 'MP404';
  end if;
  -- Lock order everywhere: preview row, then state row.
  select * into v_preview from public.peki_scientific_previews
   where user_id = p_user_id and request_id = p_request_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'MP404';
  end if;
  select state, true into v_current, v_exists from public.peki_coach_state where user_id = p_user_id for update;
  if v_preview.consumed_at is not null then
    return jsonb_build_object('state', v_current, 'replayed', true);
  end if;
  if v_preview.engine_version is distinct from p_engine_version then
    raise exception 'engine_version' using errcode = 'MP409';
  end if;
  if now() > v_preview.expires_at or v_preview.preview_day is distinct from v_today then
    raise exception 'expired' using errcode = 'MP410';
  end if;
  v_access := public.peki_scientific_access_of(p_user_id);
  if v_access->>'mode' is distinct from 'pilot' or (v_access->'granted') is distinct from 'true'::jsonb or (v_access->'opted_in') is distinct from 'true'::jsonb then
    raise exception 'not_enabled' using errcode = 'MP403';
  end if;
  if v_current is distinct from v_preview.expected_state then
    raise exception 'stale_state' using errcode = 'MP409';
  end if;
  if (public.peki_read_activity_basis(p_user_id, v_preview.basis_since)->>'fingerprint') is distinct from v_preview.basis_fingerprint then
    raise exception 'stale_basis' using errcode = 'MP409';
  end if;
  -- Linked workouts of the same plan stay byte-identical (CAS covers the state; this covers the link table).
  -- Same plan: same planId, or (Phase 9.5d.6a) the first planId assigned by an upgrade of a plan saved without one.
  if (v_preview.expected_state->'plan'->>'planId') is not distinct from (v_preview.next_state->'plan'->>'planId')
     or (v_preview.kind = 'upgrade' and not (v_preview.expected_state->'plan') ? 'planId'
         and (v_preview.expected_state->'plan'->'createdAt') is not distinct from (v_preview.next_state->'plan'->'createdAt')) then
    select count(*) into v_bad
      from public.peki_activity_links l
      join lateral (select o from jsonb_array_elements(v_preview.expected_state->'plan'->'weeks') w, jsonb_array_elements(w->'workouts') o
                     where o->>'id' = l.workout_id) old on true
     where l.user_id = p_user_id
       and not exists (select 1 from jsonb_array_elements(v_preview.next_state->'plan'->'weeks') nw, jsonb_array_elements(nw->'workouts') n
                        where n->>'id' = l.workout_id and n = old.o);
    if v_bad > 0 then
      raise exception 'stale_links' using errcode = 'MP409';
    end if;
  end if;
  if public.peki_scientific_document_errors(v_preview.next_state, v_today) is not null then
    raise exception 'rejected' using errcode = 'MP422';
  end if;
  v_token := gen_random_uuid();
  update public.peki_scientific_previews set commit_token = v_token where user_id = p_user_id and request_id = p_request_id;
  perform set_config('mylvl.peki_scientific_commit', v_token::text, true);
  begin
    if v_exists then
      update public.peki_coach_state set state = v_preview.next_state where user_id = p_user_id;
    else
      insert into public.peki_coach_state(user_id, state) values (p_user_id, v_preview.next_state);
    end if;
  exception when unique_violation then
    raise exception 'stale_state' using errcode = 'MP409';
  end;
  perform set_config('mylvl.peki_scientific_commit', '', true);
  update public.peki_scientific_previews set consumed_at = now(), commit_token = null where user_id = p_user_id and request_id = p_request_id;
  return jsonb_build_object('state', v_preview.next_state, 'replayed', false);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Guard trigger: every write path of peki_coach_state
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.peki_scientific_is_plan(p_plan jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  -- Never NULL (a NULL here would turn the guard's branches around): a missing plan or key is "not scientific".
  select coalesce(jsonb_typeof(p_plan) = 'object'
    and (jsonb_typeof(p_plan->'scientific') is not distinct from 'object' or coalesce(p_plan->>'engineVersion', '') ~ '^2\.'), false)
$$;

-- The state without the fields the completion/feedback path may change.
create or replace function public.peki_scientific_mask(p_state jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  -- The adjustment log is checked separately (append-only audit entries, see peki_guard_scientific_state).
  select jsonb_set(jsonb_set(p_state, '{plan,adjustments}', 'null'::jsonb), '{plan,weeks}', coalesce((
    select jsonb_agg(jsonb_set(w, '{workouts}', coalesce((
      select jsonb_agg(o - array['status', 'linkedActivityId', 'feedback'] order by i) from jsonb_array_elements(w->'workouts') with ordinality x(o, i)), '[]'::jsonb)) order by j)
      from jsonb_array_elements(p_state->'plan'->'weeks') with ordinality y(w, j)), '[]'::jsonb))
$$;

-- SECURITY DEFINER: the checks must not depend on the writing role's grants (the preview table has none for users);
-- every lookup is filtered by new.user_id.
create or replace function public.peki_guard_scientific_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := coalesce(current_setting('mylvl.peki_scientific_commit', true), '');
  v_new_plan jsonb := new.state->'plan';
  v_old_plan jsonb := case when tg_op = 'UPDATE' then old.state->'plan' else null end;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
  v_error text;
  v_bad integer;
  v_old_adj jsonb;
  v_new_adj jsonb;
  v_entry jsonb;
  v_status_changed boolean;
begin
  if v_token <> '' then
    if exists (select 1 from public.peki_scientific_previews p
                where p.user_id = new.user_id and p.commit_token::text = v_token and p.consumed_at is null and p.next_state = new.state
                  -- Phase 9.5d.6a: a first planId (plan saved without one, same createdAt) only through a confirmed
                  -- upgrade of exactly the stored legacy document; an existing planId never changes here.
                  and (v_old_plan is null or not (jsonb_typeof(v_old_plan) = 'object' and not v_old_plan ? 'planId' and v_new_plan ? 'planId'
                                                   and (v_old_plan->'createdAt') is not distinct from (v_new_plan->'createdAt'))
                       or (p.kind = 'upgrade' and p.expected_state = old.state and not public.peki_scientific_is_plan(v_old_plan)
                           and public.peki_scientific_is_plan(v_new_plan)))) then
      return new;  -- the commit function validated this exact document
    end if;
    raise exception 'scientific plans are only written through peki_scientific_commit' using errcode = '22023';
  end if;
  if not public.peki_scientific_is_plan(v_new_plan) then
    if public.peki_scientific_is_plan(v_old_plan) and (v_old_plan->'planId') is not distinct from (v_new_plan->'planId') then
      raise exception 'a scientific plan is not downgraded' using errcode = '22023';
    end if;
    return new;
  end if;
  if not public.peki_scientific_is_plan(v_old_plan) or (v_old_plan->'planId') is distinct from (v_new_plan->'planId') then
    raise exception 'scientific plans are only created through peki_scientific_commit' using errcode = '22023';
  end if;
  if public.peki_scientific_mask(old.state) is distinct from public.peki_scientific_mask(new.state) then
    raise exception 'a scientific plan only changes workout status, links and feedback outside peki_scientific_commit' using errcode = '22023';
  end if;
  -- Adjustment log: existing entries stay exactly; the regular status actions (missed, missed undone, self-reported
  -- completion) may append one audit entry together with a status change. Its id is a UUID, so it never looks like a
  -- reserved peki-adapt:/peki-revision:/peki-upgrade: entry (protected history, undo, upgrade).
  v_old_adj := v_old_plan->'adjustments';
  v_new_adj := v_new_plan->'adjustments';
  select exists (
    select 1 from jsonb_array_elements(v_old_plan->'weeks') ow, jsonb_array_elements(ow->'workouts') o,
                  jsonb_array_elements(v_new_plan->'weeks') nw, jsonb_array_elements(nw->'workouts') n
     where n->>'id' = o->>'id' and (n->'status') is distinct from (o->'status')) into v_status_changed;
  if jsonb_typeof(v_old_adj) is distinct from 'array' or jsonb_typeof(v_new_adj) is distinct from 'array'
     or jsonb_array_length(v_new_adj) not between jsonb_array_length(v_old_adj) and jsonb_array_length(v_old_adj) + 1
     or (select coalesce(jsonb_agg(e order by i), '[]'::jsonb) from jsonb_array_elements(v_new_adj) with ordinality x(e, i)
          where i <= jsonb_array_length(v_old_adj)) is distinct from v_old_adj then
    raise exception 'the adjustment log of a scientific plan is append-only' using errcode = '22023';
  end if;
  if jsonb_array_length(v_new_adj) > jsonb_array_length(v_old_adj) then
    v_entry := v_new_adj->-1;
    if not v_status_changed or jsonb_typeof(v_entry) is distinct from 'object'
       or (select array_agg(k order by k) from jsonb_object_keys(v_entry) k) is distinct from array['change', 'createdAt', 'id', 'reason']
       or jsonb_typeof(v_entry->'id') is distinct from 'string' or v_entry->>'id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or jsonb_typeof(v_entry->'createdAt') is distinct from 'string' or length(v_entry->>'createdAt') > 40
       or v_entry->>'createdAt' !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$'
       or not pg_input_is_valid(v_entry->>'createdAt', 'timestamptz')
       or jsonb_typeof(v_entry->'reason') is distinct from 'string'
       or v_entry->>'reason' not in ('missed', 'missed_undone', 'keep_plan', 'reduce_upcoming', 'stop_and_review')
       or jsonb_typeof(v_entry->'change') is distinct from 'string' or length(v_entry->>'change') > 2000 then
      raise exception 'only one checked audit entry may accompany a workout status change' using errcode = '22023';
    end if;
  end if;
  -- A link is never changed or removed; a linked workout stays completed. A new link is accepted in two forms:
  --  * a MYLVL activity (uuid): its row in peki_activity_links (written first by peki_complete_linked_workout in the
  --    same transaction) must exist;
  --  * a Garmin history import ("garmin-import:" || provider_activity_id, Phase 9.5d.6a): the user's own import row
  --    must exist and be eligible exactly as the client's run selection (pekiRunEligibility.ts) requires – running,
  --    complete, plausible, not merged into a MYLVL activity (then that activity is linked instead), no duplicate
  --    signal, no unlinked MYLVL run on the same Europe/Zurich day that looks like the same run, not in the future.
  --    No activity row is created and no EXP is involved.
  select count(*) into v_bad
    from jsonb_array_elements(v_old_plan->'weeks') ow, jsonb_array_elements(ow->'workouts') o
    join lateral (select n from jsonb_array_elements(v_new_plan->'weeks') nw, jsonb_array_elements(nw->'workouts') n where n->>'id' = o->>'id') nn on true
   where (o ? 'linkedActivityId' and ((nn.n->'linkedActivityId') is distinct from (o->'linkedActivityId') or nn.n->>'status' <> 'completed'))
      or (not o ? 'linkedActivityId' and nn.n ? 'linkedActivityId' and nn.n->>'linkedActivityId' not like 'garmin-import:%' and not exists (
            select 1 from public.peki_activity_links l
             where l.user_id = new.user_id and l.workout_id = nn.n->>'id' and l.activity_id::text = nn.n->>'linkedActivityId'))
      or (not o ? 'linkedActivityId' and nn.n->>'linkedActivityId' like 'garmin-import:%' and not exists (
            select 1 from public.garmin_activity_imports i
             cross join lateral (select coalesce(i.duration_seconds, i.moving_duration_seconds, i.elapsed_duration_seconds) / 60.0 as minutes,
                                        i.distance_meters / 1000.0 as km,
                                        (i.started_at at time zone 'Europe/Zurich')::date as day) m
             where i.user_id = new.user_id
               and 'garmin-import:' || i.provider_activity_id = nn.n->>'linkedActivityId'
               and lower(i.activity_type) = 'running'
               and i.data_quality = 'complete'
               and i.linked_activity_id is null
               and coalesce(i.possible_duplicate_count, 0) = 0
               and coalesce(i.exp_award_status, '') not in ('duplicate_review', 'duplicate_suppressed')
               and m.day <= v_today
               and m.km between 0.2 and 100 and m.minutes > 0 and m.minutes <= 600
               and m.minutes / m.km between 2.5 and 20
               and not exists (
                 select 1 from public.activities a
                  where a.user_id = new.user_id and lower(a.activity_type) = 'running'
                    and a.validation_status not in ('rejected', 'demo')
                    and (a.activity_date at time zone 'Europe/Zurich')::date = m.day
                    and not exists (select 1 from public.garmin_activity_imports x where x.user_id = new.user_id and x.linked_activity_id = a.id)
                    and a.distance_km is not null
                    and abs(a.distance_km - m.km) <= greatest(0.15, 0.03 * greatest(a.distance_km, m.km))
                    and abs(a.duration_minutes - m.minutes) <= greatest(2, 0.05 * greatest(a.duration_minutes, m.minutes)))));
  if v_bad > 0 then
    raise exception 'scientific workout links change only through peki_complete_linked_workout or an eligible Garmin history import' using errcode = '22023';
  end if;
  -- Every run is linked at most once in the plan, and a Garmin import that was later merged into a MYLVL activity
  -- does not count again through that activity.
  if exists (select 1 from jsonb_array_elements(v_new_plan->'weeks') nw, jsonb_array_elements(nw->'workouts') n
              where n ? 'linkedActivityId' group by n->>'linkedActivityId' having count(*) > 1)
     or exists (select 1 from jsonb_array_elements(v_new_plan->'weeks') nw, jsonb_array_elements(nw->'workouts') n,
                              jsonb_array_elements(v_new_plan->'weeks') nw2, jsonb_array_elements(nw2->'workouts') n2,
                              public.garmin_activity_imports i
                 where i.user_id = new.user_id and i.linked_activity_id::text = n->>'linkedActivityId'
                   and n2->>'linkedActivityId' = 'garmin-import:' || i.provider_activity_id) then
    raise exception 'a run is linked to at most one scientific workout' using errcode = '22023';
  end if;
  v_error := public.peki_scientific_document_errors(new.state, v_today);
  if v_error is not null then
    raise exception 'invalid scientific plan document: %', v_error using errcode = '22023';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Plan identity guard (production since 20261210120000_peki_adaptation_safety.sql), Phase 9.5d.6a (Codex P2):
-- one additional, narrow case. A legacy plan saved before planId existed (identity = createdAt) receives its FIRST
-- planId in the confirmed upgrade to the scientific engine: planId absent -> UUID, createdAt and history identical,
-- new document 2.x, and only while the commit token of peki_scientific_commit is set. The token itself, the stored
-- preview (kind 'upgrade', expected_state = old state, next_state = new state) and the CAS are verified by
-- peki_guard_scientific_state, which fires after this trigger in the same statement (trigger names are ordered).
-- Everything else is unchanged: an existing planId never changes, createdAt never changes, a replacement still needs
-- the archived previous plan and a fresh new plan. Owner, SECURITY INVOKER and grants stay as in production.
-- ---------------------------------------------------------------------------------------------------------------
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
  -- Phase 9.5d.6a: first planId of a legacy plan in the confirmed scientific upgrade (see above).
  if coalesce(current_setting('mylvl.peki_scientific_commit', true), '') <> ''
     and not v_old_plan ? 'planId'
     and jsonb_typeof(v_new_plan->'planId') = 'string'
     and v_new_plan->>'planId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and (v_new_plan->'createdAt') is not distinct from (v_old_plan->'createdAt')
     and (new.state->'history') is not distinct from (old.state->'history')
     and coalesce(v_old_plan->>'engineVersion', '') !~ '^2\.' and jsonb_typeof(v_old_plan->'scientific') is distinct from 'object'
     and coalesce(v_new_plan->>'engineVersion', '') ~ '^2\.' then
    return new;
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

-- ---------------------------------------------------------------------------------------------------------------
-- Ownership and grants
-- ---------------------------------------------------------------------------------------------------------------
alter function public.peki_scientific_is_date(jsonb) owner to postgres;
alter function public.peki_scientific_is_number(jsonb, numeric, numeric, boolean) owner to postgres;
alter function public.peki_scientific_document_errors(jsonb, date) owner to postgres;
alter function public.peki_scientific_require_service() owner to postgres;
alter function public.peki_scientific_access_of(uuid) owner to postgres;
alter function public.peki_scientific_status() owner to postgres;
alter function public.peki_scientific_set_opt_in(boolean) owner to postgres;
alter function public.peki_scientific_set_grant(uuid, boolean, text) owner to postgres;
alter function public.peki_scientific_set_mode(text, text) owner to postgres;
alter function public.peki_scientific_store_preview(uuid, text, text, jsonb, jsonb, timestamptz, text, text, date, timestamptz) owner to postgres;
alter function public.peki_scientific_commit(uuid, text, text) owner to postgres;
alter function public.peki_scientific_is_plan(jsonb) owner to postgres;
alter function public.peki_scientific_mask(jsonb) owner to postgres;
alter function public.peki_guard_scientific_state() owner to postgres;

revoke all on function public.peki_scientific_is_date(jsonb), public.peki_scientific_is_number(jsonb, numeric, numeric, boolean),
  public.peki_scientific_document_errors(jsonb, date), public.peki_scientific_require_service(), public.peki_scientific_access_of(uuid),
  public.peki_scientific_status(), public.peki_scientific_set_opt_in(boolean), public.peki_scientific_set_grant(uuid, boolean, text),
  public.peki_scientific_set_mode(text, text),
  public.peki_scientific_store_preview(uuid, text, text, jsonb, jsonb, timestamptz, text, text, date, timestamptz),
  public.peki_scientific_commit(uuid, text, text), public.peki_scientific_is_plan(jsonb), public.peki_scientific_mask(jsonb),
  public.peki_guard_scientific_state()
  from public, anon, authenticated, service_role;
grant execute on function public.peki_scientific_status(), public.peki_scientific_set_opt_in(boolean) to authenticated;
grant execute on function public.peki_scientific_set_grant(uuid, boolean, text), public.peki_scientific_set_mode(text, text),
  public.peki_scientific_store_preview(uuid, text, text, jsonb, jsonb, timestamptz, text, text, date, timestamptz),
  public.peki_scientific_commit(uuid, text, text) to service_role;

drop trigger if exists peki_coach_state_guard_scientific on public.peki_coach_state;
create trigger peki_coach_state_guard_scientific
before insert or update on public.peki_coach_state
for each row execute function public.peki_guard_scientific_state();
