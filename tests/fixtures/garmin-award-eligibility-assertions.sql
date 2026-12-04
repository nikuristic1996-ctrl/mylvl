-- Registration boundary, timezone-day, incomplete, unsupported and tamper-sanity checks.
do $$
declare
  v_user uuid := '11111111-1111-4111-8111-111111111111';
  v_id text;
  v_result jsonb;
  v_local_date date;
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  if (select (value->>'daily_metric_before')::numeric from jsonb_array_elements(
      (public.preview_garmin_activity_awards(v_user)->'activities')) value
      where value->>'provider_activity_id'='ci-garmin-award-parallel') <> 29.5 then
    raise exception 'Preview must include transaction-backed legacy awards on the actual activity day';
  end if;
  perform set_config('request.jwt.claim.role','service_role',true);
  foreach v_id in array array[
    'ci-garmin-pre-registration','ci-garmin-exact-registration','ci-garmin-after-registration',
    'ci-garmin-timezone-boundary','ci-garmin-future','ci-garmin-inflated',
    'ci-garmin-incomplete','ci-garmin-walking'
  ] loop
    v_result := public.reserve_garmin_activity_award(v_user,v_id);
  end loop;

  if (select status from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-unsupported-other') <> 'unsupported' then
    raise exception 'Unknown Garmin activity types must remain history-only';
  end if;
  if exists(select 1 from public.activities where user_id=v_user and source_key='garmin:ci-garmin-unsupported-other') then
    raise exception 'Unsupported Garmin history must not create a progression activity';
  end if;
  if (select status from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-pre-registration') <> 'pre_registration' then
    raise exception 'Pre-registration activity must not be awardable';
  end if;
  if (select status from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-exact-registration') <> 'pending' then
    raise exception 'Activity exactly at account creation must remain eligible';
  end if;
  if (select status from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-after-registration') <> 'pending' then
    raise exception 'Activity after account creation must remain eligible';
  end if;
  if (select local_date from public.activity_award_attempts aa join public.activities a on a.id=aa.activity_id
      where a.source_key='garmin:ci-garmin-timezone-boundary') <> date '2020-01-02' then
    raise exception 'Daily cap date must use the owner timezone at a UTC boundary';
  end if;
  if (select status from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-future') <> 'requires_review'
    or exists(select 1 from public.activities where user_id=v_user and source_key='garmin:ci-garmin-future') then
    raise exception 'Future-dated imported values must not create progression activities';
  end if;
  if (select status from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-inflated') <> 'requires_review'
    or exists(select 1 from public.activities where user_id=v_user and source_key='garmin:ci-garmin-inflated') then
    raise exception 'Implausibly inflated imported metrics must be held for review';
  end if;
  if (select status from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-incomplete') <> 'awaiting_data'
    or exists(select 1 from public.activities where user_id=v_user and source_key='garmin:ci-garmin-incomplete') then
    raise exception 'Incomplete imports must remain history-only';
  end if;
  if (select status from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-walking') <> 'unsupported'
    or exists(select 1 from public.activities where user_id=v_user and source_key='garmin:ci-garmin-walking') then
    raise exception 'Walking without measured/reconciled steps must not create a rewarded activity';
  end if;
  if exists(select 1 from public.experience_transactions where user_id=v_user and activity_id in
      (select activity_id from public.garmin_activity_award_ledger where user_id=v_user)) then
    raise exception 'Reserve stage must never mint EXP';
  end if;
end $$;
