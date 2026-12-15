-- Phase 9.4c.8 race: results of the sessions (garmin-exp-9-4c8-race-*.sql) and of tests/tools/deployed-edge-compat.mjs.
do $$
declare
  u uuid := 'c9480000-0000-4000-8000-0000000000f1';
  t record;
begin
  select max(at) filter (where event = 'p1_reserve_committed') as p1_reserve,
         max(at) filter (where event = 'p1_finalizer_ended') as p1_finalizer,
         max(at) filter (where event = 'p1_migration_started') as p1_m_start,
         max(at) filter (where event = 'p1_migration_ended') as p1_m_end,
         max(at) filter (where event = 'p2_finalizer_committed') as p2_finalizer,
         max(at) filter (where event = 'p2_migration_started') as p2_m_start,
         max(at) filter (where event = 'p2_migration_ended') as p2_m_end,
         max(at) filter (where event = 'p2_behind_started') as p2_behind_start,
         max(at) filter (where event = 'p2_behind_finalizer_done') as p2_behind_fin,
         max(at) filter (where event = 'p2_behind_done') as p2_behind_done,
         count(*) as n
    into t from public.ci948r_log;
  if t.n <> 10 then raise exception 'ci948r: expected 10 session events, got %', t.n; end if;
  -- Phase 1: the migration started while the late reservation and the old finalizer were still open, waited for both and
  -- only then checked (it saw the late reservation, see the CI step: "Open EXP reservations exist (2)").
  if not (t.p1_m_start < t.p1_reserve and t.p1_m_start < t.p1_finalizer
          and t.p1_m_end >= t.p1_reserve and t.p1_m_end >= t.p1_finalizer - interval '1 second') then
    raise exception 'ci948r: phase 1 migration did not wait for the running sessions: %', t;
  end if;
  -- Phase 2: the migration waited for the running finalization; the session that started behind it finished after it.
  if not (t.p2_m_start < t.p2_finalizer and t.p2_m_end >= t.p2_finalizer
          and t.p2_behind_start < t.p2_m_end and t.p2_behind_fin >= t.p2_m_end - interval '1 second') then
    raise exception 'ci948r: phase 2 ordering wrong: %', t;
  end if;
  -- X booked exactly once before the migration (800), the late reservation Y once while draining (600). The refused
  -- bookings wrote nothing; nothing is open.
  if (select string_agg(exp_amount::text, ',' order by exp_amount desc) from public.experience_transactions where user_id = u) <> '800,600'
     or (select count(*) from public.activities where user_id = u) <> 2
     or exists (select 1 from public.activity_award_attempts where status = 'pending') then
    raise exception 'ci948r: unexpected bookings for the race user';
  end if;
  if public.exp_award_maintenance_state() <> 'open' or exists (select 1 from public.profiles where timezone <> 'Europe/Zurich') then
    raise exception 'ci948r: expected the released state on the Zurich calendar';
  end if;
end $$;
