-- Phase 9.4c.2: confirmed history + automatic Garmin EXP on a disposable PostgreSQL database. Synthetic data only.
-- Runs after supabase/proposals/garmin_exp_awards_9_4c2.sql (and the existing Garmin award fixtures).
select set_config('request.jwt.claim.role','service_role',false);
-- The disposable baseline stub predates this production column (supabase/schema.sql); finalize writes it.
alter table public.experience_transactions add column if not exists metadata jsonb not null default '{}'::jsonb;

-- Test helpers (dropped at the end): a complete sync and an Edge-equivalent reserve+finalize for running.
create or replace function public.ci94_sync(p_user uuid, p_rows jsonb) returns void language plpgsql as $$
declare v_token uuid;
begin
  v_token := public.claim_garmin_sync(p_user);
  if v_token is null then raise exception 'ci94: lease unavailable'; end if;
  perform public.upsert_garmin_activity_imports(p_user, v_token, p_rows);
  if public.finish_garmin_sync(p_user, v_token, true, null) is not true then raise exception 'ci94: lease not finished'; end if;
end $$;
create or replace function public.ci94_row(p_id text, p_type text, p_at timestamptz, p_seconds integer, p_meters numeric,
  p_quality text default 'complete', p_dups integer default 0) returns jsonb language sql as $$
  select jsonb_build_object('provider_activity_id',p_id,'activity_type',p_type,'started_at',p_at,
    'duration_seconds',p_seconds,'elapsed_duration_seconds',p_seconds,'moving_duration_seconds',p_seconds,
    'distance_meters',p_meters,'average_heart_rate_bpm',150,'maximum_heart_rate_bpm',175,'calories_kcal',400,
    'elevation_gain_meters',10,'average_cadence_steps_per_minute',170,'data_quality',p_quality,
    'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
    'possible_duplicate_count',p_dups,'updated_at',clock_timestamp())
$$;
-- Mirrors calculateActivityXp for running (100 EXP/km up to 30 km/day, then x0.5). Only used to finalize in SQL.
create or replace function public.ci94_book(p_user uuid, p_id text, p_mode text default 'confirmed') returns jsonb language plpgsql as $$
declare r jsonb; km numeric; before numeric; full_km numeric; xp integer;
begin
  r := public.reserve_garmin_activity_award(p_user, p_id, p_mode);
  if r->>'status' <> 'pending' then return r; end if;
  km := (r->'activity'->>'distance_km')::numeric;
  before := coalesce((r->>'daily_metric_before')::numeric, 0);
  full_km := least(km, greatest(0, 30 - before));
  xp := round(full_km * 100 + (km - full_km) * 50);
  return public.finalize_activity_award(p_user, (r->>'request_key')::uuid, 'eligible', xp, 'provider_verified', '1.0.0',
    jsonb_build_object('metric','distanceKm','measured_amount',km));
end $$;

insert into auth.users(id, created_at) values
  ('c9400000-0000-4000-8000-000000000001', '2024-01-01T00:00:00Z'),
  ('c9400000-0000-4000-8000-000000000002', '2024-01-01T00:00:00Z'),
  ('c9400000-0000-4000-8000-000000000003', '2024-01-01T00:00:00Z')
on conflict (id) do nothing;
insert into public.profiles(id, username) values
  ('c9400000-0000-4000-8000-000000000001', 'ci94 owner'),
  ('c9400000-0000-4000-8000-000000000002', 'ci94 other'),
  ('c9400000-0000-4000-8000-000000000003', 'ci94 activation')
on conflict (id) do nothing;
insert into public.seasons(season_key, name, starts_at, ends_at) values
  ('ci94-ended', 'CI ended season', date_trunc('second', now()) - interval '100 days', date_trunc('second', now()) - interval '100 days' + interval '2016 hours'),
  ('ci94-current', 'CI current season', date_trunc('second', now()) - interval '15 days', date_trunc('second', now()) - interval '15 days' + interval '2016 hours');

-- 1. One calendar: the signup default and the former UTC default are Europe/Zurich.
do $$ begin
  if (select timezone from public.profiles where id='c9400000-0000-4000-8000-000000000001') <> 'Europe/Zurich' then
    raise exception 'New profiles must default to Europe/Zurich';
  end if;
  if exists(select 1 from public.profiles where timezone='UTC') then
    raise exception 'Former UTC default profiles must use Europe/Zurich after the migration';
  end if;
end $$;

-- 2. Durable, write-once activation boundary (re-sync, clear/disconnect and re-activation keep it).
do $$
declare v_user uuid := 'c9400000-0000-4000-8000-000000000003'; v_first timestamptz; v_again timestamptz; v_token uuid;
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  v_token := public.claim_garmin_sync(v_user);
  v_first := public.activate_garmin_auto_awards(v_user);
  perform public.finish_garmin_sync(v_user, v_token, true, null);
  if v_first is null or (select activated_at from public.garmin_exp_award_activation where user_id=v_user) <> v_first then
    raise exception 'Activation must be stored durably';
  end if;
  perform public.clear_garmin_data(v_user);
  if (select automatic_exp_awards_activated_at from public.garmin_sync_state where user_id=v_user) is distinct from v_first then
    raise exception 'Clearing Garmin data must keep the activation boundary visible';
  end if;
  delete from public.garmin_sync_state where user_id=v_user;
  v_token := public.claim_garmin_sync(v_user);
  v_again := public.activate_garmin_auto_awards(v_user);
  perform public.finish_garmin_sync(v_user, v_token, true, null);
  if v_again is distinct from v_first
     or (select automatic_exp_awards_activated_at from public.garmin_sync_state where user_id=v_user) is distinct from v_first then
    raise exception 'Re-activation or reconnection must not move the activation boundary';
  end if;
  update public.garmin_sync_state set automatic_exp_awards_activated_at=null where user_id=v_user;
  if (select automatic_exp_awards_activated_at from public.garmin_sync_state where user_id=v_user) is distinct from v_first then
    raise exception 'The sync-state mirror must not be able to reset the boundary';
  end if;
  begin
    update public.garmin_exp_award_activation set activated_at=now() where user_id=v_user;
    raise exception 'ci94: write-once update unexpectedly succeeded';
  exception when sqlstate '55000' then null;
  end;
end $$;

-- 3. Owner history: imported before activation; activation set two days ago (activity time decides, not import time).
insert into public.garmin_exp_award_activation(user_id, activated_at)
values ('c9400000-0000-4000-8000-000000000001', date_trunc('second', now()) - interval '2 days');
select public.ci94_sync('c9400000-0000-4000-8000-000000000001', jsonb_build_array(
  public.ci94_row('ci94-hist-ended-season', 'running', date_trunc('second', now()) - interval '30 days', 1800, 5000),
  public.ci94_row('ci94-hist-current-season', 'running', date_trunc('second', now()) - interval '5 days', 2400, 8000),
  public.ci94_row('ci94-season-start', 'running', date_trunc('second', now()) - interval '15 days', 1500, 4000),
  public.ci94_row('ci94-season-start-minus', 'running', date_trunc('second', now()) - interval '15 days' - interval '1 second' - interval '3 hours', 1500, 4100),
  public.ci94_row('ci94-no-season', 'running', date_trunc('second', now()) - interval '200 days', 1500, 4200),
  public.ci94_row('ci94-future-auto', 'running', date_trunc('second', now()) - interval '1 day', 3000, 10000),
  public.ci94_row('ci94-late-import-history', 'running', date_trunc('second', now()) - interval '3 days', 1800, 6000),
  public.ci94_row('ci94-partial', 'running', date_trunc('second', now()) - interval '20 hours', 1800, null, 'partial'),
  public.ci94_row('ci94-implausible', 'running', date_trunc('second', now()) - interval '19 hours', 600, 10000),
  public.ci94_row('ci94-possible-dup', 'running', date_trunc('second', now()) - interval '18 hours', 1800, 5000, 'complete', 1),
  public.ci94_row('ci94-walking', 'walking', date_trunc('second', now()) - interval '17 hours', 3600, 5000),
  public.ci94_row('ci94-strength', 'strength', date_trunc('second', now()) - interval '16 hours', 3600, null),
  public.ci94_row('ci94-yoga', 'yoga', date_trunc('second', now()) - interval '15 hours', 3600, null)
));
do $$
declare v_user uuid := 'c9400000-0000-4000-8000-000000000001'; r jsonb; v_cur uuid; v_total bigint;
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  select id into v_cur from public.seasons where season_key='ci94-current';

  -- Automatic never books history before the boundary, and writes nothing for it.
  r := public.reserve_garmin_activity_award(v_user, 'ci94-hist-current-season', 'automatic');
  if r->>'status' <> 'skipped' or r->>'reason' <> 'before_activation'
     or exists(select 1 from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci94-hist-current-season') then
    raise exception 'Automatic mode must skip history before activation without a ledger row: %', r;
  end if;
  r := public.reserve_garmin_activity_award(v_user, 'ci94-late-import-history', 'automatic');
  if r->>'status' <> 'skipped' then raise exception 'A late import of pre-activation history must not auto-award'; end if;

  -- Confirmed history books with mode 'confirmed' and the season of the activity date.
  r := public.ci94_book(v_user, 'ci94-hist-current-season', 'confirmed');
  if (r->>'xp')::int <> 800 or (r->>'duplicate')::boolean then raise exception 'Confirmed history award failed: %', r; end if;
  if (select award_mode from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci94-hist-current-season') <> 'confirmed'
     or (select exp_award_mode from public.garmin_activity_imports where user_id=v_user and provider_activity_id='ci94-hist-current-season') <> 'confirmed'
     or (select exp_award_status from public.garmin_activity_imports where user_id=v_user and provider_activity_id='ci94-hist-current-season') <> 'awarded' then
    raise exception 'Confirmed mode and awarded status must be mirrored to ledger and import';
  end if;
  if (select et.season_id from public.experience_transactions et join public.garmin_activity_award_ledger l on l.activity_id=et.activity_id
      where l.user_id=v_user and l.provider_activity_id='ci94-hist-current-season') is distinct from v_cur then
    raise exception 'An activity inside the running season must count for that season';
  end if;

  -- Ended season and no season: permanent EXP only.
  perform public.ci94_book(v_user, 'ci94-hist-ended-season');
  perform public.ci94_book(v_user, 'ci94-no-season');
  perform public.ci94_book(v_user, 'ci94-season-start');
  perform public.ci94_book(v_user, 'ci94-season-start-minus');
  if exists(select 1 from public.experience_transactions et join public.garmin_activity_award_ledger l on l.activity_id=et.activity_id
      where l.user_id=v_user and l.provider_activity_id in ('ci94-hist-ended-season','ci94-no-season','ci94-season-start-minus')
        and et.season_id is not null) then
    raise exception 'Activities of an ended season or outside any season must not get season progress';
  end if;
  if (select et.season_id from public.experience_transactions et join public.garmin_activity_award_ledger l on l.activity_id=et.activity_id
      where l.user_id=v_user and l.provider_activity_id='ci94-season-start') is distinct from v_cur then
    raise exception 'An activity exactly at the season start belongs to that season';
  end if;
  if exists(select 1 from public.season_progress sp join public.seasons s on s.id=sp.season_id where sp.user_id=v_user and s.season_key='ci94-ended') then
    raise exception 'A later booking must never change an ended season';
  end if;
  if (select season_exp from public.season_progress where user_id=v_user and season_id=v_cur) <> 800 + 400 then
    raise exception 'Current season progress must contain exactly the in-season Garmin EXP';
  end if;

  -- Future activity after activation books automatically (mode 'automatic').
  r := public.ci94_book(v_user, 'ci94-future-auto', 'automatic');
  if (r->>'xp')::int <> 1000 then raise exception 'Automatic award after activation failed: %', r; end if;
  if (select exp_award_mode from public.garmin_activity_imports where user_id=v_user and provider_activity_id='ci94-future-auto') <> 'automatic' then
    raise exception 'Automatic mode must be visible on the import';
  end if;

  -- Not automatically awardable: missing data waits, implausible and possible duplicates need review, types unsupported.
  perform public.ci94_book(v_user, 'ci94-partial', 'automatic');
  perform public.ci94_book(v_user, 'ci94-implausible', 'automatic');
  perform public.ci94_book(v_user, 'ci94-possible-dup', 'automatic');
  perform public.ci94_book(v_user, 'ci94-walking', 'automatic');
  perform public.ci94_book(v_user, 'ci94-strength', 'automatic');
  perform public.ci94_book(v_user, 'ci94-yoga', 'automatic');
  if (select string_agg(provider_activity_id||'='||status, ',' order by provider_activity_id) from public.garmin_activity_award_ledger
      where user_id=v_user and provider_activity_id in ('ci94-partial','ci94-implausible','ci94-possible-dup','ci94-walking','ci94-strength','ci94-yoga'))
     <> 'ci94-implausible=requires_review,ci94-partial=awaiting_data,ci94-possible-dup=duplicate_review,ci94-strength=unsupported,ci94-walking=unsupported,ci94-yoga=unsupported' then
    raise exception 'Unexpected non-award statuses: %', (select string_agg(provider_activity_id||'='||status, ',') from public.garmin_activity_award_ledger where user_id=v_user);
  end if;
  if exists(select 1 from public.activities where user_id=v_user and source_key in
      ('garmin:ci94-partial','garmin:ci94-implausible','garmin:ci94-possible-dup','garmin:ci94-walking','garmin:ci94-strength','garmin:ci94-yoga')) then
    raise exception 'Non-awardable imports must not create progression activities';
  end if;

  -- Idempotency: repeated reserve/finalize never books twice.
  select total_exp into v_total from public.user_progress where user_id=v_user;
  r := public.ci94_book(v_user, 'ci94-future-auto', 'automatic');
  if not (r->>'duplicate')::boolean or r->>'status' <> 'awarded' then raise exception 'Repeated automatic booking must be a duplicate: %', r; end if;
  r := public.ci94_book(v_user, 'ci94-hist-current-season', 'confirmed');
  if not (r->>'duplicate')::boolean then raise exception 'Repeated confirmation must be a duplicate'; end if;
  if (select total_exp from public.user_progress where user_id=v_user) <> v_total then
    raise exception 'Repeated bookings must not change total EXP';
  end if;
  if (select count(*) from public.experience_transactions where user_id=v_user) <> 6 then
    raise exception 'Expected exactly six Garmin EXP transactions, found %', (select count(*) from public.experience_transactions where user_id=v_user);
  end if;
end $$;

-- 4. Missing data is re-checked on the next sync and then booked once.
select public.ci94_sync('c9400000-0000-4000-8000-000000000001', jsonb_build_array(
  public.ci94_row('ci94-partial', 'running', date_trunc('second', now()) - interval '20 hours', 1800, 5000)));
do $$
declare v_user uuid := 'c9400000-0000-4000-8000-000000000001'; r jsonb;
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  r := public.ci94_book(v_user, 'ci94-partial', 'automatic');
  if (r->>'xp')::int <> 500 then raise exception 'Completed data must be awarded on the next sync: %', r; end if;
end $$;

-- 5. Re-sync with identical values, then clear + re-import: no new activity, booking or marker; link and mode restored.
do $$
declare v_user uuid := 'c9400000-0000-4000-8000-000000000001'; v_acts bigint; v_tx bigint; v_ledger bigint;
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  select count(*) into v_acts from public.activities where user_id=v_user;
  select count(*) into v_tx from public.experience_transactions where user_id=v_user;
  select count(*) into v_ledger from public.garmin_activity_award_ledger where user_id=v_user;
  perform public.ci94_sync(v_user, jsonb_build_array(
    public.ci94_row('ci94-future-auto', 'running', date_trunc('second', now()) - interval '1 day', 3000, 10000)));
  perform public.clear_garmin_data(v_user);
  perform public.ci94_sync(v_user, jsonb_build_array(
    public.ci94_row('ci94-future-auto', 'running', date_trunc('second', now()) - interval '1 day', 3000, 10000),
    public.ci94_row('ci94-hist-current-season', 'running', date_trunc('second', now()) - interval '5 days', 2400, 8000)));
  perform public.ci94_book(v_user, 'ci94-future-auto', 'automatic');
  perform public.ci94_book(v_user, 'ci94-hist-current-season', 'confirmed');
  if (select count(*) from public.activities where user_id=v_user) <> v_acts
     or (select count(*) from public.experience_transactions where user_id=v_user) <> v_tx
     or (select count(*) from public.garmin_activity_award_ledger where user_id=v_user) <> v_ledger then
    raise exception 'Re-sync or clear + re-import must not create activities, bookings or ledger rows';
  end if;
  if (select string_agg(exp_award_status||':'||coalesce(exp_award_mode,'-')||':'||(linked_activity_id is not null)::text||':'||(provider_changed_at is null)::text, ',' order by provider_activity_id)
      from public.garmin_activity_imports where user_id=v_user) <> 'awarded:automatic:true:true,awarded:confirmed:true:true' then
    raise exception 'Re-import must restore status, mode and link without change markers: %',
      (select string_agg(provider_activity_id||'='||exp_award_status||':'||coalesce(exp_award_mode,'-'), ',') from public.garmin_activity_imports where user_id=v_user);
  end if;
end $$;

-- 6. Provider-side edits are marked against the booking basis; EXP and the booked activity stay unchanged.
do $$
declare v_user uuid := 'c9400000-0000-4000-8000-000000000001'; v_total bigint; v_km numeric;
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  select total_exp into v_total from public.user_progress where user_id=v_user;
  perform public.ci94_sync(v_user, jsonb_build_array(
    public.ci94_row('ci94-future-auto', 'running', date_trunc('second', now()) - interval '1 day', 3000, 10500)));
  if (select provider_changed_at from public.garmin_activity_imports where user_id=v_user and provider_activity_id='ci94-future-auto') is null
     or (select provider_change_fields from public.garmin_activity_imports where user_id=v_user and provider_activity_id='ci94-future-auto') <> array['distance_meters'] then
    raise exception 'A changed distance after booking must be marked';
  end if;
  select a.distance_km into v_km from public.activities a join public.garmin_activity_award_ledger l on l.activity_id=a.id
   where l.user_id=v_user and l.provider_activity_id='ci94-future-auto';
  if v_km <> 10 or (select total_exp from public.user_progress where user_id=v_user) <> v_total
     or (select (award_basis->>'distance_meters')::numeric from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci94-future-auto') <> 10000 then
    raise exception 'The booked activity, booking basis and EXP must stay unchanged after a provider edit';
  end if;
  perform public.ci94_sync(v_user, jsonb_build_array(
    public.ci94_row('ci94-future-auto', 'running', date_trunc('second', now()) - interval '1 day', 3000, 10000)));
  if (select provider_changed_at from public.garmin_activity_imports where user_id=v_user and provider_activity_id='ci94-future-auto') is not null then
    raise exception 'A value back on the booking basis must clear the change marker';
  end if;
  perform public.ci94_sync(v_user, jsonb_build_array(
    public.ci94_row('ci94-future-auto', 'cycling', date_trunc('second', now()) - interval '1 day' + interval '10 minutes', 3100, 10000)));
  if (select provider_change_fields from public.garmin_activity_imports where user_id=v_user and provider_activity_id='ci94-future-auto')
     <> array['activity_type','started_at','duration_seconds'] then
    raise exception 'Type, start and duration edits must be marked';
  end if;
end $$;

-- 7. Screenshot after a Garmin booking is a duplicate; screenshot first suppresses the Garmin booking.
do $$
declare v_user uuid := 'c9400000-0000-4000-8000-000000000001'; r jsonb; v_tx bigint; v_req uuid := 'c9400000-0000-4000-8000-0000000000a1';
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  select count(*) into v_tx from public.experience_transactions where user_id=v_user;
  r := public.reserve_screenshot_activity_award(v_user, 'c9400000-0000-4000-8000-0000000000a0',
    jsonb_build_object('activity_type','Running','activity_date', date_trunc('second', now()) - interval '5 days' + interval '1 minute',
      'duration_minutes',40,'distance_km',8,'distance_meters',8000,'source','screenshot','screenshot_confirmed',true,
      'validation_status','user_confirmed'));
  if not coalesce((r->>'duplicate')::boolean,false) then raise exception 'Screenshot after Garmin booking must be a duplicate: %', r; end if;

  r := public.reserve_screenshot_activity_award(v_user, v_req,
    jsonb_build_object('activity_type','Running','activity_date', date_trunc('second', now()) - interval '10 hours',
      'duration_minutes',30,'distance_km',6,'distance_meters',6000,'source','screenshot','screenshot_confirmed',true,
      'validation_status','user_confirmed'));
  perform public.finalize_activity_award(v_user, v_req, 'eligible', 600, 'user_confirmed', '1.0.0', '{}'::jsonb);
  perform public.ci94_sync(v_user, jsonb_build_array(
    public.ci94_row('ci94-after-screenshot', 'running', date_trunc('second', now()) - interval '10 hours' + interval '2 minutes', 1810, 6010)));
  r := public.ci94_book(v_user, 'ci94-after-screenshot', 'automatic');
  if r->>'status' <> 'duplicate_suppressed' then raise exception 'Garmin after an awarded screenshot must be suppressed: %', r; end if;
  if (select count(*) from public.experience_transactions where user_id=v_user) <> v_tx + 1 then
    raise exception 'Only the screenshot may have earned EXP in the cross-source cases';
  end if;
end $$;

-- 8. Daily limit across sources on the same Zurich day (winter midnight), DST days and the stored local dates.
do $$
declare v_user uuid := 'c9400000-0000-4000-8000-000000000002'; r jsonb; v_req uuid := 'c9400000-0000-4000-8000-0000000000b1';
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  -- 2025-01-15 00:30 Zurich = 2025-01-14 23:30 UTC: a UTC calendar would split this day.
  r := public.reserve_screenshot_activity_award(v_user, v_req,
    jsonb_build_object('activity_type','Running','activity_date','2025-01-14T23:30:00Z','duration_minutes',150,
      'distance_km',25,'distance_meters',25000,'source','screenshot','screenshot_confirmed',true,'validation_status','user_confirmed'));
  perform public.finalize_activity_award(v_user, v_req, 'eligible', 2500, 'user_confirmed', '1.0.0', '{}'::jsonb);
  perform public.ci94_sync(v_user, jsonb_build_array(
    public.ci94_row('ci94-cap-garmin', 'running', '2025-01-15T17:00:00Z', 3600, 10000),
    public.ci94_row('ci94-dst-spring', 'running', '2025-03-29T23:30:00Z', 1800, 5000),
    public.ci94_row('ci94-dst-autumn', 'running', '2025-10-25T22:30:00Z', 1800, 5000)));
  r := public.ci94_book(v_user, 'ci94-cap-garmin', 'confirmed');
  if (r->>'xp')::int <> 750 then raise exception 'Garmin must continue the screenshot daily total on the Zurich day (500+250 EXP): %', r; end if;
  perform public.ci94_book(v_user, 'ci94-dst-spring', 'confirmed');
  perform public.ci94_book(v_user, 'ci94-dst-autumn', 'confirmed');
  if (select string_agg(aa.local_date::text, ',' order by aa.local_date) from public.activity_award_attempts aa
      where aa.user_id=v_user) <> '2025-01-15,2025-01-15,2025-03-30,2025-10-26' then
    raise exception 'Award days must follow Europe/Zurich incl. DST: %',
      (select string_agg(aa.local_date::text, ',' order by aa.local_date) from public.activity_award_attempts aa where aa.user_id=v_user);
  end if;
end $$;

-- 9. Aborted booking (reserved, not finalized) resumes with the same request key; partial batches never re-book.
select public.ci94_sync('c9400000-0000-4000-8000-000000000002', jsonb_build_array(
  public.ci94_row('ci94-abort-a', 'running', '2025-02-01T08:00:00Z', 1800, 5000),
  public.ci94_row('ci94-abort-b', 'running', '2025-02-02T08:00:00Z', 1800, 5000)));
do $$
declare v_user uuid := 'c9400000-0000-4000-8000-000000000002'; first jsonb; again jsonb; v_tx bigint;
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  perform public.ci94_book(v_user, 'ci94-abort-a', 'confirmed');                       -- batch item 1 succeeded
  first := public.reserve_garmin_activity_award(v_user, 'ci94-abort-b', 'confirmed');  -- batch item 2 aborted after reserve
  select count(*) into v_tx from public.experience_transactions where user_id=v_user;
  again := public.reserve_garmin_activity_award(v_user, 'ci94-abort-b', 'confirmed');
  if again->>'request_key' <> first->>'request_key' or again->>'status' <> 'pending' or again->'activity' is null then
    raise exception 'A pending reservation must be resumable with its original request key';
  end if;
  perform public.ci94_book(v_user, 'ci94-abort-a', 'confirmed');
  perform public.ci94_book(v_user, 'ci94-abort-b', 'confirmed');
  if (select count(*) from public.experience_transactions where user_id=v_user) <> v_tx + 1 then
    raise exception 'Retrying a partial batch must book only the unfinished item';
  end if;
  if (select count(*) from public.activities where user_id=v_user and source_key='garmin:ci94-abort-b') <> 1 then
    raise exception 'Resuming must not create a second activity';
  end if;
end $$;

-- 10. Foreign ids, invalid modes and client roles are rejected.
do $$
declare v_other uuid := 'c9400000-0000-4000-8000-000000000002';
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  begin
    perform public.reserve_garmin_activity_award(v_other, 'ci94-future-auto', 'confirmed');
    raise exception 'ci94: foreign id accepted';
  exception when sqlstate 'P0002' then null;
  end;
  begin
    perform public.reserve_garmin_activity_award(v_other, 'ci94-abort-a', 'bulk');
    raise exception 'ci94: invalid mode accepted';
  exception when sqlstate '22023' then null;
  end;
  perform set_config('request.jwt.claim.role','authenticated',true);
  begin
    perform public.reserve_garmin_activity_award(v_other, 'ci94-abort-a', 'confirmed');
    raise exception 'ci94: client role accepted';
  exception when sqlstate '42501' then null;
  end;
  if has_function_privilege('authenticated','public.reserve_garmin_activity_award(uuid,text,text)','EXECUTE')
     or has_function_privilege('anon','public.reserve_garmin_activity_award(uuid,text,text)','EXECUTE')
     or not has_function_privilege('service_role','public.reserve_garmin_activity_award(uuid,text,text)','EXECUTE')
     or has_function_privilege('authenticated','public.reserve_garmin_activity_award(uuid,text)','EXECUTE')
     or has_function_privilege('anon','public.reserve_garmin_activity_award(uuid,text)','EXECUTE') then
    raise exception 'Reserve RPC grants are wrong';
  end if;
  -- 9.4c.4: the mode has no default; the old two-argument signature only exists as a refusing stub (see 9-4c4 fixture).
  if pg_get_function_arguments('public.reserve_garmin_activity_award(uuid,text,text)'::regprocedure) ilike '%default%' then
    raise exception 'The award mode must not have a default';
  end if;
  if has_table_privilege('authenticated','public.garmin_exp_award_activation','SELECT')
     or has_table_privilege('service_role','public.garmin_exp_award_activation','SELECT') then
    raise exception 'The activation table must be private';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.garmin_exp_award_activation'::regclass) then
    raise exception 'The activation table must have RLS enabled';
  end if;
end $$;

-- 11. Prepared race for the parallel automatic/confirmed reservation step (executed by CI in two sessions).
select public.ci94_sync('c9400000-0000-4000-8000-000000000001', jsonb_build_array(
  public.ci94_row('ci94-race', 'running', date_trunc('second', now()) - interval '12 hours', 1800, 5000)));
