-- Both screenshot/provider arrival orders are exercised with synthetic data only.
do $$
declare
  v_user uuid := '11111111-1111-4111-8111-111111111111';
  v_screenshot jsonb;
  v_result jsonb;
  v_started_at timestamptz;
  v_activity_id uuid;
begin
  perform set_config('request.jwt.claim.role','service_role',true);

  -- Screenshot arrives first; the later Garmin import must attach to it and stay history-only.
  select started_at into v_started_at from public.garmin_activity_imports
    where user_id=v_user and provider_activity_id='ci-garmin-screenshot-first';
  v_screenshot := jsonb_build_object('activity_type','Running','source','screenshot','screenshot_confirmed',true,
    'activity_date',v_started_at,'duration_minutes',30,'distance_km',5,'calories',400,
    'notes','Synthetic duplicate-order test','source_key','ci-screenshot-first');
  v_result := public.reserve_screenshot_activity_award(v_user,'11111111-1111-4111-8111-111111111101',v_screenshot);
  if v_result->>'status' <> 'pending' then raise exception 'Screenshot-first reservation should be pending'; end if;
  v_result := public.reserve_garmin_activity_award(v_user,'ci-garmin-screenshot-first');
  if v_result->>'status' <> 'duplicate_suppressed' then raise exception 'Garmin must suppress when screenshot arrived first'; end if;
  if (select linked_activity_id from public.garmin_activity_imports where user_id=v_user and provider_activity_id='ci-garmin-screenshot-first')
       is distinct from (v_result->>'activity_id')::uuid then
    raise exception 'Screenshot-first link must be persisted on the Garmin import';
  end if;
  if (select count(*) from public.activities where user_id=v_user
       and (source_key='ci-screenshot-first' or source_key='garmin:ci-garmin-screenshot-first')) <> 1 then
    raise exception 'Screenshot-first order created duplicate activities';
  end if;
  if exists(select 1 from public.activity_award_attempts aa join public.activities a on a.id=aa.activity_id
       where aa.user_id=v_user and (a.source_key='ci-screenshot-first' or a.source_key='garmin:ci-garmin-screenshot-first')
         and aa.status='awarded') then
    raise exception 'Reservation test must not create an EXP award';
  end if;

  -- Garmin arrives first; the later confirmed screenshot must reuse the Garmin activity.
  v_result := public.reserve_garmin_activity_award(v_user,'ci-garmin-first');
  if v_result->>'status' <> 'pending' then raise exception 'Garmin-first reservation should be pending'; end if;
  v_activity_id := (v_result->>'activity_id')::uuid;
  select started_at into v_started_at from public.garmin_activity_imports
    where user_id=v_user and provider_activity_id='ci-garmin-first';
  v_screenshot := jsonb_build_object('activity_type','Running','source','screenshot','screenshot_confirmed',true,
    'activity_date',v_started_at,'duration_minutes',30,'distance_km',5,'calories',400,
    'notes','Synthetic duplicate-order test','source_key','ci-screenshot-after');
  v_result := public.reserve_screenshot_activity_award(v_user,'11111111-1111-4111-8111-111111111102',v_screenshot);
  if v_result->>'duplicate' <> 'true' or (v_result->>'activity_id')::uuid <> v_activity_id then
    raise exception 'Screenshot after Garmin must resolve to the same persisted activity';
  end if;
  if (select count(*) from public.activities where user_id=v_user
       and (source_key='ci-screenshot-after' or source_key='garmin:ci-garmin-first')) <> 1 then
    raise exception 'Garmin-first order created duplicate activities';
  end if;
end $$;
