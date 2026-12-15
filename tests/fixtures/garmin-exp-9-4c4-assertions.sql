-- Phase 9.4c.4: daily limits across the time-zone change (P1) and fail-closed old callers (P2).
-- Runs after garmin-exp-9-4c4-pre-migration.sql and after supabase/proposals/garmin_exp_awards_9_4c2.sql was applied
-- twice. Synthetic data only.
select set_config('request.jwt.claim.role','service_role',false);

-- P1-a. Re-dating: every legacy attempt now sits on the Zurich day of its activity; the original value is preserved once.
do $$
declare u uuid := 'c9440000-0000-4000-8000-000000000001'; v_bad integer; v_midnight_day date := (now() at time zone 'Europe/Zurich')::date;
begin
  select count(*) into v_bad from public.activity_award_attempts aa join public.activities a on a.id = aa.activity_id
   where aa.local_date <> (a.activity_date at time zone 'Europe/Zurich')::date;
  if v_bad <> 0 then raise exception 'ci944: % attempts are not on their Zurich day', v_bad; end if;

  if (select array_agg(aa.local_date::text || '<-' || coalesce(aa.local_date_recorded::text, '=') order by a.activity_date)
        from public.activity_award_attempts aa join public.activities a on a.id = aa.activity_id
       where aa.user_id = u and a.activity_date < '2026-01-01')
     <> array[
       '2025-01-01<-2024-12-31',   -- L5 year change
       '2025-01-14<-=',            -- L1 before Zurich midnight: unchanged, nothing recorded
       '2025-01-15<-2025-01-14',   -- L2 after Zurich midnight
       '2025-01-15<-2025-01-14',   -- L13 manual
       '2025-02-02<-2025-02-01',   -- L8 (open until the maintenance phase)
       '2025-03-30<-2025-03-29',   -- L6 spring DST day
       '2025-04-05<-2025-04-04',   -- L9 exhausted day
       '2025-07-10<-=',            -- L4 summer, before Zurich midnight
       '2025-07-11<-2025-07-10',   -- L3 summer, after Zurich midnight
       '2025-08-21<-2025-08-20',   -- L10 Garmin
       '2025-10-26<-2025-10-25']   -- L7 autumn DST day
  then
    raise exception 'ci944: unexpected re-dating %', (select array_agg(aa.local_date::text || '<-' || coalesce(aa.local_date_recorded::text, '=') order by a.activity_date)
        from public.activity_award_attempts aa join public.activities a on a.id = aa.activity_id where aa.user_id = u and a.activity_date < '2026-01-01');
  end if;
  if (select count(*) from public.activity_award_attempts where user_id = u and activity_type = 'pushups'
        and local_date = v_midnight_day and local_date_recorded = v_midnight_day - 1) <> 2 then
    raise exception 'ci944: Nose Counter and camera legacy attempts were not moved to today''s Zurich day';
  end if;
  -- The recorded value equals the snapshot taken before the migration (second run did not overwrite it).
  if exists (select 1 from public.activity_award_attempts aa join public.ci944_snapshot s on s.kind = 'attempt_date' and s.key = aa.id::text
              where coalesce(aa.local_date_recorded, aa.local_date)::text <> s.value) then
    raise exception 'ci944: original local_date values were not preserved';
  end if;
  -- 9.4c.8: L8 was still open when the maintenance phase started and was booked while draining (before the migration).
  if (select status from public.activity_award_attempts where request_key = 'c9440000-0000-4000-8000-0000000000a8') <> 'awarded' then
    raise exception 'ci944: the reservation open before the maintenance phase was not booked while draining';
  end if;
end $$;

-- P1-b. Nothing else changed: EXP transactions, total and season EXP, levels, activities and attempt bookkeeping.
do $$
declare v_diff integer;
begin
  select count(*) into v_diff from (
    (select kind, key, value from public.ci944_snapshot where kind <> 'attempt_date'
     except
     select * from (
       select 'tx', et.id::text, concat_ws('|', et.user_id, et.activity_id, et.transaction_type, et.exp_amount, et.created_at, et.idempotency_key)
         from public.experience_transactions et
       union all select 'progress', up.user_id::text, concat_ws('|', up.total_exp, up.current_level) from public.user_progress up
       union all select 'season', sp.user_id::text || ':' || sp.season_id::text, concat_ws('|', sp.season_exp, sp.season_level) from public.season_progress sp
       union all select 'activity', a.id::text, concat_ws('|', a.user_id, a.activity_type, a.activity_date, a.distance_km, a.source) from public.activities a
       union all select 'attempt', aa.id::text, concat_ws('|', aa.user_id, aa.activity_id, aa.request_key, aa.status, aa.metric_amount,
         aa.daily_metric_before, aa.result_xp, aa.counts_toward_cap, aa.season_id,
         aa.transaction_id) from public.activity_award_attempts aa) now_state)
  ) changed;
  if v_diff <> 0 then raise exception 'ci944: % snapshot rows changed or disappeared during the migration', v_diff; end if;
  if (select count(*) from public.ci944_snapshot where kind = 'attempt') <> (select count(*) from public.activity_award_attempts) then
    raise exception 'ci944: attempts were lost or added by the migration';
  end if;
end $$;

-- P1-c. Later bookings on the same Zurich day see the re-dated legacy attempts exactly once (all sources).
do $$
declare
  u uuid := 'c9440000-0000-4000-8000-000000000001';
  r jsonb;
  v_case record;
begin
  perform public.ci944_sync(u, jsonb_build_array(
    public.ci944_row('ci944-g-jan15', '2025-01-15T10:00:00Z', 10),
    public.ci944_row('ci944-g-jan14', '2025-01-14T12:00:00Z', 2),
    public.ci944_row('ci944-g-jul11', '2025-07-11T08:00:00Z', 3),
    public.ci944_row('ci944-g-jul10', '2025-07-10T08:00:00Z', 1),
    public.ci944_row('ci944-g-jan01', '2025-01-01T09:00:00Z', 2),
    public.ci944_row('ci944-g-dec31', '2024-12-31T09:00:00Z', 2),
    public.ci944_row('ci944-g-mar30', '2025-03-30T09:00:00Z', 2),
    public.ci944_row('ci944-g-oct26', '2025-10-26T09:00:00Z', 2),
    public.ci944_row('ci944-g-feb02', '2025-02-02T09:00:00Z', 2),
    public.ci944_row('ci944-g-apr05', '2025-04-05T09:00:00Z', 10)));
  for v_case in select * from (values
      -- id, expected daily_metric_before, expected EXP
      ('ci944-g-jan15', 25::numeric, 750),   -- L2 (after Zurich midnight) counts; L1 and manual L13 do not: 5 km full + 5 km x0.5
      ('ci944-g-jan14', 5, 200),             -- only L1; L2 moved to 15 Jan
      ('ci944-g-jul11', 6, 300),             -- summer: L3
      ('ci944-g-jul10', 4, 100),             -- summer: L4 only
      ('ci944-g-jan01', 8, 200),             -- year change: L5
      ('ci944-g-dec31', 0, 200),             -- L5 left 31 Dec
      ('ci944-g-mar30', 7, 200),             -- spring DST day
      ('ci944-g-oct26', 9, 200),             -- autumn DST day
      ('ci944-g-feb02', 12, 200),            -- L8 (booked while draining) counts
      ('ci944-g-apr05', 30, 500)             -- day already exhausted by L9: reduced rate only
    ) as t(id, before, xp)
  loop
    r := public.reserve_garmin_activity_award(u, v_case.id, 'confirmed');
    if (r->>'daily_metric_before')::numeric <> v_case.before then
      raise exception 'ci944: % expected daily_metric_before %, got %', v_case.id, v_case.before, r->>'daily_metric_before';
    end if;
    perform public.ci944_finalize(u, r);
    if (select et.exp_amount from public.experience_transactions et join public.garmin_activity_award_ledger l on l.activity_id = et.activity_id
         where l.user_id = u and l.provider_activity_id = v_case.id) is distinct from v_case.xp then
      raise exception 'ci944: % expected % EXP', v_case.id, v_case.xp;
    end if;
  end loop;

  -- Garmin and screenshot on the same Zurich day: the screenshot sees the legacy Garmin 10 km of 21 Aug.
  r := public.ci944_shot(u, 'c9440000-0000-4000-8000-0000000000e1', '2025-08-21T09:00:00Z', 5, false);
  if (r->>'daily_metric_before')::numeric <> 10 then
    raise exception 'ci944: screenshot on 21 Aug must see the legacy Garmin attempt: %', r;
  end if;
  perform public.ci944_finalize(u, r, 'c9440000-0000-4000-8000-0000000000e1');

  -- Nose Counter now: sees the legacy Nose Counter (40) and camera (30) push-ups of today's Zurich day.
  r := public.reserve_nose_counter_award(u, 'c9440000-0000-4000-8000-0000000000e2', jsonb_build_object(
    'activity_type','pushups','source','nose_counter','source_key','c9440000-0000-4000-8000-0000000000e2',
    'activity_date',now()::text,'duration_minutes',2,'repetitions',10,'nose_counter_confirmed',true));
  if (r->>'daily_metric_before')::numeric <> 70 then
    raise exception 'ci944: Nose Counter must see legacy Nose Counter and camera push-ups of today: %', r;
  end if;
end $$;

-- P1-d. New attempts are written on the Zurich day and leave local_date_recorded empty; profiles stay pinned to Zurich.
do $$
declare u uuid := 'c9440000-0000-4000-8000-000000000001';
begin
  if exists (select 1 from public.activity_award_attempts aa join public.activities a on a.id = aa.activity_id
              where aa.user_id = u and aa.created_at > (select max(created_at) from public.activity_award_attempts
                where request_key = 'c9440000-0000-4000-8000-0000000000c1')
                and (aa.local_date_recorded is not null or aa.local_date <> (a.activity_date at time zone 'Europe/Zurich')::date)) then
    raise exception 'ci944: new attempts must be on their Zurich day without a recorded legacy value';
  end if;
  update public.profiles set timezone = 'UTC' where id = u;
  insert into auth.users(id, created_at) values ('c9440000-0000-4000-8000-000000000003', now()) on conflict do nothing;
  insert into public.profiles(id, username, timezone) values ('c9440000-0000-4000-8000-000000000003', 'ci944 new', 'America/New_York')
    on conflict (id) do nothing;
  if exists (select 1 from public.profiles where id in ('c9440000-0000-4000-8000-000000000001','c9440000-0000-4000-8000-000000000003')
              and timezone <> 'Europe/Zurich') then
    raise exception 'ci944: profiles.timezone must stay Europe/Zurich';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'timezone', 'UPDATE') then
    raise exception 'ci944: clients must not be able to change profiles.timezone';
  end if;
  if not has_column_privilege('authenticated', 'public.profiles', 'username', 'UPDATE') then
    raise exception 'ci944: unrelated profile grants must stay';
  end if;
end $$;

-- P2. Old garmin-personal (two arguments), missing or invalid modes: refused without any write; explicit modes work.
do $$
declare
  u uuid := 'c9440000-0000-4000-8000-000000000001';
  r jsonb;
  v_counts bigint[];
  v_after bigint[];
begin
  perform public.ci944_sync(u, jsonb_build_array(
    public.ci944_row('ci944-p2-history', '2025-05-05T08:00:00Z', 4),
    public.ci944_row('ci944-p2-future', now() - interval '1 hour', 4)));
  select array[(select count(*) from public.garmin_activity_award_ledger where user_id = u),
               (select count(*) from public.activity_award_attempts where user_id = u),
               (select count(*) from public.activities where user_id = u),
               (select count(*) from public.experience_transactions where user_id = u)] into v_counts;

  -- The exact call an older deployed garmin-personal makes (named arguments, no mode).
  begin
    r := public.reserve_garmin_activity_award(p_user_id => u, p_provider_activity_id => 'ci944-p2-history');
    raise exception 'ci944: the two-argument call must be refused';
  exception when sqlstate '22023' then null;
  end;
  begin
    r := public.reserve_garmin_activity_award(u, 'ci944-p2-future');
    raise exception 'ci944: the two-argument call must be refused';
  exception when sqlstate '22023' then null;
  end;
  begin
    r := public.reserve_garmin_activity_award(u, 'ci944-p2-history', null);
    raise exception 'ci944: a null mode must be refused';
  exception when sqlstate '22023' then null;
  end;
  begin
    r := public.reserve_garmin_activity_award(u, 'ci944-p2-history', 'CONFIRMED');
    raise exception 'ci944: an unknown mode must be refused';
  exception when sqlstate '22023' then null;
  end;
  -- Automatic path without any activation: nothing is booked (history or not).
  r := public.reserve_garmin_activity_award(u, 'ci944-p2-history', 'automatic');
  if r->>'status' <> 'skipped' or r->>'reason' <> 'before_activation' then raise exception 'ci944: automatic without activation: %', r; end if;
  r := public.reserve_garmin_activity_award(u, 'ci944-p2-future', 'automatic');
  if r->>'status' <> 'skipped' then raise exception 'ci944: automatic without activation must skip: %', r; end if;
  select array[(select count(*) from public.garmin_activity_award_ledger where user_id = u),
               (select count(*) from public.activity_award_attempts where user_id = u),
               (select count(*) from public.activities where user_id = u),
               (select count(*) from public.experience_transactions where user_id = u)] into v_after;
  if v_after <> v_counts then raise exception 'ci944: refused or skipped calls wrote data (% -> %)', v_counts, v_after; end if;

  -- After activation: history stays out of the automatic path, the new activity is booked automatically.
  perform public.activate_garmin_auto_awards(u);
  r := public.reserve_garmin_activity_award(u, 'ci944-p2-history', 'automatic');
  if r->>'status' <> 'skipped' or r->>'reason' <> 'before_activation' then raise exception 'ci944: history in the automatic path: %', r; end if;
  -- The activation time is now(); the "future" import started an hour earlier, so it is history as well.
  r := public.reserve_garmin_activity_award(u, 'ci944-p2-future', 'automatic');
  if r->>'status' <> 'skipped' then raise exception 'ci944: activity before the activation must not be booked automatically: %', r; end if;
  perform public.ci944_sync(u, jsonb_build_array(public.ci944_row('ci944-p2-after', now(), 4)));
  r := public.ci944_finalize(u, public.reserve_garmin_activity_award(u, 'ci944-p2-after', 'automatic'));
  if (select award_mode from public.garmin_activity_award_ledger where user_id = u and provider_activity_id = 'ci944-p2-after') <> 'automatic'
     or (select status from public.garmin_activity_award_ledger where user_id = u and provider_activity_id = 'ci944-p2-after') <> 'awarded' then
    raise exception 'ci944: regular automatic award failed';
  end if;
  -- Explicit owner confirmation books the history activity.
  r := public.ci944_finalize(u, public.reserve_garmin_activity_award(u, 'ci944-p2-history', 'confirmed'));
  if (select award_mode from public.garmin_activity_award_ledger where user_id = u and provider_activity_id = 'ci944-p2-history') <> 'confirmed' then
    raise exception 'ci944: explicit confirmation failed';
  end if;
  -- The stub is service-role only and has no default fallback.
  if has_function_privilege('authenticated', 'public.reserve_garmin_activity_award(uuid,text)', 'EXECUTE')
     or pg_get_function_arguments('public.reserve_garmin_activity_award(uuid,text,text)'::regprocedure) ilike '%default%' then
    raise exception 'ci944: reserve signatures are not fail-closed';
  end if;
end $$;

-- Prepared race (two sessions, same re-dated Zurich day 15 Jan, legacy 20 km stored as 14 Jan in UTC).
select public.ci944_sync('c9440000-0000-4000-8000-000000000002', jsonb_build_array(
  public.ci944_row('ci944-race-a', '2025-01-15T10:00:00Z', 8),
  public.ci944_row('ci944-race-b', '2025-01-15T14:00:00Z', 8)));
