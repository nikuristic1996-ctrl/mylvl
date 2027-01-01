-- Synthetic account with rows in every MYLVL table that holds user data. Disposable databases only.
-- psql -v user=<uuid> (the row in auth.users must exist)
begin;
set local request.jwt.claims = '{"role":"service_role"}';
select set_config('native.user', :'user', true) \g /dev/null
do $$
declare
  u uuid := current_setting('native.user')::uuid;
  season uuid; reward text; run uuid := gen_random_uuid(); garmin uuid := gen_random_uuid(); tx uuid;
begin
  select reward_key into reward from public.season_reward_catalog order by 1 limit 1;
  select id into season from public.seasons where now() >= starts_at and now() < ends_at limit 1;
  if season is null then
    insert into public.seasons(season_key, name, starts_at, ends_at) values ('native-check', 'Native check', date_trunc('day', now()) - interval '10 days', date_trunc('day', now()) - interval '10 days' + interval '2016 hours') returning id into season;
  end if;
  insert into public.profiles(id, username) values (u, 'Synthetic ' || left(u::text, 8)) on conflict (id) do nothing;
  insert into public.integrations(user_id, provider) values (u, 'apple_health');
  insert into public.activities(id, user_id, activity_type, activity_date, duration, duration_minutes, distance, distance_km, source, source_key, validation_status)
    values (run, u, 'Running', now() - interval '2 days', 30, 30, 5, 5, 'screenshot', 'native-' || run, 'user_confirmed'),
           (garmin, u, 'Running', now() - interval '1 day', 40, 40, 7, 7, 'garmin', 'garmin:native-' || garmin, 'provider_verified');
  -- The trigger on this table fills user_progress, permanent_level_history, season_progress and rewards.
  insert into public.experience_transactions(user_id, activity_id, exp_amount, transaction_type, idempotency_key, season_id)
    values (u, run, 5000, 'activity', 'native-' || run, season) returning id into tx;
  insert into public.season_progress(user_id, season_id) values (u, season) on conflict do nothing;
  insert into public.permanent_level_history(user_id, level, total_exp_at_level, source) values (u, 99, 5000, 'migration_baseline') on conflict do nothing;
  insert into public.user_cosmetic_rewards(user_id, reward_key, season_id, season_exp_at_unlock) values (u, reward, season, 100) on conflict do nothing;
  insert into public.season_history(user_id, season_id, season_key, season_name, starts_at, ends_at, season_exp, season_level, season_rank)
    select u, id, season_key, name, starts_at, ends_at, 100, 1, 'Bronze' from public.seasons where id = season;
  insert into public.activity_award_attempts(user_id, activity_id, request_key, activity_type, metric_type, local_date, metric_amount, status, result_xp, transaction_id, season_id)
    values (u, run, gen_random_uuid(), 'running', 'distanceKm', current_date - 2, 5, 'awarded', 5000, tx, season);
  insert into public.screenshot_evidence(user_id, digest, booking_key, activity_id, outcome, xp) values (u, repeat('a', 64), gen_random_uuid(), run, 'awarded', 5000);
  insert into public.daily_step_settlements(user_id, local_date, timezone, idempotency_key, transaction_id) values (u, current_date - 1, 'Europe/Zurich', 'native', tx);
  insert into public.activity_duplicate_checks(user_id, activity_id, candidate_activity_id, classification) values (u, garmin, run, 'possible_duplicate');
  insert into public.garmin_sync_state(user_id) values (u);
  insert into public.garmin_exp_award_activation(user_id, activated_at) values (u, now());
  insert into public.garmin_activity_imports(user_id, provider_activity_id, activity_type, started_at, duration_seconds, distance_meters, data_quality, linked_activity_id, possible_duplicate_activity_id)
    values (u, 'native-' || garmin, 'running', now() - interval '1 day', 2400, 7000, 'complete', garmin, run);
  insert into public.garmin_activity_award_ledger(user_id, provider, provider_activity_id, activity_id, request_key, status)
    values (u, 'garmin-personal', 'native-' || garmin, garmin, gen_random_uuid(), 'ineligible');
  insert into public.peki_coach_state(user_id, state) values (u, '{"schemaVersion":1,"plan":null,"history":[]}');
  insert into public.peki_activity_links(user_id, activity_id, workout_id) values (u, run, 'native-workout');
  insert into public.peki_adaptation_events(user_id, idempotency_key, rule_version, trigger, action, target_workout_id, reason_key, confidence, before_snapshot, after_snapshot, data_basis_keys, heuristic_keys, before_state, applied_state)
    values (u, 'native', 'native', 'app_open', 'reduce_effort', 'native-workout', 'native', 'limited', '{}', '{}', '[]', '[]', '{}', '{}');
  insert into public.peki_race_forecast_snapshots(user_id, forecast_key, target_distance_km, current_low_seconds, current_high_seconds, data_quality, model_keys)
    values (u, 'race-v1-0123456789abcdef', 10, 2400, 2700, 'limited', array['direct-self-reported-benchmark']);
  insert into public.peki_health_events(user_id, kind, opened_at, reported_at, closed_at) values (u, 'illness', now(), now(), now());
  insert into public.peki_scientific_access(user_id) values (u) on conflict do nothing;
  insert into public.peki_scientific_access_log(user_id, event, actor) values (u, 'grant', 'synthetic');
  insert into public.peki_scientific_previews(user_id, request_id, kind, next_state, basis_since, basis_fingerprint, engine_version, preview_day, expires_at)
    values (u, 'native-check', 'create', '{}', current_date, 'native-check', '2.0.0', current_date, now() + interval '1 hour');
end $$;
commit;
