-- Phase 9.4c.6: the migration runs while bookings run. Fresh CI chain WITHOUT the proposal (profile still UTC).
-- Synthetic data only. Sessions (see .github/workflows/phase6-camera.yml):
--   hold   : finalizes an open reservation with the deployed Edge semantics and keeps its transaction open (6 s);
--   migrate: the proposal, started while "hold" is open -> waits for it (EXCLUSIVE lock on award attempts);
--   stale  : the deployed Edge finalizes a reservation whose snapshot the migration re-issues -> must wait and be refused;
--   reserve: a new screenshot reservation on the same Zurich day -> must wait for the migration and use Europe/Zurich.
select set_config('request.jwt.claim.role','service_role',false);
alter table public.experience_transactions add column if not exists metadata jsonb not null default '{}'::jsonb;
insert into auth.users(id, created_at) values
  ('c9460000-0000-4000-8000-0000000000f1', '2024-01-01T00:00:00Z'),
  ('c9460000-0000-4000-8000-0000000000e1', '2024-01-01T00:00:00Z')  -- deployed Edge compatibility (tests/tools/deployed-edge-compat.mjs)
on conflict (id) do nothing;
insert into public.profiles(id, username, timezone) values
  ('c9460000-0000-4000-8000-0000000000f1', 'ci946 race', 'UTC'),
  ('c9460000-0000-4000-8000-0000000000e1', 'ci946 compat', 'UTC')
on conflict (id) do update set timezone = 'UTC';
-- Session timing (proves that "stale" and "reserve" really ran while the migration held its locks).
drop table if exists public.ci946r_log;
create table public.ci946r_log(event text primary key, at timestamptz not null);
create or replace function public.ci946r_payload(p_key uuid, p_at timestamptz, p_km numeric) returns jsonb language sql as $$
  select jsonb_build_object('activity_type','Running','activity_date',p_at,'duration_minutes',round(p_km*5.5),
    'distance_km',p_km,'distance_meters',p_km*1000,'source','screenshot','source_key','ci946r:' || p_key::text,
    'screenshot_confirmed',true,'validation_status','user_confirmed')
$$;
create or replace function public.ci946r_xp(p_km numeric, p_before numeric) returns integer language sql immutable as $$
  select round(least(p_km, greatest(0, 30 - p_before)) * 100 + (p_km - least(p_km, greatest(0, 30 - p_before))) * 50)::integer
$$;
do $$
declare u uuid := 'c9460000-0000-4000-8000-0000000000f1'; r jsonb;
begin
  -- 25 km awarded (14 Jan 23:30 UTC = 15 Jan Zurich).
  r := public.reserve_screenshot_activity_award(u, 'c9460000-0000-4000-8000-0000000000f2',
    public.ci946r_payload('c9460000-0000-4000-8000-0000000000f2', '2025-01-14T23:30:00Z', 25));
  perform public.finalize_activity_award(u, 'c9460000-0000-4000-8000-0000000000f2', 'eligible', 2500, 'user_confirmed', '1.0.0', '{}');
  -- Open 10 km (15 Jan 00:30 UTC, same Zurich day): UTC snapshot 0 -> re-issued with 25 by the migration.
  r := public.reserve_screenshot_activity_award(u, 'c9460000-0000-4000-8000-0000000000f3',
    public.ci946r_payload('c9460000-0000-4000-8000-0000000000f3', '2025-01-15T00:30:00Z', 10));
  if (r->>'daily_metric_before')::numeric <> 0 then raise exception 'ci946r: setup snapshot: %', r; end if;
  -- Open 8 km on another day: finalized by the "hold" session while the migration waits.
  r := public.reserve_screenshot_activity_award(u, 'c9460000-0000-4000-8000-0000000000f4',
    public.ci946r_payload('c9460000-0000-4000-8000-0000000000f4', '2025-02-10T10:00:00Z', 8));
end $$;

-- Deployed Edge compatibility user: 20 km awarded (14 Jan 23:30 UTC), 12 km open on the same Zurich day (snapshot 0, will be
-- re-issued with 20) and 4 km open alone on 1 Mar (snapshot unchanged).
do $$
declare u uuid := 'c9460000-0000-4000-8000-0000000000e1'; r jsonb;
begin
  r := public.reserve_screenshot_activity_award(u, 'c9460000-0000-4000-8000-0000000000e2',
    public.ci946r_payload('c9460000-0000-4000-8000-0000000000e2', '2025-01-14T23:30:00Z', 20));
  perform public.finalize_activity_award(u, 'c9460000-0000-4000-8000-0000000000e2', 'eligible', 2000, 'user_confirmed', '1.0.0', '{}');
  r := public.reserve_screenshot_activity_award(u, 'c9460000-0000-4000-8000-0000000000e3',
    public.ci946r_payload('c9460000-0000-4000-8000-0000000000e3', '2025-01-15T00:30:00Z', 12));
  r := public.reserve_screenshot_activity_award(u, 'c9460000-0000-4000-8000-0000000000e4',
    public.ci946r_payload('c9460000-0000-4000-8000-0000000000e4', '2025-03-01T10:00:00Z', 4));
end $$;
