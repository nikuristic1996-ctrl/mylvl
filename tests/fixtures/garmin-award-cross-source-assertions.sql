do $$
declare v_user uuid := '11111111-1111-4111-8111-111111111111'; v_activity_id uuid;
begin
  if (select count(*) from public.activities
      where user_id=v_user and lower(activity_type)='running'
        and activity_date between '2020-01-04T07:55:00Z' and '2020-01-04T08:05:00Z'
        and abs(coalesce(distance_km,distance)-5)<=0.01
        and source in ('garmin','screenshot')) <> 1 then
    raise exception 'Concurrent Garmin/screenshot arrival created duplicate activity rows';
  end if;
  select linked_activity_id into v_activity_id from public.garmin_activity_imports
   where user_id=v_user and provider_activity_id='ci-garmin-cross-source-race';
  if v_activity_id is null then raise exception 'Cross-source award must durably retain the deduplicated activity link'; end if;
  if (select count(*) from public.activity_award_attempts where user_id=v_user and activity_id=v_activity_id) <> 1 then
    raise exception 'Cross-source race must create only one award attempt';
  end if;
  if (select count(*) from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci-garmin-cross-source-race') <> 1 then
    raise exception 'Cross-source race must create exactly one durable Garmin ledger record';
  end if;
  if exists(select 1 from public.experience_transactions where user_id=v_user and activity_id=v_activity_id) then
    raise exception 'Cross-source reservation must not award EXP before finalization';
  end if;
end $$;