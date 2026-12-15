-- Phase 9.4c.10: the calendar check of the EXP maintenance phase (exp_award_attempt_calendar_shifted) must see every
-- booking the daily-limit snapshot of an open reservation was computed from, including historical activities WITHOUT an
-- award attempt that the Garmin reservation counts (positive 'activity' EXP transaction). Runs after
-- supabase/proposals/exp_award_maintenance_9_4c8.sql (state 'open'), before garmin-exp-9-4c8-draining.sql, while every
-- profile still uses UTC, with the deployed reservation RPCs. Synthetic data only.
--   1. User H (Codex reproduction) stays open for the rest of the CI chain: it must block the migration until an
--      authorized handling (garmin-exp-9-4c10-resolve.sql).
--   2. The case matrix runs in a block that is rolled back completely afterwards (also proves that refused bookings leave
--      nothing behind).
select set_config('request.jwt.claim.role','service_role',false);

-- Helpers (dropped at the end of this file).
create or replace function public.ci94a_user(p_n integer) returns uuid language sql immutable as $$
  select ('c94a0000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid
$$;
create or replace function public.ci94a_new_user(p_n integer) returns uuid language plpgsql as $$
begin
  insert into auth.users(id, created_at) values (public.ci94a_user(p_n), '2024-01-01T00:00:00Z') on conflict (id) do nothing;
  insert into public.profiles(id, username, timezone) values (public.ci94a_user(p_n), 'ci94a ' || p_n, 'UTC')
  on conflict (id) do update set timezone = 'UTC';
  return public.ci94a_user(p_n);
end $$;
-- Historical activity booked before award attempts existed: an activity and, optionally, an EXP transaction of the given
-- type, but no activity_award_attempts row.
create or replace function public.ci94a_legacy(p_user uuid, p_type text, p_at timestamptz, p_km numeric,
  p_xp integer default 100, p_tx_type text default 'activity') returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into public.activities(id, user_id, activity_type, duration, duration_minutes, distance, distance_km, distance_meters,
    activity_date, source, source_key, validation_status, metadata)
  values (v_id, p_user, p_type, greatest(1, round(p_km * 5.5))::integer, greatest(1, round(p_km * 5.5)), p_km, p_km, p_km * 1000,
    p_at, 'manual', 'ci94a-legacy:' || v_id::text, 'user_confirmed', '{}'::jsonb);
  if p_xp is not null then
    insert into public.experience_transactions(user_id, activity_id, exp_amount, transaction_type, idempotency_key)
    values (p_user, v_id, p_xp, p_tx_type, 'ci94a-legacy:' || v_id::text);
  end if;
  return v_id;
end $$;
-- Garmin reservation through the deployed RPCs (sync lease, import, two-argument reservation of the deployed Edge).
create or replace function public.ci94a_garmin(p_user uuid, p_id text, p_type text, p_at timestamptz, p_km numeric)
returns jsonb language plpgsql as $$
declare v_token uuid; r jsonb;
begin
  v_token := public.claim_garmin_sync(p_user);
  if v_token is null then raise exception 'ci94a: no Garmin lease for %', p_id; end if;
  perform public.upsert_garmin_activity_imports(p_user, v_token, jsonb_build_array(jsonb_build_object(
    'provider_activity_id',p_id,'activity_type',p_type,'started_at',p_at,
    'duration_seconds',round(p_km*330),'elapsed_duration_seconds',round(p_km*330),'moving_duration_seconds',round(p_km*330),
    'distance_meters',p_km*1000,'average_heart_rate_bpm',150,'maximum_heart_rate_bpm',175,'calories_kcal',400,
    'elevation_gain_meters',10,'average_cadence_steps_per_minute',170,'data_quality','complete',
    'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
    'possible_duplicate_count',0,'updated_at',clock_timestamp())));
  if public.finish_garmin_sync(p_user, v_token, true, null) is not true then raise exception 'ci94a: lease not finished'; end if;
  r := public.reserve_garmin_activity_award(p_user, p_id);
  if r->>'status' <> 'pending' then raise exception 'ci94a: Garmin % not reserved: %', p_id, r; end if;
  return r;
end $$;
-- Requires a refused finalization to leave everything as it was: attempt and ledger pending, no EXP transaction for the
-- activity, progress unchanged.
create or replace function public.ci94a_refused_leaves_nothing(p_user uuid, r jsonb) returns void language plpgsql as $$
declare v_xp bigint; v_tx bigint;
begin
  select coalesce(sum(exp_amount), 0), count(*) into v_xp, v_tx from public.experience_transactions where user_id = p_user;
  perform public.ci948_expect(format('select public.ci948_book(%L, %L::jsonb)', p_user, r), 'MP412');
  if (select status from public.activity_award_attempts where id = (r->>'attempt_id')::uuid) <> 'pending'
     or exists (select 1 from public.experience_transactions where activity_id = (r->>'activity_id')::uuid)
     or (select count(*) from public.experience_transactions where user_id = p_user) <> v_tx
     or (select coalesce(sum(exp_amount), 0) from public.experience_transactions where user_id = p_user) <> v_xp
     or exists (select 1 from public.garmin_activity_award_ledger where user_id = p_user and status <> 'pending')
     or (select coalesce(sum(total_exp), 0) from public.user_progress where user_id = p_user) <> v_xp then
    raise exception 'ci94a: a refused finalization changed data for %', p_user;
  end if;
end $$;

-- 1. Codex reproduction (user H, kept open): historical 25 km run on 14 Jan 23:30 UTC with a positive activity EXP
--    transaction and no award attempt; Garmin 10 km on 15 Jan 00:30 UTC reserved by the deployed Edge. Different UTC days
--    (snapshot 0), the same Zurich day (15 Jan). It must not be finalized on the stale basis.
do $$
declare uh uuid := public.ci94a_new_user(1); r jsonb;
begin
  if public.exp_award_maintenance_state() <> 'open' then raise exception 'ci94a: expected state open'; end if;
  perform public.ci94a_legacy(uh, 'Running', '2025-01-14T23:30:00Z', 25, 2500);
  r := public.ci94a_garmin(uh, 'ci94a-h10', 'running', '2025-01-15T00:30:00Z', 10);
  if (r->>'daily_metric_before')::numeric <> 0 then raise exception 'ci94a: H snapshot %', r; end if;
  if exists (select 1 from public.activity_award_attempts aa join public.activities a on a.id = aa.activity_id
             where aa.user_id = uh and a.source = 'manual') then
    raise exception 'ci94a: the historical activity must not have an award attempt';
  end if;
end $$;

-- 2. Case matrix (rolled back). Every case is a Garmin reservation of the deployed Edge unless noted; all profiles UTC.
do $$
declare
  uh uuid := public.ci94a_user(1);
  u uuid;
  r jsonb;
  v_case record;
  v_before jsonb;
  v_after jsonb;
  v_count integer;
  v_shift_before integer;
  v_switch_before integer;
begin
  v_before := public.exp_award_maintenance_status()->'open_reservations_by_handling';
  select coalesce(sum((e->>'count')::integer) filter (where e->>'handling' = 'calendar_shift_review'), 0),
         coalesce(sum((e->>'count')::integer) filter (where e->>'handling' = 'garmin_requires_exp_switch'), 0)
    into v_shift_before, v_switch_before
    from jsonb_array_elements(v_before) e where e->>'source' = 'garmin';
  -- The evidence does not depend on the state: already while open, H (and only H) is reported for review.
  if v_shift_before <> 1 then raise exception 'ci94a: only H must be reported for review: %', v_before; end if;

  begin
    create temp table ci94a_case(label text primary key, user_id uuid, r jsonb, expect_shift boolean, expect_before numeric)
      on commit drop;
    insert into ci94a_case
    select 'H: Codex reproduction (history without attempt)', uh,
           jsonb_build_object('attempt_id', aa.id, 'activity_id', aa.activity_id, 'request_key', aa.request_key,
             'status', aa.status, 'daily_metric_before', aa.daily_metric_before, 'activity', to_jsonb(a)), true, 0
      from public.activity_award_attempts aa join public.activities a on a.id = aa.activity_id
     where aa.user_id = uh and aa.status = 'pending';

    -- History WITH an award attempt (awarded screenshot 25 km on 14 Jan 23:30 UTC).
    u := public.ci94a_new_user(2);
    perform public.ci948_book(u, public.ci948_shot(u, 'c94a0000-0000-4000-8000-0000000002a0', '2025-01-14T23:30:00Z', 25));
    insert into ci94a_case values ('history with attempt', u,
      public.ci94a_garmin(u, 'ci94a-2', 'running', '2025-01-15T00:30:00Z', 10), true, 0);

    -- Mixed history on 10 Feb: without attempt 5 km 12:00 and 4 km 23:30 UTC (11 Feb in Zurich), with attempt 8 km.
    -- The Garmin snapshot counts each once (8 + 5 + 4 = 17); the 23:30 run moves to another Zurich day.
    u := public.ci94a_new_user(3);
    perform public.ci94a_legacy(u, 'Running', '2025-02-10T12:00:00Z', 5);
    perform public.ci94a_legacy(u, 'Running', '2025-02-10T23:30:00Z', 4);
    perform public.ci948_book(u, public.ci948_shot(u, 'c94a0000-0000-4000-8000-0000000003a0', '2025-02-10T14:00:00Z', 8));
    insert into ci94a_case values ('mixed history', u,
      public.ci94a_garmin(u, 'ci94a-3', 'running', '2025-02-10T18:00:00Z', 6), true, 17);

    -- No double counting: an awarded screenshot (attempt AND activity transaction) counts once (8, not 16); no shift.
    u := public.ci94a_new_user(4);
    perform public.ci948_book(u, public.ci948_shot(u, 'c94a0000-0000-4000-8000-0000000004a0', '2025-02-12T10:00:00Z', 8));
    insert into ci94a_case values ('no double counting', u,
      public.ci94a_garmin(u, 'ci94a-4', 'running', '2025-02-12T12:00:00Z', 6), false, 8);

    -- History without a positive activity EXP transaction: none at all, or only a non-activity transaction. Not counted.
    u := public.ci94a_new_user(5);
    perform public.ci94a_legacy(u, 'Running', '2025-01-14T23:30:00Z', 25, null);
    perform public.ci94a_legacy(u, 'Running', '2025-01-14T23:40:00Z', 20, 500, 'bonus');
    insert into ci94a_case values ('history without positive activity EXP', u,
      public.ci94a_garmin(u, 'ci94a-5', 'running', '2025-01-15T00:30:00Z', 10), false, 0);

    -- Other users and other activity types do not count.
    u := public.ci94a_new_user(6);
    perform public.ci94a_legacy(public.ci94a_new_user(7), 'Running', '2025-01-14T23:30:00Z', 25);
    perform public.ci94a_legacy(u, 'Cycling', '2025-01-14T23:30:00Z', 30);
    insert into ci94a_case values ('other user and other type', u,
      public.ci94a_garmin(u, 'ci94a-6', 'running', '2025-01-15T00:30:00Z', 10), false, 0);

    -- Every Garmin activity type: cycling (km) and swimming (meters).
    u := public.ci94a_new_user(8);
    perform public.ci94a_legacy(u, 'Cycling', '2025-01-14T23:30:00Z', 40);
    insert into ci94a_case values ('cycling', u,
      public.ci94a_garmin(u, 'ci94a-8', 'cycling', '2025-01-15T00:30:00Z', 20), true, 0);
    u := public.ci94a_new_user(9);
    perform public.ci94a_legacy(u, 'Swimming', '2025-01-14T23:30:00Z', 1.5);
    insert into ci94a_case values ('swimming', u,
      public.ci94a_garmin(u, 'ci94a-9', 'swimming', '2025-01-15T00:30:00Z', 1), true, 0);

    -- Other booking sources: screenshot snapshots never include history without attempt, so the switch cannot change them.
    u := public.ci94a_new_user(10);
    perform public.ci94a_legacy(u, 'Running', '2025-01-14T23:30:00Z', 25);
    insert into ci94a_case values ('screenshot with history without attempt', u,
      public.ci948_shot(u, 'c94a0000-0000-4000-8000-0000000010a1', '2025-01-15T00:30:00Z', 10), false, 0);

    -- Summer time (UTC+2): 14 Jul 22:30 UTC is 15 Jul in Zurich (shift); 21:30 UTC is still 14 Jul (no shift).
    u := public.ci94a_new_user(11);
    perform public.ci94a_legacy(u, 'Running', '2025-07-14T22:30:00Z', 25);
    insert into ci94a_case values ('summer time shift', u,
      public.ci94a_garmin(u, 'ci94a-11', 'running', '2025-07-15T06:00:00Z', 10), true, 0);
    u := public.ci94a_new_user(12);
    perform public.ci94a_legacy(u, 'Running', '2025-07-14T21:30:00Z', 25);
    insert into ci94a_case values ('summer time, no shift', u,
      public.ci94a_garmin(u, 'ci94a-12', 'running', '2025-07-15T06:00:00Z', 10), false, 0);
    -- Winter time (UTC+1): 14 Jan 22:30 UTC is still 14 Jan in Zurich (no shift).
    u := public.ci94a_new_user(13);
    perform public.ci94a_legacy(u, 'Running', '2025-01-14T22:30:00Z', 25);
    insert into ci94a_case values ('winter time, no shift', u,
      public.ci94a_garmin(u, 'ci94a-13', 'running', '2025-01-15T06:00:00Z', 10), false, 0);
    -- Year change: 31 Dec 2024 23:30 UTC is 1 Jan 2025 in Zurich.
    u := public.ci94a_new_user(14);
    perform public.ci94a_legacy(u, 'Running', '2024-12-31T23:30:00Z', 25);
    insert into ci94a_case values ('year change', u,
      public.ci94a_garmin(u, 'ci94a-14', 'running', '2025-01-01T09:00:00Z', 10), true, 0);
    -- History moving AWAY from the reservation's day: counted under UTC (snapshot 25), on another Zurich day.
    u := public.ci94a_new_user(15);
    perform public.ci94a_legacy(u, 'Running', '2025-03-05T23:30:00Z', 25);
    insert into ci94a_case values ('history leaves the day', u,
      public.ci94a_garmin(u, 'ci94a-15', 'running', '2025-03-05T10:00:00Z', 10), true, 25);
    -- Days of the clock changes (30 Mar and 26 Oct 2025).
    u := public.ci94a_new_user(16);
    perform public.ci94a_legacy(u, 'Running', '2025-03-29T23:30:00Z', 25);
    insert into ci94a_case values ('spring clock change', u,
      public.ci94a_garmin(u, 'ci94a-16', 'running', '2025-03-30T05:00:00Z', 10), true, 0);
    u := public.ci94a_new_user(17);
    perform public.ci94a_legacy(u, 'Running', '2025-10-25T22:30:00Z', 25);
    insert into ci94a_case values ('autumn clock change', u,
      public.ci94a_garmin(u, 'ci94a-17', 'running', '2025-10-26T10:00:00Z', 10), true, 0);

    -- No actual shift with history of both kinds on the same day in both calendars (25 + 5 = 30): bookable while draining.
    u := public.ci94a_new_user(18);
    perform public.ci94a_legacy(u, 'Running', '2025-04-10T08:00:00Z', 25);
    perform public.ci948_book(u, public.ci948_shot(u, 'c94a0000-0000-4000-8000-0000000018a0', '2025-04-10T09:00:00Z', 5));
    insert into ci94a_case values ('no shift, history of both kinds', u,
      public.ci94a_garmin(u, 'ci94a-18', 'running', '2025-04-10T12:00:00Z', 10), false, 30);

    -- A manual entry (attempt never awarded) does not count toward the limit.
    u := public.ci94a_new_user(19);
    r := public.reserve_screenshot_activity_award(u, 'c94a0000-0000-4000-8000-0000000019a0', jsonb_build_object(
      'activity_type','Running','activity_date','2025-01-14T23:30:00Z','duration_minutes',140,'distance_km',25,
      'source','manual','source_key','ci94a:manual'));
    if r->>'status' = 'pending' then raise exception 'ci94a: manual entry is pending: %', r; end if;
    insert into ci94a_case values ('unawarded manual entry', u,
      public.ci94a_garmin(u, 'ci94a-19', 'running', '2025-01-15T00:30:00Z', 10), false, 0);

    -- Time zone changed after the reservation (possible before the migration): the recorded calendar is unknown, so the
    -- reservation is held (fail-closed), although the Zurich day would not change the snapshot.
    u := public.ci94a_new_user(20);
    perform public.ci94a_legacy(u, 'Running', '2025-01-15T12:00:00Z', 25);
    insert into ci94a_case values ('time zone changed after the reservation', u,
      public.ci94a_garmin(u, 'ci94a-20', 'running', '2025-01-15T00:30:00Z', 10), true, 25);
    update public.profiles set timezone = 'America/New_York' where id = u;

    -- Snapshots exactly as the deployed reservation functions computed them.
    for v_case in select * from ci94a_case loop
      if (v_case.r->>'daily_metric_before')::numeric is distinct from v_case.expect_before then
        raise exception 'ci94a: % snapshot % (expected %)', v_case.label, v_case.r->>'daily_metric_before', v_case.expect_before;
      end if;
    end loop;

    perform public.set_exp_award_maintenance('draining', 'ci94a: calendar check matrix');

    for v_case in select * from ci94a_case loop
      if public.exp_award_attempt_calendar_shifted((v_case.r->>'attempt_id')::uuid) is distinct from v_case.expect_shift then
        raise exception 'ci94a: % calendar_shifted is % (expected %)', v_case.label,
          public.exp_award_attempt_calendar_shifted((v_case.r->>'attempt_id')::uuid), v_case.expect_shift;
      end if;
    end loop;

    -- Shifted reservations of every type are held while draining, and nothing is written.
    for v_case in select * from ci94a_case c where c.expect_shift and (c.r->'activity'->>'source') = 'garmin'
                    and (c.r->'activity'->>'activity_type') = 'Running' loop
      perform public.ci94a_refused_leaves_nothing(v_case.user_id, v_case.r);
    end loop;
    for v_case in select * from ci94a_case where label in ('cycling', 'swimming') loop
      perform public.ci948_expect(format($q$select public.finalize_activity_award(%L, %L, 'eligible', 100, 'user_confirmed',
        '1.0.0', '{}'::jsonb)$q$, v_case.user_id, v_case.r->>'request_key'), 'MP412');
      if exists (select 1 from public.experience_transactions where activity_id = (v_case.r->>'activity_id')::uuid) then
        raise exception 'ci94a: % booked although held', v_case.label;
      end if;
    end loop;

    -- Not shifted: bookable while draining on its stored snapshot (30 km before -> 10 km at half rate = 500).
    select * into v_case from ci94a_case where label = 'no shift, history of both kinds';
    r := public.ci948_book(v_case.user_id, v_case.r);
    if (r->>'xp')::integer <> 500 or r->>'status' <> 'awarded' then raise exception 'ci94a: no-shift booking %', r; end if;

    -- Gate evidence: every shifted Garmin reservation is reported as calendar_shift_review (checked before the Garmin
    -- switch handling), the others as garmin_requires_exp_switch; the state is not safe.
    v_after := public.exp_award_maintenance_status();
    select coalesce(sum((e->>'count')::integer) filter (where e->>'handling' = 'calendar_shift_review'), 0)
      into v_count from jsonb_array_elements(v_after->'open_reservations_by_handling') e where e->>'source' = 'garmin';
    if v_count <> (select count(*) from ci94a_case where expect_shift) then
      raise exception 'ci94a: % Garmin reservations under calendar_shift_review: %', v_count, v_after;
    end if;
    select coalesce(sum((e->>'count')::integer) filter (where e->>'handling' = 'garmin_requires_exp_switch'), 0)
      into v_count from jsonb_array_elements(v_after->'open_reservations_by_handling') e where e->>'source' = 'garmin';
    if v_count <> v_switch_before + (select count(*) from ci94a_case c where not c.expect_shift
        and (c.r->'activity'->>'source') = 'garmin' and c.label <> 'no shift, history of both kinds') then
      raise exception 'ci94a: unexpected garmin_requires_exp_switch count %: %', v_count, v_after;
    end if;
    if (v_after->>'safe_for_timezone_migration')::boolean then raise exception 'ci94a: state reported safe'; end if;

    raise exception 'ci94a rollback' using errcode = 'P0003';
  exception when sqlstate 'P0003' then
    null;
  end;
end $$;

-- 3. The matrix left nothing behind; H is still open on its stale basis and the state is open again.
do $$
declare uh uuid := public.ci94a_user(1);
begin
  if public.exp_award_maintenance_state() <> 'open' then raise exception 'ci94a: state not restored'; end if;
  if exists (select 1 from auth.users where id::text like 'c94a0000-%' and id <> uh)
     or exists (select 1 from public.profiles where id::text like 'c94a0000-%' and id <> uh)
     or exists (select 1 from public.activities where user_id::text like 'c94a0000-%' and user_id <> uh)
     or exists (select 1 from pg_catalog.pg_class where relname = 'ci94a_case') then
    raise exception 'ci94a: the case matrix was not rolled back';
  end if;
  if (select count(*) from public.activity_award_attempts where user_id = uh and status = 'pending') <> 1
     or (select count(*) from public.experience_transactions where user_id = uh) <> 1
     or (select sum(exp_amount) from public.experience_transactions where user_id = uh) <> 2500
     or (select count(*) from public.garmin_activity_award_ledger where user_id = uh and status = 'pending') <> 1 then
    raise exception 'ci94a: H changed';
  end if;
end $$;

drop function public.ci94a_refused_leaves_nothing(uuid, jsonb);
drop function public.ci94a_garmin(uuid, text, text, timestamptz, numeric);
drop function public.ci94a_legacy(uuid, text, timestamptz, numeric, integer, text);
drop function public.ci94a_new_user(integer);
