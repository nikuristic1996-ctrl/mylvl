-- Synthetic disposable database only.
do $$
declare
  u uuid := 'a0000000-0000-4000-8000-000000000001';
  v uuid := 'a0000000-0000-4000-8000-000000000002';
  r jsonb;
  id1 uuid;
  k1 uuid := 'a2000000-0000-4000-8000-000000000001';
  k2 uuid := 'a2000000-0000-4000-8000-000000000002';
  k3 uuid := 'a2000000-0000-4000-8000-000000000003';
  a jsonb := '{"activity_type":"running","activity_date":"2025-06-01T10:00:00Z","duration_minutes":30,"distance_km":5,"source":"manual"}';
begin
  r := public.reserve_screenshot_activity_award(u,k1,a);
  id1 := (r->>'activity_id')::uuid;
  if r->>'status' <> 'ineligible' then raise exception 'manual must not earn'; end if;
  r := public.reserve_screenshot_activity_award(u,k2,a || '{"source":"screenshot","screenshot_confirmed":true,"distance_km":5.02,"duration_minutes":31}');
  if r->>'status' <> 'pending' or (r->>'activity_id')::uuid <> id1
     or (r#>>'{activity,distance_km}')::numeric <> 5.02 then
    raise exception 'manual proof must upgrade same identity using proof metrics: %',r;
  end if;
  perform public.finalize_activity_award(u,k2,'eligible',502,'user_confirmed','1.0.0','{}');
  r := public.reserve_screenshot_activity_award(u,k2,a || '{"source":"screenshot","screenshot_confirmed":true}');
  if r->>'status' <> 'awarded' then raise exception 'proof retry must be idempotent'; end if;
  r := public.reserve_screenshot_activity_award(u,k3,a || '{"source":"screenshot","screenshot_confirmed":true,"distance_km":5.02,"duration_minutes":31}');
  if r->>'status' <> 'awarded' then raise exception 'repeated proof must be suppressed'; end if;
  r := public.reserve_screenshot_activity_award(u,k1,a);
  if r->>'status' = 'pending' then raise exception 'old manual key must remain non-awardable'; end if;
  if (select count(*) from public.experience_transactions where user_id=u and activity_id=id1) <> 1 then
    raise exception 'exactly one transaction required';
  end if;
  if exists(select 1 from public.activities where user_id=v and id=id1) then raise exception 'cross-user identity'; end if;
  -- Screenshot first, manual second.
  a := a || '{"activity_date":"2025-06-02T10:00:00Z","source":"screenshot","screenshot_confirmed":true}';
  r := public.reserve_screenshot_activity_award(u,'a2000000-0000-4000-8000-000000000004',a);
  id1 := (r->>'activity_id')::uuid;
  perform public.finalize_activity_award(u,'a2000000-0000-4000-8000-000000000004','eligible',500,'user_confirmed','1.0.0','{}');
  r := public.reserve_screenshot_activity_award(u,'a2000000-0000-4000-8000-000000000005',a || '{"source":"manual"}');
  if (r->>'activity_id')::uuid <> id1 or r->>'status' <> 'awarded' then raise exception 'manual after proof duplicated'; end if;
  -- Ambiguous manual matches must remain unvalidated.
  perform public.reserve_screenshot_activity_award(u,'a2000000-0000-4000-8000-000000000006',
    a || '{"source":"manual","activity_date":"2025-06-03T10:00:00Z"}');
  insert into public.activities(user_id,activity_type,duration,duration_minutes,distance,distance_km,activity_date,source,validation_status)
    values(u,'running',30,30,5,5,'2025-06-03T10:01:00Z','manual','unverified');
  r := public.reserve_screenshot_activity_award(u,'a2000000-0000-4000-8000-000000000007',
    a || '{"activity_date":"2025-06-03T10:00:00Z"}');
  if r->>'reason' <> 'ambiguous_activity_match' or r->>'activity_id' is not null then raise exception 'ambiguous proof accepted'; end if;
end $$;

do $$
declare role_name text; fn text;
begin
  foreach role_name in array array['anon','authenticated'] loop
    foreach fn in array array['public.reserve_screenshot_activity_award(uuid,uuid,jsonb)',
      'public.reserve_garmin_activity_award(uuid,text,text)','public.upgrade_manual_activity_award(uuid,uuid,uuid,jsonb)',
      'public.lock_activity_award_user_type(uuid,text)',
      'public.reserve_screenshot_activity_award_before_qa(uuid,uuid,jsonb)',
      'public.reserve_garmin_activity_award_before_qa(uuid,text,text)'] loop
      if has_function_privilege(role_name,fn,'EXECUTE') then raise exception 'unexpected execute: % %',role_name,fn; end if;
    end loop;
  end loop;
end $$;
