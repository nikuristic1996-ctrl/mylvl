-- PEKI race forecast history: append-only, owner-scoped derived snapshots.
-- No activities, plans, EXP, Garmin data, or profile fields are changed.
create table public.peki_race_forecast_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  forecast_key text not null
    check (forecast_key ~ '^race-v1-[0-9a-f]{16}$'),
  target_distance_km numeric not null
    check (target_distance_km in (5, 10, 21.0975, 42.195)),
  current_low_seconds integer not null
    check (current_low_seconds > 0 and current_low_seconds <= 21600),
  current_high_seconds integer not null
    check (current_high_seconds >= current_low_seconds and current_high_seconds <= 21600),
  race_day_low_seconds integer,
  race_day_high_seconds integer,
  data_quality text not null
    check (data_quality in ('limited', 'moderate')),
  model_keys text[] not null
    check (
      cardinality(model_keys) between 1 and 12
      and model_keys <@ array[
        'direct-self-reported-benchmark',
        'direct-self-reported-marathon',
        'riegel-1.06',
        'riegel-1.07-cohort-reference',
        'daniels-gilbert-vdot-equivalent',
        'riegel-1.06-down-projection',
        'personal-two-benchmark-exponent',
        'vickers-vertosick-model-1',
        'vickers-vertosick-model-2'
      ]::text[]
    ),
  captured_at timestamptz not null default now(),
  unique (user_id, forecast_key),
  check (
    (race_day_low_seconds is null and race_day_high_seconds is null)
    or (
      race_day_low_seconds is not null and race_day_high_seconds is not null
      and race_day_low_seconds > 0
      and race_day_high_seconds >= race_day_low_seconds
      and race_day_high_seconds <= 21600
    )
  )
);

create index peki_race_forecast_snapshots_owner_recent_idx
  on public.peki_race_forecast_snapshots (user_id, target_distance_km, captured_at desc);

alter table public.peki_race_forecast_snapshots enable row level security;
revoke all on table public.peki_race_forecast_snapshots from public, anon, authenticated, service_role;
grant select, insert on table public.peki_race_forecast_snapshots to authenticated;

create policy peki_race_forecast_snapshots_select_own
  on public.peki_race_forecast_snapshots
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy peki_race_forecast_snapshots_insert_own
  on public.peki_race_forecast_snapshots
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
