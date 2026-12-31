-- Serialize matching and reservation per user and activity type, across midnight
-- and timezone changes. Different users and types never share a logical lock.
begin;

alter function public.reserve_screenshot_activity_award(uuid,uuid,jsonb)
  rename to reserve_screenshot_activity_award_before_qa;
alter function public.reserve_garmin_activity_award(uuid,text,text)
  rename to reserve_garmin_activity_award_before_qa;
revoke all on function public.reserve_screenshot_activity_award_before_qa(uuid,uuid,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.reserve_garmin_activity_award_before_qa(uuid,text,text)
  from public, anon, authenticated, service_role;

create function public.lock_activity_award_user_type(p_user uuid, p_type text)
returns void language sql volatile security definer set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('activity-award:' || p_user::text || ':' || p_type, 0));
$$;
revoke all on function public.lock_activity_award_user_type(uuid,text)
  from public, anon, authenticated, service_role;

-- The caller holds the user/type lock and has established a unique match.
-- Preserve the activity and all foreign keys. The original manual attempt is
-- reused only if it has never produced an EXP transaction.
create function public.upgrade_manual_activity_award(
  p_user uuid, p_id uuid, p_key uuid, p_evidence jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.activities%rowtype;
  t public.activity_award_attempts%rowtype;
  d numeric := (p_evidence->>'duration_minutes')::numeric;
  km numeric := nullif(p_evidence->>'distance_km','')::numeric;
  m numeric := nullif(p_evidence->>'distance_meters','')::numeric;
  typ text := public.canonical_activity_type(p_evidence->>'activity_type');
  metric text;
  amount numeric;
  tz text;
  day date;
  before_amount numeric;
begin
  select * into a from public.activities where id=p_id and user_id=p_user for update;
  if not found or a.source <> 'manual' or a.validation_status <> 'unverified'
     or a.metadata->>'demo' = 'true' then return null; end if;
  select * into t from public.activity_award_attempts
    where user_id=p_user and activity_id=p_id for update;
  if not found or t.status <> 'ineligible' or t.transaction_id is not null
     or coalesce(t.result_xp,0) <> 0 or exists (
       select 1 from public.experience_transactions where user_id=p_user and activity_id=p_id
         and transaction_type='activity' and exp_amount>0) then return null; end if;
  metric := case typ when 'running' then 'distanceKm' when 'cycling' then 'distanceKm'
    when 'swimming' then 'distanceMeters' when 'strength' then 'durationMinutes'
    when 'yoga' then 'durationMinutes' when 'pilates' then 'durationMinutes' end;
  amount := case metric when 'distanceKm' then km when 'distanceMeters' then m
    when 'durationMinutes' then d end;
  if metric is null or amount is null or amount <= 0 or d <= 0
     or p_evidence->>'source' not in ('screenshot','garmin') then return null; end if;
  select timezone into tz from public.profiles where id=p_user;
  if tz is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=tz) then tz := 'UTC'; end if;
  day := ((p_evidence->>'activity_date')::timestamptz at time zone tz)::date;
  select coalesce(sum(metric_amount),0) into before_amount from public.activity_award_attempts
    where user_id=p_user and local_date=day and activity_type=typ and metric_type=metric
      and counts_toward_cap and status in ('pending','awarded') and id<>t.id;
  update public.activities set
    activity_date=(p_evidence->>'activity_date')::timestamptz,
    duration=greatest(1,ceil(d)::integer), duration_minutes=d,
    distance=km, distance_km=km, distance_meters=m,
    steps=nullif(p_evidence->>'steps','')::integer,
    calories=nullif(p_evidence->>'calories','')::integer,
    active_calories=nullif(p_evidence->>'active_calories','')::numeric,
    source=p_evidence->>'source', source_key=nullif(p_evidence->>'source_key',''),
    validation_status=case when p_evidence->>'source'='garmin' then 'provider_verified' else 'user_confirmed' end,
    validation_method=case when p_evidence->>'source'='garmin' then 'garmin_personal_api' else 'screenshot_user_confirmation' end,
    metadata=coalesce(metadata,'{}'::jsonb) || jsonb_build_object('original_source','manual',
      'evidence_source',p_evidence->>'source','evidence_request_key',p_key,
      'screenshot_confirmed',p_evidence->>'source'='screenshot')
    where id=p_id and user_id=p_user returning * into a;
  update public.activity_award_attempts set request_key=p_key, activity_type=typ,
    metric_type=metric, local_date=day, metric_amount=amount, daily_metric_before=before_amount,
    counts_toward_cap=true, status='pending', result_xp=0, transaction_id=null,
    result_metadata='{}'::jsonb, finalized_at=null
    where id=t.id;
  return jsonb_build_object('duplicate',false,'activity_id',p_id,'request_key',p_key,
    'attempt_id',t.id,'status','pending','xp',0,'daily_metric_before',before_amount,'activity',to_jsonb(a));
end;
$$;
revoke all on function public.upgrade_manual_activity_award(uuid,uuid,uuid,jsonb)
  from public, anon, authenticated, service_role;

create function public.reserve_screenshot_activity_award(
  p_user_id uuid, p_request_key uuid, p_activity jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  typ text := public.canonical_activity_type(p_activity->>'activity_type');
  dt timestamptz := nullif(p_activity->>'activity_date','')::timestamptz;
  dur numeric := nullif(p_activity->>'duration_minutes','')::numeric;
  km numeric := nullif(p_activity->>'distance_km','')::numeric;
  matches uuid[];
  result jsonb;
  a public.activities%rowtype;
  t public.activity_award_attempts%rowtype;
begin
  if p_user_id is null or p_request_key is null or typ is null then raise exception 'Invalid reservation'; end if;
  perform public.lock_activity_award_user_type(p_user_id,typ);
  select * into t from public.activity_award_attempts
    where user_id=p_user_id and request_key=p_request_key;
  if found then
    select * into a from public.activities where user_id=p_user_id and id=t.activity_id;
    return jsonb_build_object('duplicate',true,'activity_id',a.id,'request_key',t.request_key,
      'status',t.status,'xp',t.result_xp,'daily_metric_before',t.daily_metric_before,'activity',to_jsonb(a));
  end if;
  -- An old manual request must never be interpreted as a new proof request.
  select * into a from public.activities where user_id=p_user_id and request_key=p_request_key;
  if found then
    return jsonb_build_object('duplicate',true,'activity_id',a.id,'status','ineligible','xp',0);
  end if;
  if p_activity->>'source'='screenshot'
     and coalesce((p_activity->>'screenshot_confirmed')::boolean,false)
     and not coalesce((p_activity->>'demo')::boolean,false) then
    select array_agg(a1.id) into matches from public.activities a1
      where a1.user_id=p_user_id and public.canonical_activity_type(a1.activity_type)=typ
        and a1.activity_date between dt - interval '3 minutes' and dt + interval '3 minutes'
        and abs(a1.duration_minutes-dur)<=2
        and (km is null or (a1.distance_km is not null and abs(a1.distance_km-km)<=0.05))
        and a1.metadata->>'demo' is distinct from 'true';
    if coalesce(cardinality(matches),0)>1 then
      return jsonb_build_object('duplicate',true,'status','requires_review','xp',0,'reason','ambiguous_activity_match');
    elsif cardinality(matches)=1 then
      result := public.upgrade_manual_activity_award(p_user_id,matches[1],p_request_key,p_activity);
      if result is not null then return result; end if;
      select * into a from public.activities where id=matches[1] and user_id=p_user_id;
      select * into t from public.activity_award_attempts where activity_id=a.id and user_id=p_user_id;
      return jsonb_build_object('duplicate',true,'activity_id',a.id,'request_key',t.request_key,
        'status',coalesce(t.status,'legacy_unreviewed'),'xp',0,
        'daily_metric_before',t.daily_metric_before,'activity',to_jsonb(a));
    end if;
  end if;
  return public.reserve_screenshot_activity_award_before_qa(p_user_id,p_request_key,p_activity);
end;
$$;
revoke all on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) to service_role;

create function public.reserve_garmin_activity_award(p_user_id uuid, p_provider_activity_id text, p_award_mode text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g public.garmin_activity_imports%rowtype;
  r jsonb;
  upgraded jsonb;
  key uuid;
begin
  select * into g from public.garmin_activity_imports
    where user_id=p_user_id and provider_activity_id=p_provider_activity_id;
  if not found then raise exception 'Imported Garmin activity was not found' using errcode='P0002'; end if;
  perform public.lock_activity_award_user_type(p_user_id,public.canonical_activity_type(g.activity_type));
  r := public.reserve_garmin_activity_award_before_qa(p_user_id,p_provider_activity_id,p_award_mode);
  -- Refresh the snapshot after the provider function acquires the sync lock.
  select * into g from public.garmin_activity_imports where user_id=p_user_id and provider_activity_id=p_provider_activity_id;
  -- The existing provider function validates the import before it links a match.
  if r->>'duplicate'='false' and r->>'status'='duplicate_suppressed' and r->>'activity_id' is not null
     and r->>'request_key' is not null then
    key := (r->>'request_key')::uuid;
    upgraded := public.upgrade_manual_activity_award(p_user_id,(r->>'activity_id')::uuid,key,
      jsonb_build_object('activity_type',g.activity_type,'activity_date',g.started_at,
        'duration_minutes',g.duration_seconds::numeric/60,'distance_km',g.distance_meters::numeric/1000,
        'distance_meters',case when public.canonical_activity_type(g.activity_type)='swimming' then g.distance_meters else null end,
        'calories',g.calories_kcal,'active_calories',null,
        'source','garmin','source_key','garmin:'||p_provider_activity_id));
    if upgraded is not null then
      update public.garmin_activity_award_ledger set status='pending',reason=null,award_mode=p_award_mode,
        award_basis=jsonb_build_object('activity_type',g.activity_type,'started_at',g.started_at,
          'duration_seconds',g.duration_seconds,'distance_meters',g.distance_meters,'data_quality',g.data_quality,
          'local_date',(g.started_at at time zone 'Europe/Zurich')::date,'time_zone','Europe/Zurich',
          'season_id',(select season_id from public.activity_award_attempts where user_id=p_user_id and activity_id=(upgraded->>'activity_id')::uuid),
          'captured_at',now()),updated_at=now()
        where user_id=p_user_id and provider='garmin-personal' and provider_activity_id=p_provider_activity_id;
      update public.garmin_activity_imports set exp_award_status='pending',exp_award_reason=null,exp_award_mode=p_award_mode,updated_at=now()
        where user_id=p_user_id and provider_activity_id=p_provider_activity_id;
      return upgraded || jsonb_build_object('request_key',key);
    end if;
  end if;
  return r;
end;
$$;
revoke all on function public.reserve_garmin_activity_award(uuid,text,text) from public, anon, authenticated;
grant execute on function public.reserve_garmin_activity_award(uuid,text,text) to service_role;
commit;
