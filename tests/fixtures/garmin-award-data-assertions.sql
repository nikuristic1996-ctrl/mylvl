do $$
declare
  v_user uuid := '11111111-1111-4111-8111-111111111111';
  v_attempts text;
begin
  if (select count(*) from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-award-parallel') <> 1 then
    raise exception 'Parallel provider submissions must create one durable idempotency row';
  end if;
  if (select count(*) from public.activities where user_id=v_user and source='garmin' and source_key='garmin:ci-garmin-award-parallel') <> 1 then
    raise exception 'Parallel provider submissions must create one activity';
  end if;
  select string_agg(concat_ws('|', aa.status, aa.daily_metric_before::text, aa.local_date::text), ',')
    into v_attempts
    from public.activity_award_attempts aa join public.activities a on a.id=aa.activity_id
    where aa.user_id=v_user and a.source_key='garmin:ci-garmin-award-parallel';
  if (select count(*) from public.activity_award_attempts aa join public.activities a on a.id=aa.activity_id
      where aa.user_id=v_user and a.source_key='garmin:ci-garmin-award-parallel' and aa.status='pending' and aa.daily_metric_before=29.5) <> 1 then
    raise exception 'Reservation must use the existing activity-day metric when applying diminishing returns; actual attempt rows: %', coalesce(v_attempts,'none');
  end if;
  if exists(select 1 from public.experience_transactions where user_id=v_user and activity_id in
      (select id from public.activities where source_key='garmin:ci-garmin-award-parallel')) then
    raise exception 'Reservation phase must not directly create EXP transactions';
  end if;
  if (select status from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-pre-registration') <> 'pre_registration' then
    raise exception 'Pre-registration activity must not be awardable';
  end if;
  if exists(select 1 from public.activities where user_id=v_user and source_key='garmin:ci-garmin-pre-registration') then
    raise exception 'Pre-registration history must not create a progression activity';
  end if;
end $$;
