-- Phase 9.4c.8: the maintenance phase and the time-zone migration while bookings run. Fresh CI chain with
-- supabase/proposals/exp_award_maintenance_9_4c8.sql applied, WITHOUT the time-zone migration (profiles still UTC).
-- Synthetic data only. Sessions and their order: .github/workflows/phase6-camera.yml (9.4c.8 race step).
select set_config('request.jwt.claim.role','service_role',false);
alter table public.experience_transactions add column if not exists metadata jsonb not null default '{}'::jsonb;
insert into auth.users(id, created_at) values
  ('c9480000-0000-4000-8000-0000000000f1', '2024-01-01T00:00:00Z'),   -- race user
  ('c9480000-0000-4000-8000-0000000000e1', '2024-01-01T00:00:00Z')    -- Edge compatibility (deployed-edge-compat.mjs)
on conflict (id) do nothing;
insert into public.profiles(id, username, timezone) values
  ('c9480000-0000-4000-8000-0000000000f1', 'ci948 race', 'UTC'),
  ('c9480000-0000-4000-8000-0000000000e1', 'ci948 compat', 'UTC')
on conflict (id) do update set timezone = 'UTC';
-- Session timing, written outside the sessions' transactions (proves who waited for whom).
drop table if exists public.ci948r_log;
create table public.ci948r_log(event text primary key, at timestamptz not null default clock_timestamp());
create or replace function public.ci948r_payload(p_key uuid, p_at timestamptz, p_km numeric) returns jsonb language sql as $$
  select jsonb_build_object('activity_type','Running','activity_date',p_at,'duration_minutes',round(p_km*5.5),
    'distance_km',p_km,'distance_meters',p_km*1000,'source','screenshot','source_key','ci948r:' || p_key::text,
    'screenshot_confirmed',true,'validation_status','user_confirmed')
$$;
create or replace function public.ci948r_shot(p_user uuid, p_key uuid, p_at timestamptz, p_km numeric) returns jsonb
language sql as $$ select public.reserve_screenshot_activity_award(p_user, p_key, public.ci948r_payload(p_key, p_at, p_km)) $$;
-- Finalizes like an Edge Function (old and new Edge Functions finalize identically): EXP from the reservation snapshot.
create or replace function public.ci948r_book(p_user uuid, p_key uuid) returns jsonb language plpgsql as $$
declare aa public.activity_award_attempts%rowtype; v_km numeric; v_full numeric;
begin
  select * into aa from public.activity_award_attempts where user_id = p_user and request_key = p_key;
  v_km := aa.metric_amount;
  v_full := least(v_km, greatest(0, 30 - aa.daily_metric_before));
  return public.finalize_activity_award(p_user, p_key, 'eligible', round(v_full * 100 + (v_km - v_full) * 50)::integer,
    'user_confirmed', '1.0.0', jsonb_build_object('metric','distanceKm'));
end $$;
create or replace function public.ci948r_expect(p_sql text, p_code text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate <> p_code then raise exception 'ci948r: expected % but got % (%) for %', p_code, sqlstate, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'ci948r: expected % but the call succeeded: %', p_code, p_sql;
end $$;

do $$
declare
  u uuid := 'c9480000-0000-4000-8000-0000000000f1';
  e uuid := 'c9480000-0000-4000-8000-0000000000e1';
begin
  -- X: 8 km reserved before the maintenance phase (snapshot 0), finalized by the sessions below.
  if public.ci948r_shot(u, 'c9480000-0000-4000-8000-0000000000a1', '2025-03-01T10:00:00Z', 8)->>'status' <> 'pending' then
    raise exception 'ci948r: X';
  end if;
  -- Compatibility user: 25 km awarded on 14 Jan and 14 Feb 23:30 UTC (= 15 Jan / 15 Feb in Zurich).
  perform public.ci948r_shot(e, 'c9480000-0000-4000-8000-0000000000b1', '2025-01-14T23:30:00Z', 25);
  perform public.ci948r_book(e, 'c9480000-0000-4000-8000-0000000000b1');
  perform public.ci948r_shot(e, 'c9480000-0000-4000-8000-0000000000b2', '2025-02-14T23:30:00Z', 25);
  perform public.ci948r_book(e, 'c9480000-0000-4000-8000-0000000000b2');
end $$;
