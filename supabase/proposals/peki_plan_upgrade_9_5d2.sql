-- PROPOSAL ONLY (Phase 9.5d.2) – NOT A MIGRATION, NOT APPLIED. Lives outside supabase/migrations on purpose.
-- Needs explicit user approval before it is applied (CLAUDE.md: migrations only individually after approval).
-- After approval: copy to supabase/migrations/<timestamp>_peki_plan_upgrade.sql, apply that single file,
-- record the production version in supabase/production-migrations.json, add it to the PostgreSQL CI job and
-- switch the client's confirmed plan update from peki_save_coach_state to this RPC.
--
-- Purpose: server-side enforcement of the rules of a confirmed PEKI plan update (shared/domain/peki/pekiPlanUpgrade.ts).
-- Today the update is saved through peki_save_coach_state (compare-and-swap, MP409 on any concurrent change,
-- including a parallel adaptation) and validated in the client save path; the plan-identity trigger
-- peki_guard_plan_identity still applies. This RPC adds the same preservation rules inside the database:
--   * caller is authenticated; only the caller's own row is touched (security invoker + RLS + user_id filter);
--   * compare-and-swap against the expected document (row locked FOR UPDATE), conflict = MP409 (never class 40);
--   * planId, createdAt, profile and history are unchanged;
--   * the earlier adjustments are unchanged and exactly one new entry with id 'peki-upgrade:%' is appended;
--   * every protected workout (on/before today in Europe/Zurich, not planned, with feedback, with a linked run,
--     or targeted by an earlier 'peki-adapt:' adjustment) is present and byte-identical;
--   * every workout linked in peki_activity_links that existed in the plan is still present and unchanged;
--   * every new workout lies after today and before/at the event, is planned, has no feedback or link and
--     has an id that is unique in the plan and unused in the history.
-- No new permissions beyond EXECUTE for authenticated; no data is changed by applying this file.
-- Rollback: drop function public.peki_upgrade_plan(jsonb, jsonb);

create or replace function public.peki_upgrade_plan(
  p_state jsonb,
  p_expected_state jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_today text := to_char((now() at time zone 'Europe/Zurich')::date, 'YYYY-MM-DD');
  v_current jsonb;
  v_old_plan jsonb;
  v_new_plan jsonb;
  v_old_adj jsonb;
  v_new_adj jsonb;
  v_adapted text[];
  v_bad integer;
  v_state jsonb;
  v_updated_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_state is null or jsonb_typeof(p_state) is distinct from 'object' or p_state->>'schemaVersion' is distinct from '1'
     or p_expected_state is null or jsonb_typeof(p_state->'plan'->'weeks') is distinct from 'array' then
    raise exception 'invalid PEKI state document' using errcode = '22023';
  end if;

  select state into v_current from public.peki_coach_state where user_id = v_user_id for update;
  if not found or v_current is distinct from p_expected_state then
    raise exception 'PEKI state changed on another device; reload before saving' using errcode = 'MP409';
  end if;
  v_old_plan := v_current->'plan';
  v_new_plan := p_state->'plan';

  if (v_old_plan->>'planId') is distinct from (v_new_plan->>'planId')
     or (v_old_plan->>'createdAt') is distinct from (v_new_plan->>'createdAt')
     or (v_old_plan->'profile') is distinct from (v_new_plan->'profile')
     or coalesce(v_current->'history', '[]'::jsonb) is distinct from coalesce(p_state->'history', '[]'::jsonb) then
    raise exception 'plan update must keep identity, profile and history' using errcode = '22023';
  end if;

  v_old_adj := coalesce(v_old_plan->'adjustments', '[]'::jsonb);
  v_new_adj := coalesce(v_new_plan->'adjustments', '[]'::jsonb);
  if jsonb_array_length(v_new_adj) <> jsonb_array_length(v_old_adj) + 1
     or (select coalesce(jsonb_agg(e order by i), '[]'::jsonb) from jsonb_array_elements(v_new_adj) with ordinality as a(e, i)
          where i <= jsonb_array_length(v_old_adj)) is distinct from v_old_adj
     or (v_new_adj->-1->>'id') not like 'peki-upgrade:%' then
    raise exception 'plan update must append exactly one update entry' using errcode = '22023';
  end if;

  -- Workout ids targeted by earlier adaptations: peki-adapt:<rule>:<action>:<workoutId>:<hash>.
  select coalesce(array_agg(split_part(e->>'id', ':', 4)), '{}') into v_adapted
    from jsonb_array_elements(v_old_adj) e where e->>'id' like 'peki-adapt:%';

  -- Protected workouts stay byte-identical.
  select count(*) into v_bad
    from jsonb_array_elements(v_old_plan->'weeks') w, jsonb_array_elements(w->'workouts') o
   where ((o->>'date') <= v_today or (o->>'status') is distinct from 'planned' or o ? 'feedback' or o ? 'linkedActivityId'
          or (o->>'id') = any(v_adapted))
     and not exists (
       select 1 from jsonb_array_elements(v_new_plan->'weeks') nw, jsonb_array_elements(nw->'workouts') n
        where n->>'id' = o->>'id' and n = o);
  if v_bad > 0 then
    raise exception 'plan update would change protected workouts' using errcode = '22023';
  end if;

  -- Linked workouts (server link table) stay present and unchanged.
  select count(*) into v_bad
    from public.peki_activity_links l
    join lateral (select o from jsonb_array_elements(v_old_plan->'weeks') w, jsonb_array_elements(w->'workouts') o
                   where o->>'id' = l.workout_id) old on true
   where l.user_id = v_user_id
     and not exists (
       select 1 from jsonb_array_elements(v_new_plan->'weeks') nw, jsonb_array_elements(nw->'workouts') n
        where n->>'id' = l.workout_id and n = old.o);
  if v_bad > 0 then
    raise exception 'plan update would change linked workouts' using errcode = '22023';
  end if;

  -- Workout ids are unique in the new plan.
  select count(*) - count(distinct n->>'id') into v_bad
    from jsonb_array_elements(v_new_plan->'weeks') nw, jsonb_array_elements(nw->'workouts') n;
  if v_bad > 0 then
    raise exception 'plan update contains duplicate workout ids' using errcode = '22023';
  end if;

  -- New workouts are future, open and use fresh ids.
  select count(*) into v_bad
    from jsonb_array_elements(v_new_plan->'weeks') nw, jsonb_array_elements(nw->'workouts') n
   where not exists (select 1 from jsonb_array_elements(v_old_plan->'weeks') w, jsonb_array_elements(w->'workouts') o
                      where o->>'id' = n->>'id')
     and ((n->>'date') <= v_today or (n->>'date') > (v_new_plan->'profile'->>'eventDate')
          or (n->>'status') is distinct from 'planned' or n ? 'feedback' or n ? 'linkedActivityId'
          or exists (select 1 from jsonb_array_elements(coalesce(p_state->'history', '[]'::jsonb)) h,
                       jsonb_array_elements(h->'weeks') hw, jsonb_array_elements(hw->'workouts') ho where ho->>'id' = n->>'id')
          or exists (select 1 from public.peki_activity_links l where l.user_id = v_user_id and l.workout_id = n->>'id'));
  if v_bad > 0 then
    raise exception 'plan update contains invalid new workouts' using errcode = '22023';
  end if;

  update public.peki_coach_state set state = p_state
   where user_id = v_user_id and state = p_expected_state
   returning state, updated_at into v_state, v_updated_at;
  if not found then
    raise exception 'PEKI state changed on another device; reload before saving' using errcode = 'MP409';
  end if;
  return jsonb_build_object('state', v_state, 'updatedAt', v_updated_at);
end;
$$;
revoke all on function public.peki_upgrade_plan(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.peki_upgrade_plan(jsonb, jsonb) to authenticated;
