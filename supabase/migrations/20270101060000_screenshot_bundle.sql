-- Requires exp_live_screenshot. Every digest shares the v2 per-user lock.
-- A quote, prompt or failed award must never leave aliases behind.
create function public.book_screenshot_bundle(p_user_id uuid,p_activity jsonb,p_result jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  hashes text[];
  seen integer;
  identities integer;
  result jsonb;
begin
  select array_agg(distinct h order by h) into hashes
    from jsonb_array_elements_text(p_activity->'proof_digests') h;
  if p_user_id is null or coalesce(cardinality(hashes),0) not between 2 and 5
    or cardinality(hashes) <> jsonb_array_length(p_activity->'proof_digests')
    or exists(select from unnest(hashes) h where h is null or h !~ '^[0-9a-f]{64}$')
    then raise exception 'Invalid bundle' using errcode='MP409'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('proof:'||p_user_id,0));
  select count(*),count(distinct (activity_id,provider_id)) into seen,identities
    from public.screenshot_evidence where user_id=p_user_id and digest=any(hashes);
  if seen>0 and (seen<>cardinality(hashes) or identities<>1) then
    raise exception 'Already used evidence' using errcode='MP410';
  end if;
  result:=public.book_screenshot_v2(p_user_id,
    (p_activity-'proof_digests') || jsonb_build_object('proof_digest',hashes[1]),p_result);
  if seen=0 and result->>'duplicate'='false' and result->>'quote' is distinct from 'true' then
    if (select count(*) from public.screenshot_evidence where user_id=p_user_id and created_at>now()-interval '24 hours')+cardinality(hashes)-1>60
      or (select count(*) from public.screenshot_evidence where user_id=p_user_id)+cardinality(hashes)-1>20000
      then raise exception 'Proof limit' using errcode='MP429'; end if;
    insert into public.screenshot_evidence(user_id,digest,booking_key,activity_id,provider_id,outcome,xp)
      select e.user_id,h,gen_random_uuid(),e.activity_id,e.provider_id,'linked',0
      from public.screenshot_evidence e cross join unnest(hashes) h
      where e.user_id=p_user_id and e.digest=hashes[1] and h<>e.digest;
    if not found then raise exception 'Incomplete bundle'; end if;
  end if;
  return result;
end;
$$;
revoke all on function public.book_screenshot_bundle(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.book_screenshot_bundle(uuid,jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
