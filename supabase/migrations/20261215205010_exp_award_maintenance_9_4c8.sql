-- APPLIED TO PRODUCTION on 2026-12-15 as migration version 20261215205010 (Phase 9.4d). Exact copy of supabase/proposals/exp_award_maintenance_9_4c8.sql at b8da8a6 below this line; do not re-run.
-- PROPOSAL ONLY (Phase 9.4c.8, simplified in 9.4c.12) – NOT A MIGRATION, NOT APPLIED.
-- Controlled maintenance phase for EXP bookings. Applied BEFORE supabase/proposals/garmin_exp_awards_9_4c2.sql and only
-- after separate Product-Owner approval (then moved to supabase/migrations/ with its timestamp and recorded in
-- supabase/production-migrations.json). Order and gates: docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md section 6.
--
-- Applying it changes nothing for users: the state starts as 'open' and every guard below is inactive in 'open'. It does
-- not change EXP formulas, daily limits, EXP transactions, activities, attempts, level or season progress.
--   1. A single server-side state (exp_award_maintenance): open -> draining -> frozen -> open. Only the database owner can
--      change it (set_exp_award_maintenance); no API role (anon, authenticated, service_role) can read or write it.
--   2. Triggers on the two tables every EXP booking path writes, so they apply to every function version and every Edge
--      Function version (old and new), including a call that started before the state changed (triggers are resolved per
--      statement and read the state with a fresh snapshot):
--        * activity_award_attempts INSERT = every reservation of every source (Garmin, screenshot, manual, camera, Nose
--          Counter): refused in 'draining' and 'frozen';
--        * activity_award_attempts status pending -> final = every finalization (only finalize_activity_award does it):
--          refused in 'frozen'; in 'draining' running bookings finish with their stored snapshot;
--        * experience_transactions INSERT = every EXP booking (activities; no other EXP writer exists, the table
--          daily_step_settlements has no writer): refused in 'frozen'; in 'draining' only as part of a finalization.
--      Refusals raise MP503 (never SQLSTATE class 40, so PostgREST does not retry them). They abort the whole
--      transaction: nothing is written, an open reservation stays open and can be retried after the maintenance phase.
--   3. A screenshot retry returns its own stored reservation with its snapshot (before: a duplicate hit without snapshot,
--      so a retried booking was computed as if nothing had been booked that day).
--   4. exp_award_maintenance_status(): read-only evidence for the rollout gates G2/G3 (open reservations by source, other
--      sessions holding locks on the booking tables, state).
-- 9.4c.12 (Product-Owner decision): the one-time time-zone migration runs only with zero open reservations (checked by the
-- migration under its locks). Open reservations are not migrated, reconstructed or held: if any remain when bookings are
-- frozen, the rollout stops and they are reported. The 9.4c.8/9.4c.10 calendar check and the camera / Nose Counter
-- recovery after the time window were removed for that reason.
-- Transactional and idempotent (safe to run twice; an existing state is kept).
begin;
set local lock_timeout = '15s';

-- 1. State.
create table if not exists public.exp_award_maintenance (
  id boolean primary key default true check (id),
  state text not null default 'open' check (state in ('open','draining','frozen')),
  changed_at timestamptz not null default now(),
  reason text
);
comment on table public.exp_award_maintenance is
  'Phase 9.4c.8: EXP booking maintenance state (single row). open: normal; draining: no new reservations, open ones may finish; frozen: no reservation, finalization or EXP booking.';
insert into public.exp_award_maintenance(id, state, reason) values (true, 'open', 'initial') on conflict (id) do nothing;
alter table public.exp_award_maintenance enable row level security;
revoke all on public.exp_award_maintenance from public, anon, authenticated, service_role;

-- Missing state row: treated as frozen (fail-closed).
create or replace function public.exp_award_maintenance_state()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select m.state from public.exp_award_maintenance m where m.id), 'frozen')
$$;
revoke all on function public.exp_award_maintenance_state() from public, anon, authenticated, service_role;

-- Owner-only state change with explicit transitions and a reason. There is no automatic transition anywhere: a failed
-- migration leaves the state as it is (frozen) until the owner decides.
create or replace function public.set_exp_award_maintenance(p_state text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current text;
begin
  if p_state is null or p_state not in ('open','draining','frozen') then
    raise exception 'Unknown EXP maintenance state' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'A reason is required for every EXP maintenance change' using errcode = '22023';
  end if;
  select m.state into v_current from public.exp_award_maintenance m where m.id for update;
  if not found then raise exception 'EXP maintenance state is missing' using errcode = 'MP412'; end if;
  if v_current = p_state then
    return public.exp_award_maintenance_status();
  end if;
  if not ((v_current = 'open' and p_state = 'draining')
       or (v_current = 'draining' and p_state in ('frozen','open'))
       or (v_current = 'frozen' and p_state in ('draining','open'))) then
    raise exception 'EXP maintenance cannot change from % to %', v_current, p_state using errcode = '22023';
  end if;
  update public.exp_award_maintenance set state = p_state, changed_at = now(), reason = left(btrim(p_reason), 500)
   where id;
  return public.exp_award_maintenance_status();
end;
$$;

-- 2. Guards.
create or replace function public.exp_award_maintenance_reserve_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text := public.exp_award_maintenance_state();
begin
  if v_state <> 'open' then
    raise exception 'EXP bookings are paused for maintenance (%); try again later', v_state using errcode = 'MP503';
  end if;
  return new;
end;
$$;
revoke all on function public.exp_award_maintenance_reserve_guard() from public, anon, authenticated, service_role;
drop trigger if exists exp_award_maintenance_reserve_guard on public.activity_award_attempts;
create trigger exp_award_maintenance_reserve_guard
  before insert on public.activity_award_attempts
  for each row execute function public.exp_award_maintenance_reserve_guard();

create or replace function public.exp_award_maintenance_finalize_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text := public.exp_award_maintenance_state();
begin
  if v_state = 'frozen' then
    raise exception 'EXP bookings are paused for maintenance (frozen); try again later' using errcode = 'MP503';
  end if;
  return new;
end;
$$;
revoke all on function public.exp_award_maintenance_finalize_guard() from public, anon, authenticated, service_role;
drop trigger if exists exp_award_maintenance_finalize_guard on public.activity_award_attempts;
create trigger exp_award_maintenance_finalize_guard
  before update of status on public.activity_award_attempts
  for each row when (old.status = 'pending' and new.status is distinct from 'pending')
  execute function public.exp_award_maintenance_finalize_guard();

create or replace function public.exp_award_maintenance_transaction_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text := public.exp_award_maintenance_state();
begin
  if v_state = 'frozen'
     or (v_state = 'draining' and not exists (select 1 from public.activity_award_attempts aa
           where aa.user_id = new.user_id and aa.activity_id = new.activity_id and aa.status = 'pending')) then
    raise exception 'EXP bookings are paused for maintenance (%); try again later', v_state using errcode = 'MP503';
  end if;
  return new;
end;
$$;
revoke all on function public.exp_award_maintenance_transaction_guard() from public, anon, authenticated, service_role;
drop trigger if exists exp_award_maintenance_transaction_guard on public.experience_transactions;
create trigger exp_award_maintenance_transaction_guard
  before insert on public.experience_transactions
  for each row execute function public.exp_award_maintenance_transaction_guard();

-- 3. Screenshot retries return the stored reservation.
-- 3a. Screenshot / manual: body of 20261205021012 unchanged except the early return for the caller's own request key.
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
  -- Phase 9.4c.8: a retry of the caller's own reservation returns that reservation with its stored snapshot (idempotent
  -- branch of reserve_activity_award). Before, the duplicate guard below matched the caller's own activity and answered
  -- without daily_metric_before (status pending), so the Edge Function computed the retry with a snapshot of 0.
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

-- 4. Read-only evidence for the rollout gates (G2: no open reservation, G3: safe maintenance state without running
--    reservations or finalizations). Aggregates only; owner-only. Any open reservation blocks the migration; the rollout
--    then stops and the reservations are reported (no automatic deletion, cancellation or finalization).
create or replace function public.exp_award_maintenance_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_state public.exp_award_maintenance%rowtype;
  v_open bigint;
  v_ledger_open bigint := 0;
  v_writers bigint;
  v_by jsonb;
  v_tables oid[];
begin
  select * into v_state from public.exp_award_maintenance m where m.id;
  select count(*) into v_open from public.activity_award_attempts where status = 'pending';
  if pg_catalog.to_regclass('public.garmin_activity_award_ledger') is not null then
    execute 'select count(*) from public.garmin_activity_award_ledger where status = ''pending''' into v_ledger_open;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('source', x.source, 'count', x.n) order by x.source), '[]'::jsonb)
    into v_by
    from (select a.source, count(*) as n
            from public.activity_award_attempts aa
            join public.activities a on a.id = aa.activity_id
           where aa.status = 'pending'
           group by 1) x;
  v_tables := array_remove(array[pg_catalog.to_regclass('public.activity_award_attempts')::oid,
    pg_catalog.to_regclass('public.experience_transactions')::oid,
    pg_catalog.to_regclass('public.garmin_activity_award_ledger')::oid], null);
  -- Other sessions that hold a write or row lock on a booking table (plain reads excluded).
  select count(distinct l.pid) into v_writers from pg_catalog.pg_locks l
   where l.pid <> pg_catalog.pg_backend_pid() and l.granted and l.locktype = 'relation'
     and l.relation = any(v_tables) and l.mode <> 'AccessShareLock';
  return jsonb_build_object(
    'state', coalesce(v_state.state, 'missing'),
    'changed_at', v_state.changed_at,
    'open_reservations', v_open,
    'open_garmin_ledger_reservations', v_ledger_open,
    'open_reservations_by_source', v_by,
    'other_sessions_writing_booking_tables', v_writers,
    'timezone_migration_applied', exists (select 1 from pg_catalog.pg_trigger t
      where t.tgname = 'profiles_pin_zurich_timezone' and t.tgrelid = 'public.profiles'::regclass),
    'safe_for_timezone_migration', coalesce(v_state.state = 'frozen', false) and v_open = 0 and v_ledger_open = 0
      and v_writers = 0);
end;
$$;
revoke all on function public.exp_award_maintenance_status() from public, anon, authenticated, service_role;
revoke all on function public.set_exp_award_maintenance(text, text) from public, anon, authenticated, service_role;

commit;
