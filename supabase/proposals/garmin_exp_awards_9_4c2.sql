-- PROPOSAL ONLY (Phase 9.4c.2) – NOT A MIGRATION, NOT APPLIED.
-- Garmin EXP: confirmed history awards + durable automatic awards for future activities.
-- Apply only after separate Product-Owner approval, then move it to supabase/migrations/ with its timestamp and record the
-- production version in supabase/production-migrations.json. Order: this migration -> garmin-personal and award-activity
-- Edge Functions -> frontend (docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md section 6).
--
-- Transactional and idempotent (safe to run twice). It does NOT change EXP amounts, EXP transactions, activities, level or
-- season progress, imports or the Garmin ledger status. Data it touches:
--   * profiles.timezone becomes 'Europe/Zurich' for every profile and is no longer user-writable (section 1);
--   * activity_award_attempts.local_date of older attempts that were dated in another time zone (e.g. UTC) is re-derived
--     as the Zurich calendar day of the attempt's own activity; the original value is preserved unchanged in
--     local_date_recorded (section 1b). local_date is only used to group attempts for daily limits and their locks;
--   * open (pending) reservations whose daily-limit snapshot (daily_metric_before) no longer matches their Zurich day are
--     re-issued: the snapshot is recomputed, the original kept in daily_metric_before_recorded, and basis_reissued_at
--     set. A trigger then refuses every finalization that does not confirm the current snapshot (MP412),
--     so a snapshot an in-flight Edge call already received can never be booked (section 1c and 7);
--   * an existing automatic-award activation time is copied into the new durable table;
--   * award_basis is back-filled for existing Garmin ledger rows from their own Garmin activity row;
--   * open Garmin reservations of the previous two-argument function (no booking mode) cannot be finalized before
--     reserve_garmin_activity_award re-checked them under the current rules (section 4 and 7).
-- Functions changed besides the Garmin ones: a status trigger guards every finalization (section 7; finalize_activity_award
-- itself is unchanged) and reserve_screenshot_activity_award answers a retry of the caller's own reservation with its
-- current snapshot (section 8).
-- Rollout gate (docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md section 6): the Garmin status must verifiably report
-- expAwardsEnabled=false, automaticExpAwardsEnabled=false and automaticExpAwardsActivationPending=false, and the open
-- reservations must have been counted read-only, before this runs. Unknown or contradictory state stops the rollout.
begin;
-- Never queue behind a long-running transaction while holding the profile lock (that would stall every booking): if a lock
-- is not granted within 15 s the whole migration aborts without changes and can simply be run again.
set local lock_timeout = '15s';

-- 1. One calendar for all award paths: Europe/Zurich (PO decision 9.4c). The profile row is locked exclusively first:
--    every reservation function (manual, screenshot, camera, Nose Counter, Garmin) reads profiles.timezone before it writes
--    an award attempt, so in-flight reservations finish (and are re-dated in 1b) and later ones wait for this commit and
--    then read Europe/Zurich. No attempt can be written with the old time zone after section 1b ran.
lock table public.profiles in access exclusive mode;
-- EXCLUSIVE (not only SHARE ROW EXCLUSIVE): it also conflicts with SELECT ... FOR UPDATE, so a finalize_activity_award
-- that is already running commits first (its attempt is then no longer pending), and every later finalization waits and
-- then reads the re-issued snapshot of section 1c; the trigger of section 7 checks it, also for a call that started with
-- the old function body. Plain reads keep working.
lock table public.activity_award_attempts in exclusive mode;
alter table public.profiles alter column timezone set default 'Europe/Zurich';
-- Users whose limit calendar changes in this run (section 1c recomputes only their open reservations).
create temp table award_calendar_changed_users(user_id uuid primary key) on commit drop;
insert into award_calendar_changed_users(user_id)
select p.id from public.profiles p where p.timezone is distinct from 'Europe/Zurich' on conflict do nothing;
update public.profiles set timezone='Europe/Zurich' where timezone is distinct from 'Europe/Zurich';
-- Phase 2 granted authenticated users UPDATE(timezone). A user-chosen zone would shift the daily-limit day again, so the
-- column is no longer client-writable and every write is pinned to Europe/Zurich.
revoke update (timezone) on public.profiles from anon, authenticated;
create or replace function public.profiles_pin_zurich_timezone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.timezone := 'Europe/Zurich';
  return new;
end;
$$;
revoke all on function public.profiles_pin_zurich_timezone() from public, anon, authenticated, service_role;
drop trigger if exists profiles_pin_zurich_timezone on public.profiles;
create trigger profiles_pin_zurich_timezone
  before insert or update of timezone on public.profiles
  for each row execute function public.profiles_pin_zurich_timezone();

-- 1b. Daily limits across the time-zone change. Every limit query (all sources) groups attempts by local_date and the
--     reservation's local day. Attempts written while the profile used UTC carry the UTC day (23:30 UTC on 14 Jan is
--     stored as 14 Jan, but is 15 Jan in Zurich) and would be missed by a Zurich-day limit. Each attempt references
--     exactly one activity (activity_id not null, unique), whose activity_date is the timestamp the reservation dated;
--     activities are not client-updatable. The Zurich day of that timestamp is the attempt's limit day.
--     Original values stay in local_date_recorded (written once); rows already on their Zurich day are not touched, so a
--     second run changes nothing. Pending reservations are re-dated like awarded ones; each attempt keeps exactly one day.
alter table public.activity_award_attempts add column if not exists local_date_recorded date;
comment on column public.activity_award_attempts.local_date_recorded is
  'Phase 9.4c.4: local_date as originally recorded, kept when the attempt was re-dated to its Europe/Zurich day. Null: never re-dated.';
with moved as (
  update public.activity_award_attempts aa
     set local_date_recorded = coalesce(aa.local_date_recorded, aa.local_date),
         local_date = (a.activity_date at time zone 'Europe/Zurich')::date
    from public.activities a
   where a.id = aa.activity_id and a.user_id = aa.user_id
     and a.activity_date is not null
     and aa.local_date is distinct from (a.activity_date at time zone 'Europe/Zurich')::date
  returning aa.user_id
)
insert into award_calendar_changed_users(user_id) select distinct user_id from moved on conflict do nothing;
-- The existing index activity_award_daily_lock_idx (user_id, local_date, activity_type, status) keeps serving every limit
-- query; the backfill joins activities by primary key. The Garmin daily sum also counts legacy awarded activities without
-- an attempt by (activity_date at time zone profiles.timezone), which is now Europe/Zurich as well.

-- 1c. Open reservations (Phase 9.4c.6). Reservation and finalization are separate transactions: the reservation returns
--     daily_metric_before, the Edge Function computes the EXP from it and passes them to finalize_activity_award. A pending
--     reservation from before this migration may carry a snapshot of the old UTC day (e.g. 0 km although a 25 km run on
--     the same Zurich day is already awarded). Updating the stored snapshot alone is not enough, because an Edge call may
--     already hold the old value. Therefore every pending reservation whose snapshot changes is re-issued:
--       * for users whose calendar changed in this run (time zone switched or attempts re-dated), daily_metric_before
--         of every open reservation that counts toward a cap is recomputed with the rule every reservation function
--         uses: all other pending or awarded attempts on the same Zurich day, type and metric that count toward the cap
--         (for Garmin also legacy awarded activities without an attempt). Counting every other attempt can only lower
--         the EXP of a booking, never raise them above the daily rules (reservation order is not reconstructed from
--         created_at, which is a transaction start time). The original value is kept once in daily_metric_before_recorded;
--       * basis_reissued_at is set. A finalization (guard of section 7) accepts such a reservation only when the call
--         confirms the current snapshot (result metadata daily_metric_before). Older Edge Functions do not send it and are
--         refused with MP412 (no writes, the reservation stays pending); a later retry through any reservation function
--         returns the current snapshot, so the updated Edge Function books it with the correct EXP.
--     Awarded, ineligible or review attempts and their EXP are never touched. A reservation whose snapshot is unchanged keeps
--     working with every Edge version (its EXP are the same). Users whose calendar did not change are not touched; a
--     second run finds no changed calendar and changes nothing.
alter table public.activity_award_attempts
  add column if not exists daily_metric_before_recorded numeric(12,3),
  add column if not exists basis_reissued_at timestamptz;
comment on column public.activity_award_attempts.daily_metric_before_recorded is
  'Phase 9.4c.6: daily_metric_before as originally returned by the reservation, kept when an open reservation was re-issued. Null: never re-issued.';
comment on column public.activity_award_attempts.basis_reissued_at is
  'Phase 9.4c.6: set when an open reservation was re-issued with a recomputed daily_metric_before; finalization must then confirm that snapshot.';
with basis as (
  select aa.id,
         (coalesce((select sum(prev.metric_amount) from public.activity_award_attempts prev
            where prev.user_id=aa.user_id and prev.local_date=aa.local_date and prev.activity_type=aa.activity_type
              and prev.metric_type=aa.metric_type and prev.counts_toward_cap and prev.status in ('pending','awarded')
              and prev.id<>aa.id),0)
          + case when act.source='garmin' then coalesce((select sum(case aa.activity_type
                when 'swimming' then coalesce(la.distance_meters, la.distance_km * 1000, la.distance * 1000)
                else coalesce(la.distance_km, la.distance, la.distance_meters / 1000) end)
              from public.activities la
             where la.user_id=aa.user_id
               and public.canonical_activity_type(la.activity_type)=aa.activity_type
               and (la.activity_date at time zone 'Europe/Zurich')::date=aa.local_date
               and exists (select 1 from public.experience_transactions et
                 where et.user_id=la.user_id and et.activity_id=la.id
                   and et.transaction_type='activity' and et.exp_amount>0)
               and not exists (select 1 from public.activity_award_attempts o
                 where o.user_id=la.user_id and o.activity_id=la.id)),0)
            else 0 end)::numeric(12,3) as daily_before
    from public.activity_award_attempts aa
    join public.activities act on act.id=aa.activity_id and act.user_id=aa.user_id
   where aa.status='pending' and aa.counts_toward_cap
     and aa.user_id in (select c.user_id from award_calendar_changed_users c)
)
update public.activity_award_attempts aa
   set daily_metric_before_recorded = coalesce(aa.daily_metric_before_recorded, aa.daily_metric_before),
       daily_metric_before = b.daily_before,
       basis_reissued_at = now()
  from basis b
 where b.id = aa.id and aa.status = 'pending'
   and aa.daily_metric_before is distinct from b.daily_before;

-- 2. Durable, write-once activation boundary. garmin_sync_state rows are deleted by clear_garmin_data, so the boundary
--    lives in its own private table and is mirrored back onto every (re)created sync-state row.
create table if not exists public.garmin_exp_award_activation (
  user_id uuid primary key references auth.users(id) on delete cascade,
  activated_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.garmin_exp_award_activation enable row level security;
revoke all on public.garmin_exp_award_activation from public, anon, authenticated, service_role;

create or replace function public.garmin_exp_award_activation_immutable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Garmin automatic EXP activation time is write-once' using errcode = '55000';
end;
$$;
revoke all on function public.garmin_exp_award_activation_immutable() from public, anon, authenticated, service_role;
drop trigger if exists garmin_exp_award_activation_write_once on public.garmin_exp_award_activation;
create trigger garmin_exp_award_activation_write_once
  before update on public.garmin_exp_award_activation
  for each row execute function public.garmin_exp_award_activation_immutable();

insert into public.garmin_exp_award_activation(user_id, activated_at)
select s.user_id, s.automatic_exp_awards_activated_at from public.garmin_sync_state s
 where s.automatic_exp_awards_activated_at is not null
on conflict (user_id) do nothing;

create or replace function public.garmin_sync_state_keep_activation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_at timestamptz;
begin
  select a.activated_at into v_at from public.garmin_exp_award_activation a where a.user_id=new.user_id;
  if v_at is null and tg_op='UPDATE' then v_at := old.automatic_exp_awards_activated_at; end if;
  if v_at is null and new.automatic_exp_awards_activated_at is not null then
    insert into public.garmin_exp_award_activation(user_id, activated_at)
    values (new.user_id, new.automatic_exp_awards_activated_at) on conflict (user_id) do nothing;
    select a.activated_at into v_at from public.garmin_exp_award_activation a where a.user_id=new.user_id;
  end if;
  new.automatic_exp_awards_activated_at := v_at;
  return new;
end;
$$;
revoke all on function public.garmin_sync_state_keep_activation() from public, anon, authenticated, service_role;
drop trigger if exists garmin_sync_state_keep_activation on public.garmin_sync_state;
create trigger garmin_sync_state_keep_activation
  before insert or update on public.garmin_sync_state
  for each row execute function public.garmin_sync_state_keep_activation();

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
  insert into public.garmin_exp_award_activation(user_id, activated_at)
  values (p_user_id, transaction_timestamp()) on conflict (user_id) do nothing;
  -- The trigger copies the durable value; an existing boundary is never moved.
  update public.garmin_sync_state set updated_at = updated_at
   where user_id = p_user_id
   returning automatic_exp_awards_activated_at into v_activated_at;
  if not found then
    raise exception 'Garmin sync state is unavailable' using errcode = '55000';
  end if;
  return v_activated_at;
end;
$$;
revoke all on function public.activate_garmin_auto_awards(uuid) from public, anon, authenticated, service_role;
grant execute on function public.activate_garmin_auto_awards(uuid) to service_role;

-- Clearing imported summaries keeps the activation boundary visible (status) by recreating an empty sync-state row.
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
  insert into public.garmin_sync_state(user_id)
  select a.user_id from public.garmin_exp_award_activation a where a.user_id = p_user_id;
  return v_deleted;
end;
$$;
revoke all on function public.clear_garmin_data(uuid) from public, anon, authenticated, service_role;
grant execute on function public.clear_garmin_data(uuid) to service_role;

-- 3. Booking mode and booking basis (what the EXP were computed from), plus change markers on the import.
alter table public.garmin_activity_award_ledger
  add column if not exists award_mode text,
  add column if not exists award_basis jsonb;
alter table public.garmin_activity_imports
  add column if not exists exp_award_mode text,
  add column if not exists provider_changed_at timestamptz,
  add column if not exists provider_change_fields text[];
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.garmin_activity_award_ledger'::regclass and conname='garmin_award_ledger_mode_check') then
    alter table public.garmin_activity_award_ledger add constraint garmin_award_ledger_mode_check
      check (award_mode is null or award_mode in ('automatic','confirmed'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.garmin_activity_imports'::regclass and conname='garmin_import_exp_award_mode_check') then
    alter table public.garmin_activity_imports add constraint garmin_import_exp_award_mode_check
      check (exp_award_mode is null or exp_award_mode in ('automatic','confirmed'));
  end if;
end $$;

-- Back-fill the booking basis of existing Garmin awards from the activity row the reservation created (exact copy of
-- the import values at booking time). Mode stays unknown (null) for such legacy rows.
update public.garmin_activity_award_ledger l
   set award_basis = jsonb_build_object('activity_type', public.canonical_activity_type(a.activity_type),
         'started_at', a.activity_date, 'duration_seconds', round(a.duration_minutes * 60),
         'distance_meters', round(a.distance_km * 1000, 3), 'source', 'backfill_from_activity')
  from public.activities a
 where l.award_basis is null and l.activity_id = a.id and a.user_id = l.user_id and a.source = 'garmin'
   and l.status in ('pending','awarded','requires_review','ineligible');

-- 4. Reservation: explicit mode, automatic activation boundary, season by activity date, Zurich fallback, booking basis.
--    Fail-closed for older callers: the mode has no default. The previous two-argument signature is kept only as a stub
--    that refuses every call (22023, no writes), so an older garmin-personal deployment cannot book anything – neither a
--    history award without confirmation semantics nor an automatic award without the activation boundary.
drop function if exists public.reserve_garmin_activity_award(uuid,text);
drop function if exists public.reserve_garmin_activity_award(uuid,text,text);
create function public.reserve_garmin_activity_award(
  p_user_id uuid,
  p_provider_activity_id text,
  p_award_mode text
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
  v_activated_at timestamptz;
begin
  if coalesce(
    nullif(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
    (nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    ''
  ) <> 'service_role' or p_user_id is null
     or p_provider_activity_id is null or length(p_provider_activity_id) not between 1 and 128 then
    raise exception 'service role and valid provider activity required' using errcode = '42501';
  end if;
  if p_award_mode is null or p_award_mode not in ('automatic','confirmed') then
    raise exception 'invalid Garmin award mode' using errcode = '22023';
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
      select * into v_attempt from public.activity_award_attempts where user_id=p_user_id and activity_id=v_ledger.activity_id
        for update;
      -- Phase 9.4c.6: a pending reservation without a mode was made by the previous two-argument function (before this
      -- migration, under the old rules). It is re-checked under the current rules before it can be finalized
      -- (the finalization guard of section 7 refuses it while award_mode is null): automatic needs the activation boundary, the
      -- season follows the activity time (ended seasons: permanent EXP only). Nothing is booked here.
      if v_ledger.award_mode is null and v_attempt.status='pending' then
        if p_award_mode='automatic' then
          select a.activated_at into v_activated_at from public.garmin_exp_award_activation a where a.user_id=p_user_id;
          if v_activated_at is null or v_import.started_at < v_activated_at then
            return jsonb_build_object('duplicate',false,'request_key',null,'activity_id',null,
              'status','skipped','xp',0,'reason','before_activation');
          end if;
        end if;
        select s.id into v_season_id from public.seasons s
         where s.starts_at<=v_import.started_at and v_import.started_at<s.ends_at and now()<s.ends_at
         order by s.starts_at desc limit 1;
        update public.garmin_activity_award_ledger
           set award_mode=p_award_mode,
               award_basis=coalesce(award_basis, jsonb_build_object('activity_type',v_import.activity_type,
                 'started_at',v_import.started_at,'duration_seconds',v_import.duration_seconds,
                 'distance_meters',v_import.distance_meters,'data_quality',v_import.data_quality,
                 'local_date',v_attempt.local_date,'time_zone','Europe/Zurich','season_id',v_season_id,
                 'captured_at',now(),'source','legacy_reservation_rechecked')),
               updated_at=now()
         where id=v_ledger.id
         returning * into v_ledger;
        update public.activity_award_attempts set season_id=v_season_id
         where id=v_attempt.id and status='pending'
         returning * into v_attempt;
        update public.garmin_activity_imports set exp_award_mode=p_award_mode, updated_at=now()
         where user_id=p_user_id and provider_activity_id=p_provider_activity_id;
      end if;
      select * into v_activity from public.activities where id=v_ledger.activity_id;
      return jsonb_build_object('duplicate',true,'request_key',v_ledger.request_key,'activity_id',v_ledger.activity_id,
        'status',v_ledger.status,'xp',coalesce(v_attempt.result_xp,0),
        'daily_metric_before',coalesce(v_attempt.daily_metric_before,0),'activity',to_jsonb(v_activity));
    end if;
    return jsonb_build_object('duplicate',true,'request_key',v_ledger.request_key,'activity_id',v_ledger.activity_id,
      'status',v_ledger.status,'xp',coalesce((select aa.result_xp from public.activity_award_attempts aa where aa.activity_id=v_ledger.activity_id),0));
  end if;

  -- Automatic awards are limited to activities at/after the durable activation boundary (activity time,
  -- not import time). Earlier activities are left untouched for an explicit owner confirmation.
  if p_award_mode='automatic' then
    select a.activated_at into v_activated_at from public.garmin_exp_award_activation a where a.user_id=p_user_id;
    if v_activated_at is null or v_import.started_at < v_activated_at then
      return jsonb_build_object('duplicate',false,'request_key',null,'activity_id',null,
        'status','skipped','xp',0,'reason','before_activation');
    end if;
  end if;

  select created_at into v_user_created_at from auth.users where id=p_user_id;
  if v_user_created_at is null then raise exception 'MYLVL account was not found'; end if;
  select p.timezone into v_timezone from public.profiles p where p.id=p_user_id;
  if v_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=v_timezone) then v_timezone := 'Europe/Zurich'; end if;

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
  -- Season by the real activity time. A season that has already ended (and may be archived) is never
  -- changed retroactively: such activities earn permanent EXP only (season_id stays null).
  select s.id into v_season_id from public.seasons s
   where s.starts_at<=v_import.started_at and v_import.started_at<s.ends_at and now()<s.ends_at
   order by s.starts_at desc limit 1;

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
    user_id,provider,provider_activity_id,request_key,activity_id,status,activity_started_at,award_mode,award_basis
  ) values (p_user_id,'garmin-personal',p_provider_activity_id,v_request_key,v_activity_id,'pending',v_import.started_at,
    p_award_mode,
    jsonb_build_object('activity_type',v_import.activity_type,'started_at',v_import.started_at,
      'duration_seconds',v_import.duration_seconds,'distance_meters',v_import.distance_meters,
      'data_quality',v_import.data_quality,'local_date',v_local_date,'time_zone',v_timezone,'season_id',v_season_id,
      'captured_at',now()))
  on conflict (user_id,provider,provider_activity_id) do update
    set activity_id=excluded.activity_id,status='pending',reason=null,award_mode=excluded.award_mode,
        award_basis=excluded.award_basis,updated_at=now()
  returning * into v_ledger;
  update public.garmin_activity_imports set linked_activity_id=v_activity_id,
    exp_award_status='pending',exp_award_reason=null,exp_award_mode=p_award_mode,updated_at=now()
   where user_id=p_user_id and provider_activity_id=p_provider_activity_id;
  select * into v_activity from public.activities where id=v_activity_id;
  return jsonb_build_object('duplicate',false,'request_key',v_request_key,'attempt_id',v_attempt.id,
    'activity_id',v_activity_id,'status','pending','xp',0,'daily_metric_before',v_daily_before,'activity',to_jsonb(v_activity));
end;
$$;
revoke all on function public.reserve_garmin_activity_award(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.reserve_garmin_activity_award(uuid,text,text) to service_role;

create function public.reserve_garmin_activity_award(p_user_id uuid, p_provider_activity_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Garmin award mode is required (automatic or confirmed); update garmin-personal' using errcode = '22023';
end;
$$;
revoke all on function public.reserve_garmin_activity_award(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.reserve_garmin_activity_award(uuid,text) to service_role;

-- 5. Ledger -> import mirror now also carries the booking mode.
create or replace function public.sync_garmin_award_ledger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_ledger public.garmin_activity_award_ledger%rowtype;
begin
  v_status := case new.status
    when 'awarded' then 'awarded'
    when 'requires_review' then 'requires_review'
    when 'ineligible' then 'ineligible'
    else 'pending' end;
  update public.garmin_activity_award_ledger l
     set status=v_status, transaction_id=new.transaction_id, reason=nullif(new.result_metadata->>'reason',''), updated_at=now()
   where l.user_id=new.user_id and l.activity_id=new.activity_id
   returning * into v_ledger;
  if found then
    update public.garmin_activity_imports g
       set exp_award_status=v_status, exp_award_reason=nullif(new.result_metadata->>'reason',''),
           exp_award_mode=v_ledger.award_mode, updated_at=now()
     where g.user_id=new.user_id and g.provider_activity_id=v_ledger.provider_activity_id;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_garmin_award_ledger() from public, anon, authenticated, service_role;

-- 6. Re-import restores status/link/mode from the ledger and marks provider-side changes against the booking basis.
--    EXP are never changed here. A value that returns to the booked basis clears the marker again.
create or replace function public.restore_garmin_activity_award_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ledger public.garmin_activity_award_ledger%rowtype;
  v_fields text[];
  v_basis jsonb;
begin
  select * into v_ledger from public.garmin_activity_award_ledger l
   where l.user_id=new.user_id and l.provider='garmin-personal'
     and l.provider_activity_id=new.provider_activity_id;
  if found then
    new.exp_award_status := v_ledger.status;
    new.exp_award_reason := v_ledger.reason;
    new.exp_award_mode := v_ledger.award_mode;
    if new.linked_activity_id is null and v_ledger.activity_id is not null
       and exists(select 1 from public.activities a where a.id=v_ledger.activity_id and a.user_id=new.user_id)
       and not exists(select 1 from public.garmin_activity_imports x
          where x.user_id=new.user_id and x.linked_activity_id=v_ledger.activity_id
            and x.provider_activity_id<>new.provider_activity_id) then
      new.linked_activity_id := v_ledger.activity_id;
    end if;
    v_basis := v_ledger.award_basis;
    if v_basis is not null and v_ledger.status in ('pending','awarded','requires_review','ineligible') then
      v_fields := array_remove(array[
        case when new.activity_type is distinct from (v_basis->>'activity_type') then 'activity_type' end,
        case when new.started_at is null or (v_basis->>'started_at') is null
               or abs(extract(epoch from (new.started_at - (v_basis->>'started_at')::timestamptz))) > 1 then 'started_at' end,
        case when new.duration_seconds is null or (v_basis->>'duration_seconds') is null
               or abs(new.duration_seconds - (v_basis->>'duration_seconds')::numeric) > 1 then 'duration_seconds' end,
        case when new.distance_meters is null or (v_basis->>'distance_meters') is null
               or abs(new.distance_meters - (v_basis->>'distance_meters')::numeric) > 1 then 'distance_meters' end
      ], null);
      if cardinality(v_fields) > 0 then
        new.provider_change_fields := v_fields;
        new.provider_changed_at := coalesce(new.provider_changed_at, now());
      else
        new.provider_change_fields := null;
        new.provider_changed_at := null;
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.restore_garmin_activity_award_link() from public, anon, authenticated, service_role;

-- 7. Finalization guard (Phase 9.4c.6), enforced by a trigger on the one status change every finalization makes
--    (activity_award_attempts pending -> awarded / ineligible / requires_review; only finalize_activity_award does this).
--    A trigger, not a new finalize body: a finalize_activity_award call that started before this migration and waited for
--    its locks continues with the function body it started with, but triggers are resolved per statement, so the guard also
--    applies to it. The function body, its signature and its grants stay as in Phase 2. Checks:
--      * snapshot confirmation: if the call states the snapshot it computed with (result metadata daily_metric_before), it
--        must equal the reservation's snapshot; a re-issued reservation (section 1c) requires that confirmation;
--      * a pending Garmin reservation without a booking mode (made before this migration) must first be re-checked by
--        reserve_garmin_activity_award (section 4).
--    Refusals use MP412 (not SQLSTATE class 40, so PostgREST never retries them). The error aborts the whole finalization
--    (EXP transaction, progress, activity and attempt updates are rolled back), the reservation stays pending, and a later
--    retry reserves again and books with the current snapshot. Already finalized bookings never reach the trigger
--    (finalize_activity_award returns their result first). Reservations made after this migration keep working with older
--    Edge Functions.
create or replace function public.activity_award_attempts_finalize_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.result_metadata ? 'daily_metric_before', false) then
    if jsonb_typeof(new.result_metadata->'daily_metric_before') is distinct from 'number'
       or (new.result_metadata->>'daily_metric_before')::numeric(12,3) is distinct from old.daily_metric_before then
      raise exception 'Activity award reservation basis changed; reserve again' using errcode = 'MP412';
    end if;
  elsif old.basis_reissued_at is not null then
    raise exception 'Activity award reservation was re-issued; reserve again and confirm its basis' using errcode = 'MP412';
  end if;
  if exists (select 1 from public.garmin_activity_award_ledger l
      where l.user_id=old.user_id and l.activity_id=old.activity_id
        and l.status='pending' and l.award_mode is null) then
    raise exception 'Garmin reservation predates the booking-mode rules; reserve again' using errcode = 'MP412';
  end if;
  return new;
end;
$$;
revoke all on function public.activity_award_attempts_finalize_guard() from public, anon, authenticated, service_role;
drop trigger if exists activity_award_attempts_finalize_guard on public.activity_award_attempts;
create trigger activity_award_attempts_finalize_guard
  before update of status on public.activity_award_attempts
  for each row when (old.status = 'pending' and new.status is distinct from 'pending')
  execute function public.activity_award_attempts_finalize_guard();

-- 8. Retry of an open screenshot reservation (Phase 9.4c.6). Body of 20261205021012 unchanged except the early return for
--    the caller's own request key: a retry must receive the reservation's current snapshot (section 1c), otherwise the
--    Edge Function would compute with 0 and finalize_activity_award would refuse it forever (MP412).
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
  -- Phase 9.4c.6: a retry of the caller's own reservation returns that reservation with its current snapshot (idempotent
  -- branch of reserve_activity_award). Before, the duplicate guard below matched the caller's own activity and answered
  -- without daily_metric_before, so a retry was computed with a snapshot of 0.
  if exists (select 1 from public.activity_award_attempts where user_id=p_user_id and request_key=p_request_key) then
    return public.reserve_activity_award(p_user_id,p_request_key,p_activity);
  end if;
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
