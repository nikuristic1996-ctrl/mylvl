-- Synthetic rows only; runs on a disposable PostgreSQL database.
do $$
declare
  v_user uuid := '11111111-1111-4111-8111-111111111111';
  v_token uuid;
  v_activation timestamptz;
  v_activation_again timestamptz;
  v_rows jsonb;
  v_registered_at timestamptz := '2020-01-01T23:00:00Z';
  v_same_day_at timestamptz := '2020-01-03T12:00:00Z';
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  update auth.users set created_at=v_registered_at where id=v_user;
  update public.profiles set timezone='Europe/Zurich' where id=v_user;
  update public.activities set activity_date=v_same_day_at-interval '1 minute',
    distance=29,distance_km=29,distance_meters=29000
    where id='22222222-2222-4222-8222-222222222222';
  update public.activity_award_attempts set local_date=((v_same_day_at-interval '1 minute') at time zone 'Europe/Zurich')::date,
    metric_amount=29 where id='44444444-4444-4444-8444-444444444444';
  -- Model a legitimate pre-attempt legacy EXP award on the same activity day.
  insert into public.activities(id,user_id,activity_type,duration,duration_minutes,distance,distance_km,distance_meters,
    activity_date,source,source_key,validation_status,metadata)
  values ('22222222-2222-4222-8222-222222222223',v_user,'Running',3,3,0.5,0.5,500,
    v_same_day_at-interval '1 minute','manual','ci-legacy-awarded-history','user_confirmed','{}'::jsonb)
  on conflict (id) do nothing;
  insert into public.experience_transactions(user_id,activity_id,exp_amount,transaction_type,idempotency_key)
  values (v_user,'22222222-2222-4222-8222-222222222223',50,'activity','ci-legacy-awarded-history')
  on conflict (user_id,idempotency_key) do nothing;
  v_token := public.claim_garmin_sync(v_user);
  if v_token is null then raise exception 'Could not acquire isolated Garmin lease'; end if;
  v_activation := public.activate_garmin_auto_awards(v_user);
  v_activation_again := public.activate_garmin_auto_awards(v_user);
  if v_activation is null or v_activation_again is distinct from v_activation then
    raise exception 'Garmin auto-award activation boundary must be present and immutable';
  end if;
  v_rows := jsonb_build_array(
    jsonb_build_object(
      'provider_activity_id','ci-garmin-award-parallel','activity_type','running',
      'started_at',v_same_day_at,'duration_seconds',1800,
      'elapsed_duration_seconds',1810,'moving_duration_seconds',1790,'distance_meters',5000,
      'average_heart_rate_bpm',150,'maximum_heart_rate_bpm',175,'calories_kcal',400,
      'elevation_gain_meters',0,'average_cadence_steps_per_minute',160,'data_quality','complete',
      'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
      'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-pre-registration','activity_type','running',
      'started_at',v_registered_at-interval '1 second','duration_seconds',1800,
      'elapsed_duration_seconds',1810,'moving_duration_seconds',1790,'distance_meters',5000,
      'data_quality','complete','possible_duplicate_activity_id',null,
      'possible_duplicate_activity_ids','{}'::uuid[],'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-exact-registration','activity_type','running',
      'started_at',v_registered_at,'duration_seconds',1800,'elapsed_duration_seconds',1810,
      'moving_duration_seconds',1790,'distance_meters',5000,'data_quality','complete',
      'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
      'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-after-registration','activity_type','running',
      'started_at',v_registered_at+interval '1 second','duration_seconds',1800,'elapsed_duration_seconds',1810,
      'moving_duration_seconds',1790,'distance_meters',6300,'data_quality','complete',
      'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
      'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-timezone-boundary','activity_type','running',
      'started_at','2020-01-02T00:30:00Z','duration_seconds',1800,'elapsed_duration_seconds',1810,
      'moving_duration_seconds',1790,'distance_meters',5000,'data_quality','complete',
      'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
      'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-future','activity_type','running',
      'started_at',clock_timestamp()+interval '1 hour','duration_seconds',1800,'distance_meters',5000,
      'data_quality','complete','possible_duplicate_activity_id',null,
      'possible_duplicate_activity_ids','{}'::uuid[],'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-inflated','activity_type','running',
      'started_at',clock_timestamp()-interval '30 minutes','duration_seconds',1800,'distance_meters',500000,
      'data_quality','complete','possible_duplicate_activity_id',null,
      'possible_duplicate_activity_ids','{}'::uuid[],'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-incomplete','activity_type','running',
      'started_at',clock_timestamp()-interval '3 hours','duration_seconds',null,'distance_meters',5000,
      'data_quality','partial','possible_duplicate_activity_id',null,
      'possible_duplicate_activity_ids','{}'::uuid[],'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-walking','activity_type','walking',
      'started_at',clock_timestamp()-interval '4 hours','duration_seconds',1800,'distance_meters',5000,
      'data_quality','complete','possible_duplicate_activity_id',null,
      'possible_duplicate_activity_ids','{}'::uuid[],'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-screenshot-first','activity_type','running',
      'started_at','2020-01-02T08:00:00Z','duration_seconds',1800,'elapsed_duration_seconds',1810,
      'moving_duration_seconds',1790,'distance_meters',5000,'data_quality','complete',
      'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
      'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-first','activity_type','running',
      'started_at','2020-01-02T09:00:00Z','duration_seconds',1800,'elapsed_duration_seconds',1810,
      'moving_duration_seconds',1790,'distance_meters',5000,'data_quality','complete',
      'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
      'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-rollback','activity_type','running',
      'started_at',clock_timestamp()-interval '5 hours','duration_seconds',1800,'distance_meters',5000,
      'data_quality','complete','possible_duplicate_activity_id',null,
      'possible_duplicate_activity_ids','{}'::uuid[],'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-cross-source-race','activity_type','running',
      'started_at','2020-01-03T08:00:00Z','duration_seconds',1800,'elapsed_duration_seconds',1810,
      'moving_duration_seconds',1790,'distance_meters',5000,'data_quality','complete',
      'possible_duplicate_activity_id',null,'possible_duplicate_activity_ids','{}'::uuid[],
      'possible_duplicate_count',0,'updated_at',clock_timestamp()
    ),
    jsonb_build_object(
      'provider_activity_id','ci-garmin-unsupported-other','activity_type','other',
      'started_at','2020-01-04T08:00:00Z','duration_seconds',1800,'distance_meters',5000,
      'data_quality','complete','possible_duplicate_activity_id',null,
      'possible_duplicate_activity_ids','{}'::uuid[],'possible_duplicate_count',0,'updated_at',clock_timestamp()
    )
  );
  perform public.upsert_garmin_activity_imports(v_user,v_token,v_rows);
  if not public.finish_garmin_sync(v_user,v_token,true,null) then raise exception 'Could not release isolated Garmin lease'; end if;
end $$;
