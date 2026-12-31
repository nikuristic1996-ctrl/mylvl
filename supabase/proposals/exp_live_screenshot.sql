-- Apply under the booking pause, before the matching Edge version.
begin;
create table public.screenshot_evidence (
  user_id uuid not null references auth.users(id) on delete cascade,
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  submitted jsonb not null,
  approved jsonb,
  booking_key uuid not null default gen_random_uuid() unique,
  activity_id uuid,
  primary key(user_id,digest),
  check (approved is null or approved=submitted),
  check (activity_id is null or approved is not null)
);
alter table public.screenshot_evidence enable row level security;
revoke all on public.screenshot_evidence from public,anon,authenticated,service_role;
-- No API approval permission. Only a trusted independent review of the original
-- may set approved to the exact reviewed JSON, with a compare-and-set predicate.
alter function public.reserve_screenshot_activity_award(uuid,uuid,jsonb)
  rename to reserve_before_evidence;
revoke all on function public.reserve_before_evidence(uuid,uuid,jsonb) from public,anon,authenticated,service_role;

create function public.reserve_screenshot_activity_award(p_user_id uuid,p_request_key uuid,p_activity jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  proof public.screenshot_evidence%rowtype;
  h text := p_activity->>'proof_digest';
  target uuid;
  a public.activities%rowtype;
  typ text;
  dt timestamptz;
  dur numeric;
  km numeric;
  payload jsonb;
  result jsonb;
  tz text;
begin
  if p_activity->>'source' is distinct from 'screenshot' then
    return public.reserve_before_evidence(p_user_id,p_request_key,p_activity);
  end if;
  if h is null or h !~ '^[0-9a-f]{64}$' or p_activity->>'screenshot_confirmed' is distinct from 'true'
    or (p_activity->>'demo')::boolean is true then raise exception 'Missing evidence' using errcode='MP409'; end if;
  target := (p_activity->>'target_id')::uuid;
  typ := public.canonical_activity_type(p_activity->>'activity_type');
  dt := (p_activity->>'activity_date')::timestamptz;
  dur := (p_activity->>'duration_minutes')::numeric;
  km := (p_activity->>'distance_km')::numeric;
  payload := jsonb_strip_nulls(p_activity - 'proof_digest' - 'source_key' - 'notes');
  insert into public.screenshot_evidence(user_id,digest,submitted)
    values(p_user_id,h,payload) on conflict do nothing;
  select * into strict proof from public.screenshot_evidence
    where user_id=p_user_id and digest=h for update;
  if proof.approved is null then
    if proof.submitted<>payload then
      update public.screenshot_evidence set submitted=payload
        where user_id=p_user_id and digest=h;
    end if;
    return jsonb_build_object('status','evidence_review','xp',0);
  end if;
  if proof.approved<>payload then raise exception 'Evidence conflict' using errcode='MP409'; end if;
  perform public.lock_activity_award_user_type(p_user_id,typ);
  p_activity := proof.approved || jsonb_build_object('source_key','screenshot:'||h);
  if proof.activity_id is not null then
    if not exists(select 1 from public.activity_award_attempts where user_id=p_user_id
        and request_key=proof.booking_key and activity_id=proof.activity_id) then
      raise exception 'Evidence already used' using errcode='MP409';
    end if;
    return public.reserve_before_evidence(p_user_id,proof.booking_key,p_activity);
  end if;
  if target is null then
    if p_activity#>>'{proof_details,selection}'='separate' and
       cardinality(public.qa_award_matches(p_user_id,typ,dt,dur,km))>0 then
      raise exception 'Ambiguous separate activity' using errcode='MP409';
    end if;
    result := public.reserve_before_evidence(p_user_id,proof.booking_key,p_activity);
  else
    select * into a from public.activities where user_id=p_user_id and id=target for update;
    select coalesce(timezone,'UTC') into tz from public.profiles where id=p_user_id;
    if a.id is null or a.source is distinct from 'manual' or a.validation_status is distinct from 'unverified'
      or public.canonical_activity_type(a.activity_type) is distinct from typ
      or tz is null or (a.activity_date at time zone tz)::date is distinct from (dt at time zone tz)::date
      or a.duration_minutes is null or dur is null or abs(a.duration_minutes-dur)>2
      or (typ in ('running','cycling','swimming') and (km is null or km<=0))
      or (km is not null and (a.distance_km is null or abs(a.distance_km-km)>0.05))
      or exists(select 1 from unnest(public.qa_award_matches(p_user_id,typ,a.activity_date,a.duration_minutes,a.distance_km)) m where m<>target)
    then raise exception 'Invalid target' using errcode='MP409'; end if;
    -- Move only the selected unverified row, transactionally. The existing N1
    -- guard must still find exactly this row at the verified time or roll back.
    update public.activities set activity_date=dt,
      metadata=coalesce(metadata,'{}')||jsonb_build_object('manual_activity_date',a.activity_date)
      where user_id=p_user_id and id=target;
    result := public.upgrade_manual_activity_award(p_user_id,target,proof.booking_key,p_activity);
    if result is null then raise exception 'Ambiguous proof' using errcode='MP409'; end if;
  end if;
  if result->>'status' is distinct from 'pending' or (result->>'duplicate')::boolean is true
    or result->>'activity_id' is null then raise exception 'Duplicate proof' using errcode='MP409'; end if;
  update public.screenshot_evidence set activity_id=(result->>'activity_id')::uuid
    where user_id=p_user_id and digest=h;
  update public.activities set metadata=coalesce(metadata,'{}') || jsonb_strip_nulls(jsonb_build_object(
    'resting_calories',p_activity->'resting_calories','duration_seconds',p_activity->'duration_seconds'))
    where id=(result->>'activity_id')::uuid and user_id=p_user_id;
  return result || jsonb_build_object('request_key',proof.booking_key);
end;
$$;
revoke all on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
