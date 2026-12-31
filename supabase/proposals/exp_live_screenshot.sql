-- After 20261231160715. Keep the booking pause until the new Edge is verified.
begin;
create table public.screenshot_evidence (
 user_id uuid not null references auth.users(id) on delete cascade,
 digest text not null check(digest ~ '^[0-9a-f]{64}$'),
 booking_key uuid not null unique,
 activity_id uuid,
 provider_id text,
 outcome text not null,
 xp integer not null check(xp>=0),
 created_at timestamptz not null default now(),
 primary key(user_id,digest),
 check(activity_id is not null or provider_id is not null)
);
create index screenshot_evidence_rate on public.screenshot_evidence(user_id,created_at);
alter table public.screenshot_evidence enable row level security;
revoke all on public.screenshot_evidence from public,anon,authenticated,service_role;

alter function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) rename to reserve_before_evidence;
revoke all on function public.reserve_before_evidence(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
-- Legacy Edge still needs manual writes, but may never bypass the new path.
create function public.reserve_screenshot_activity_award(p_user_id uuid,p_request_key uuid,p_activity jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if to_regclass('public.native_preview_sessions') is not null then
   if nullif(p_activity->>'edge_session','') is null or public.native_preview_is_locked(p_activity->>'edge_session') then
     raise exception 'Read-only session' using errcode='MP403';
   end if;
 end if;
 if p_activity->>'source' is distinct from 'manual' then
   raise exception 'Update required' using errcode='MP503';
 end if;
 return public.reserve_before_evidence(p_user_id,p_request_key,p_activity);
end;
$$;
revoke all on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) to service_role;

create function public.book_screenshot_v2(p_user_id uuid,p_activity jsonb,p_result jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 h text := p_activity->>'proof_digest';
 typ text := public.canonical_activity_type(p_activity->>'activity_type');
 dt timestamptz := (p_activity->>'activity_date')::timestamptz;
 d numeric := (p_activity->>'duration_minutes')::numeric;
 km numeric := (p_activity->>'distance_km')::numeric;
 cal numeric := (p_activity->>'calories')::numeric;
 target uuid := (p_activity->>'target_id')::uuid;
 choice text := coalesce(p_activity#>>'{proof_details,selection}','');
 proof public.screenshot_evidence%rowtype;
 b uuid := gen_random_uuid();
 tz text;
 day date;
 manuals uuid[];
 matched_ids uuid[];
 provider text;
 ref text;
 risk boolean;
 r jsonb;
 aid uuid;
 mode text;
 earned integer := 0;
begin
 if p_user_id is null or h is null or h !~ '^[0-9a-f]{64}$'
   or p_activity->>'source' is distinct from 'screenshot'
   or p_activity->>'screenshot_confirmed' is distinct from 'true'
   or coalesce((p_activity->>'demo')::boolean,false) or typ is null or dt is null or d is null or d<=0
   or (typ in ('running','swimming','cycling') and coalesce(km,0)<=0)
   or pg_column_size(p_activity)>16384 then raise exception 'Invalid proof' using errcode='MP409'; end if;
 if to_regclass('public.native_preview_sessions') is not null then
   if nullif(p_activity->>'edge_session','') is null or public.native_preview_is_locked(p_activity->>'edge_session') then
     raise exception 'Read-only session' using errcode='MP403';
   end if;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('proof:'||p_user_id,0));
 select * into proof from public.screenshot_evidence where user_id=p_user_id and digest=h;
 if found then
   return jsonb_build_object('duplicate',true,'activity_id',proof.activity_id,'status',proof.outcome,'xp',proof.xp);
 end if;
 perform public.lock_activity_award_user_type(p_user_id,typ);
 perform 1 from public.exp_award_maintenance where id and state='open' for share;
 if not found then raise exception 'Paused' using errcode='MP503'; end if;
 if (select count(*) from public.screenshot_evidence where user_id=p_user_id and created_at>now()-interval '24 hours')>=60
   or (select count(*) from public.screenshot_evidence where user_id=p_user_id)>=20000
   then raise exception 'Proof limit' using errcode='MP429'; end if;
 select timezone into tz from public.profiles where id=p_user_id;
 if tz is null or not exists(select from pg_catalog.pg_timezone_names where name=tz) then tz:='UTC'; end if;
 day := (dt at time zone tz)::date;
 select array_agg(id order by activity_date,id) into manuals from public.activities a
 where a.user_id=p_user_id and public.canonical_activity_type(a.activity_type)=typ
  and a.source='manual' and a.validation_status='unverified' and a.metadata->>'demo' is distinct from 'true'
  and (a.activity_date at time zone tz)::date=day and abs(a.duration_minutes-d)<=2
  and (km is null or abs(a.distance_km-km)<=0.05);
 if target is not null and not coalesce(target=any(manuals),false) then
   raise exception 'Invalid target' using errcode='MP409'; end if;
 if manuals is not null and target is null and choice not in ('separate','same','hold') then
   return jsonb_build_object('status','choose_manual','targets',manuals);
 end if;
 -- Keep the original N1 window across midnight. Wider comparisons stay on the
 -- same local date and require near-identical metrics plus corroboration.
 select array_agg(a.id order by abs(extract(epoch from a.activity_date-dt)),a.id) into matched_ids
 from public.activities a where a.user_id=p_user_id and public.canonical_activity_type(a.activity_type)=typ
  and a.metadata->>'demo' is distinct from 'true' and not (a.source='manual' and a.validation_status='unverified')
  and ((a.activity_date between dt-interval '15 minutes' and dt+interval '15 minutes'
    and abs(a.duration_minutes-d)<=5 and (km is null or abs(a.distance_km-km)<=greatest(0.05,km*0.02)))
   or ((a.activity_date at time zone tz)::date=day and abs(a.duration_minutes-d)<=0.5
    and (km is null or abs(a.distance_km-km)<=0.02)
    and (abs(a.calories-cal)<=2 or abs(a.active_calories-(p_activity->>'active_calories')::numeric)<=2
      or (a.steps>0 and a.steps=(p_activity->>'steps')::integer)
      or (km is not null and a.distance_km=km and abs(a.duration_minutes-d)<=0.02
          and abs(extract(epoch from a.activity_date-dt))<=7200))));
 select g.provider_activity_id into provider from public.garmin_activity_imports g
 where g.user_id=p_user_id and public.canonical_activity_type(g.activity_type)=typ
 and (km is null or abs(g.distance_meters-1000*km)<=greatest(50,km*20))
 and ((abs(extract(epoch from g.started_at-dt))<=900 and abs(g.duration_seconds-60*d)<=300)
   or ((g.started_at at time zone tz)::date=day and abs(g.duration_seconds-60*d)<=30
     and (abs(g.calories_kcal-cal)<=2 or (abs(g.distance_meters-1000*km)<=10
      and abs(g.duration_seconds-60*d)<=1 and abs(extract(epoch from g.started_at-dt))<=7200))))
 order by abs(extract(epoch from g.started_at-dt)),g.provider_activity_id limit 1;
 risk := matched_ids is not null or provider is not null;
 ref := coalesce(matched_ids[1]::text,'garmin:'||provider);
 if risk and (choice not in ('same','hold') or p_activity#>>'{proof_details,match}' is distinct from ref) then
   return jsonb_build_object('status','possible_duplicate','match',ref,'date',
     coalesce((select activity_date from public.activities where id=matched_ids[1] and user_id=p_user_id),
       (select started_at from public.garmin_activity_imports where user_id=p_user_id and provider_activity_id=provider)));
 end if;
 if not risk and choice in ('same','hold') then raise exception 'Stale match' using errcode='MP409'; end if;
 p_activity := p_activity || jsonb_build_object('source_key','screenshot:v2:'||h);
 if risk and choice='same' then
   aid:=matched_ids[1]; mode:='linked';
 elsif risk or (manuals is not null and target is null) then
   -- Separate but disputed training: store once, never reserve EXP.
   r:=public.reserve_activity_award(p_user_id,b,p_activity||'{"screenshot_confirmed":false}'::jsonb);
   aid:=(r->>'activity_id')::uuid; mode:='requires_review';
   if r->>'status' is distinct from mode or (r->>'duplicate')::boolean then raise exception 'Conflict' using errcode='MP409'; end if;
 else
   -- The first call rolls its reservation back, retaining only the transient
   -- quote. The second reserves and finalizes under the same locks or retries.
   begin
     if target is not null then
       if exists(select from public.activities a where a.id=target and exists(
          select from unnest(public.qa_award_matches(p_user_id,typ,a.activity_date,a.duration_minutes,a.distance_km)) m where m<>target))
       then raise exception 'Ambiguous original' using errcode='MP409'; end if;
       update public.activities set metadata=coalesce(metadata,'{}')||jsonb_build_object('manual_activity_date',activity_date),
        activity_date=dt where id=target and user_id=p_user_id and source='manual' and validation_status='unverified';
       if not found then raise exception 'Changed target' using errcode='MP409'; end if;
       r:=public.upgrade_manual_activity_award(p_user_id,target,b,p_activity);
     else
       r:=public.reserve_activity_award(p_user_id,b,p_activity);
     end if;
     if r is null or (r->>'duplicate')::boolean or r->>'activity_id' is null then raise exception 'Conflict' using errcode='MP409'; end if;
     aid:=(r->>'activity_id')::uuid;
     if r->>'status'='pending' then
       if p_result is null or (p_result->>'before')::numeric is distinct from (r->>'daily_metric_before')::numeric
         then raise exception 'Quote' using errcode='MP100'; end if;
       r:=public.finalize_activity_award(p_user_id,b,p_result->>'status',(p_result->>'xp')::integer,
           p_result->>'validationStatus',p_result->>'ruleVersion',p_result->'metadata');
     end if;
     mode:=r->>'status'; earned:=coalesce((r->>'xp')::integer,0);
   exception when sqlstate 'MP100' then
     return r||jsonb_build_object('quote',true,'request_key',b);
   end;
 end if;
 if mode<>'linked' then
   update public.activities set metadata=coalesce(metadata,'{}')||jsonb_strip_nulls(jsonb_build_object(
    'resting_calories',p_activity->'resting_calories','duration_seconds',p_activity->'duration_seconds',
    'peki_objective',false,'screenshot_decision',mode)) where id=aid and user_id=p_user_id;
 end if;
 insert into public.screenshot_evidence(user_id,digest,booking_key,activity_id,provider_id,outcome,xp)
 values(p_user_id,h,b,aid,case when aid is null then provider end,mode,earned);
 return jsonb_build_object('activity_id',aid,'status',mode,'xp',earned,'duplicate',false);
end;
$$;
revoke all on function public.book_screenshot_v2(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.book_screenshot_v2(uuid,jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
