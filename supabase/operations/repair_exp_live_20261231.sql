\set ON_ERROR_STOP on
-- Run separately with psql -X, only after approval, snapshot and freeze.
-- Required private UUID variables: owner, manual, legitimate, duplicate, keep_tx, remove_tx.
-- Exact preconditions for the reported 31 December incident. No image hash supplied.
begin isolation level serializable;
set local lock_timeout='5s';
create temp table repair_input on commit drop as select :'owner'::uuid u, :'manual'::uuid m,
 :'legitimate'::uuid good, :'duplicate'::uuid bad, :'keep_tx'::uuid keep_tx, :'remove_tx'::uuid remove_tx;
do $repair$
declare
 i record;
 g public.activities%rowtype;
 gone public.activities%rowtype;
 ids uuid[];
begin
 select * into strict i from repair_input;
 ids:=array[i.m,i.good,i.bad];
 perform 1 from public.exp_award_maintenance where id and state='frozen' for share;
 if not found then raise exception 'Freeze required'; end if;
 perform public.lock_activity_award_user_type(i.u,'running');
 perform 1 from public.user_progress where user_id=i.u and total_exp=17729 and current_level=19 for update;
 if not found or (select sum(exp_amount) from public.experience_transactions where user_id=i.u) is distinct from 17729::bigint
    or public.permanent_level_for_exp(17119)<>19 then raise exception 'Progress drift'; end if;
 perform 1 from public.activities where id=any(ids) order by id for update;
 perform 1 from public.activity_award_attempts where activity_id=any(ids) order by id for update;
 perform 1 from public.experience_transactions where activity_id=any(ids) order by id for update;
 perform 1 from public.permanent_level_history where user_id=i.u for update;
 if (select count(*) from public.activities a where a.id=any(ids) and a.user_id=i.u
     and a.activity_type='running' and a.distance_km=6.1 and a.request_key is not null and a.metadata->>'demo' is distinct from 'true'
     and ((a.id=i.m and a.source='manual' and a.validation_status='unverified' and a.duration_minutes=45
       and a.activity_date='2026-12-31 11:00Z' and a.steps is null and a.calories is null)
      or (a.source='screenshot' and a.validation_status='user_confirmed' and a.duration_minutes=46
       and a.steps=6778 and a.calories=462 and a.active_calories is null and a.source_key is not null
       and ((a.id=i.good and a.activity_date='2026-12-31 12:20Z') or (a.id=i.bad and a.activity_date='2026-12-31 11:10Z')))))<>3
   then raise exception 'Activity drift'; end if;
 if (select count(*) from public.experience_transactions where activity_id=any(ids))<>2
  or (select count(*) from public.activity_award_attempts a join public.activities v on v.id=a.activity_id
      left join public.experience_transactions t on t.id=a.transaction_id
      where a.user_id=i.u and a.activity_id=any(ids) and a.season_id is null and a.request_key=v.request_key
       and a.local_date='2026-12-31' and a.activity_type='running' and a.metric_amount=6.1
       and ((a.activity_id=i.m and a.status='ineligible' and a.transaction_id is null and a.result_xp=0)
        or (a.status='awarded' and a.counts_toward_cap and a.result_xp=610 and t.exp_amount=610 and t.season_id is null
          and t.user_id=i.u and t.transaction_type='activity' and t.activity_id=a.activity_id
          and t.idempotency_key='activity:'||a.activity_id::text
          and ((a.activity_id=i.good and t.id=i.keep_tx and a.daily_metric_before=0)
            or (a.activity_id=i.bad and t.id=i.remove_tx and a.daily_metric_before=6.1)))))<>3
 then raise exception 'Ledger drift'; end if;
 if exists(select from public.activity_award_attempts where user_id=i.u and (status='pending' or
      (activity_type='running' and local_date='2026-12-31' and counts_toward_cap and activity_id<>all(ids))))
   or exists(select from public.permanent_level_history where user_id=i.u and (level>19 or total_exp_at_level>17119))
   or exists(select from public.peki_activity_links where activity_id in (i.good,i.bad))
   or exists(select from public.daily_step_settlements where user_id=i.u and local_date='2026-12-31')
   or exists(select from public.activity_duplicate_checks where activity_id=any(ids) or candidate_activity_id=any(ids))
   or exists(select from public.garmin_activity_imports where linked_activity_id=any(ids) or possible_duplicate_activity_id=any(ids) or possible_duplicate_activity_ids && ids)
   or exists(select from public.garmin_activity_award_ledger where activity_id=any(ids))
   or exists(select from public.screenshot_evidence where activity_id=any(ids))
 then raise exception 'Dependent records changed'; end if;
 select * into strict g from public.activities where id=i.good;
 select * into strict gone from public.activities where id=i.bad;
 -- Preserve the original manual request on the activity and the legitimate proof
 -- key on its attempt, just like a standard upgrade. Retire the duplicate key.
 delete from public.activity_award_attempts where activity_id in (i.m,i.bad) and user_id=i.u;
 delete from public.experience_transactions where id=i.remove_tx and user_id=i.u;
 update public.experience_transactions set activity_id=i.m,idempotency_key='activity:'||i.m::text
   where id=i.keep_tx and user_id=i.u;
 update public.activity_award_attempts set activity_id=i.m where activity_id=i.good and user_id=i.u;
 delete from public.activities where id in (i.good,i.bad) and user_id=i.u;
 update public.activities set source='screenshot',source_key=g.source_key,activity_date=g.activity_date,
   duration=46,duration_minutes=45.83,steps=g.steps,calories=g.calories,active_calories=null,
   validation_status=g.validation_status,validation_method=g.validation_method,exp_rule_version=g.exp_rule_version,
   metadata=coalesce(metadata,'{}')||coalesce(g.metadata,'{}')||jsonb_build_object(
     'original_source','manual','manual_activity_date',activity_date,'duration_seconds',2750,'peki_objective',false,
     'evidence_request_key',g.request_key,'retired_request_key',gone.request_key,'retired_transaction',i.remove_tx)
   where id=i.m and user_id=i.u;
 update public.user_progress set total_exp=total_exp-610,current_level=public.permanent_level_for_exp(total_exp-610),updated_at=now()
    where user_id=i.u;
 if (select sum(exp_amount) from public.experience_transactions where user_id=i.u) is distinct from 17119::bigint
   or not exists(select from public.user_progress where user_id=i.u and total_exp=17119 and current_level=19)
   or not exists(select from public.activity_award_attempts a join public.experience_transactions t on a.transaction_id=t.id
     join public.activities v on v.id=a.activity_id where v.id=i.m and t.activity_id=i.m and t.id=i.keep_tx
     and a.request_key=g.request_key and v.duration_minutes=45.83 and t.exp_amount=610)
   or exists(select from public.activities where id in (i.good,i.bad)) then raise exception 'Repair verification failed'; end if;
end;
$repair$;
commit;
