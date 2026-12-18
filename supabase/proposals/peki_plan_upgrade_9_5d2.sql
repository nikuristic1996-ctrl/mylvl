-- PROPOSAL ONLY (Phase 9.5d.2, draft v2) – NOT A MIGRATION, NOT APPLIED. Lives outside supabase/migrations on purpose.
-- Needs explicit user approval before it is applied (CLAUDE.md: migrations only individually after approval).
-- After approval: copy to supabase/migrations/<timestamp>_peki_plan_upgrade.sql, apply that single file,
-- record the production version in supabase/production-migrations.json and add it to the PostgreSQL CI job.
--
-- Purpose: the only write path for a confirmed scientific plan change (shared/domain/peki/scientific/revision.ts):
--   * the first update of a legacy plan to the scientific engine (adjustment id 'peki-upgrade:<requestId>') and
--   * every later confirmed revision of a scientific plan (adjustment id 'peki-revision:<requestId>').
-- Rules enforced inside the database:
--   * caller is authenticated; only the caller's own row is touched (security invoker + RLS + user_id filter);
--   * idempotency per request id: a replay of an applied request returns the stored state ("replayed"); the same
--     request id with a different document is a conflict (MP409);
--   * compare-and-swap against the expected document (row locked FOR UPDATE), conflict = MP409 (never class 40);
--   * planId, createdAt, profile, history and every other plan field except weeks, adjustments, engineVersion,
--     scientific, warnings and racePaceSecondsPerKm are unchanged; the new engineVersion is 2.x with a 'scientific' object;
--   * the earlier adjustments are unchanged and exactly one entry '<prefix><requestId>' is appended, where the prefix is
--     'peki-upgrade:' for a legacy plan and 'peki-revision:' for a scientific plan;
--   * every protected workout (on/before today in Europe/Zurich, not planned, with feedback, with a linked run,
--     or targeted by an earlier 'peki-adapt:' adjustment) is present and byte-identical;
--   * every workout linked in peki_activity_links that existed in the plan is still present and unchanged;
--   * every new workout lies after today and before/at the event, is planned, has no feedback or link and
--     has an id that is unique in the plan and unused in the history.
-- Save-path guard (trigger peki_coach_state_guard_scientific_revision): an engine-version change or a new
-- 'peki-upgrade:'/'peki-revision:' entry on the same plan is only accepted inside this function (transaction-local
-- setting mylvl.peki_plan_revision); a scientific plan never receives a legacy 'peki-adapt:' entry. A new plan (plan
-- replacement, old plan moved to history) is not affected and is still checked by peki_guard_plan_identity.
--
-- NOT covered here (S6 §6.1 item 3, Paket D/E, separate approval): the scientific invariants (hard-day spacing,
-- ≤ 1 quality session per rolling 7 days, dose and long-run caps) are recomputed by the shared TypeScript validation
-- (validateScientificRevision) in the client and the test double; a server recompute needs an Edge Function that
-- runs the same shared module before this RPC is called. The client document is therefore not the only authority
-- for structure, but it still is for the scientific content of new workouts until Paket D/E is approved.
-- No new table, no data change, no new permission beyond EXECUTE for authenticated.
-- Rollback: drop trigger peki_coach_state_guard_scientific_revision on public.peki_coach_state;
--           drop function public.peki_guard_scientific_revision(); drop function public.peki_upgrade_plan(jsonb, jsonb, text);

create or replace function public.peki_upgrade_plan(
  p_state jsonb,
  p_expected_state jsonb,
  p_request_id text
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
  v_prefix text;
  v_entry text;
  v_old_rest jsonb;
  v_new_rest jsonb;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_state is null or jsonb_typeof(p_state) is distinct from 'object' or p_state->>'schemaVersion' is distinct from '1'
     or p_expected_state is null or jsonb_typeof(p_state->'plan'->'weeks') is distinct from 'array' then
    raise exception 'invalid PEKI state document' using errcode = '22023';
  end if;
  if p_request_id is null or p_request_id !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'invalid request id' using errcode = '22023';
  end if;

  select state into v_current from public.peki_coach_state where user_id = v_user_id for update;
  if not found then
    raise exception 'PEKI state changed on another device; reload before saving' using errcode = 'MP409';
  end if;
  -- Idempotency: the request id is part of the appended adjustment id.
  if exists (select 1 from jsonb_array_elements(coalesce(v_current->'plan'->'adjustments', '[]'::jsonb)) e
              where e->>'id' in ('peki-upgrade:' || p_request_id, 'peki-revision:' || p_request_id)) then
    if v_current is not distinct from p_state then
      return jsonb_build_object('state', v_current, 'replayed', true);
    end if;
    raise exception 'request id was already used for a different plan change' using errcode = 'MP409';
  end if;
  if v_current is distinct from p_expected_state then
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
  v_old_rest := v_old_plan - array['weeks','adjustments','engineVersion','scientific','warnings','racePaceSecondsPerKm'];
  v_new_rest := v_new_plan - array['weeks','adjustments','engineVersion','scientific','warnings','racePaceSecondsPerKm'];
  if v_old_rest is distinct from v_new_rest then
    raise exception 'plan update may only change workouts, adjustments and engine fields' using errcode = '22023';
  end if;
  if coalesce(v_new_plan->>'engineVersion', '') !~ '^2\.' or jsonb_typeof(v_new_plan->'scientific') is distinct from 'object' then
    raise exception 'plan update must produce a scientific plan' using errcode = '22023';
  end if;
  v_prefix := case when jsonb_typeof(v_old_plan->'scientific') = 'object' or coalesce(v_old_plan->>'engineVersion', '') ~ '^2\.'
                   then 'peki-revision:' else 'peki-upgrade:' end;
  v_entry := v_prefix || p_request_id;

  v_old_adj := coalesce(v_old_plan->'adjustments', '[]'::jsonb);
  v_new_adj := coalesce(v_new_plan->'adjustments', '[]'::jsonb);
  if jsonb_array_length(v_new_adj) <> jsonb_array_length(v_old_adj) + 1
     or (select coalesce(jsonb_agg(e order by i), '[]'::jsonb) from jsonb_array_elements(v_new_adj) with ordinality as a(e, i)
          where i <= jsonb_array_length(v_old_adj)) is distinct from v_old_adj
     or (v_new_adj->-1->>'id') is distinct from v_entry then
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

  perform set_config('mylvl.peki_plan_revision', v_entry, true);
  update public.peki_coach_state set state = p_state
   where user_id = v_user_id and state = p_expected_state
   returning state, updated_at into v_state, v_updated_at;
  if not found then
    raise exception 'PEKI state changed on another device; reload before saving' using errcode = 'MP409';
  end if;
  perform set_config('mylvl.peki_plan_revision', '', true);
  return jsonb_build_object('state', v_state, 'updatedAt', v_updated_at);
end;
$$;
revoke all on function public.peki_upgrade_plan(jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.peki_upgrade_plan(jsonb, jsonb, text) to authenticated;

-- Save-path guard: engine changes and scientific revisions only through peki_upgrade_plan.
create or replace function public.peki_guard_scientific_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old_plan jsonb := old.state->'plan';
  v_new_plan jsonb := new.state->'plan';
  v_allowed text := coalesce(current_setting('mylvl.peki_plan_revision', true), '');
  v_added text[];
begin
  if jsonb_typeof(v_old_plan) is distinct from 'object' or jsonb_typeof(v_new_plan) is distinct from 'object'
     or (v_new_plan->'planId') is distinct from (v_old_plan->'planId')
     or (v_new_plan->'createdAt') is distinct from (v_old_plan->'createdAt') then
    return new;  -- no plan, or a plan replacement: peki_guard_plan_identity decides
  end if;
  select coalesce(array_agg(e->>'id'), '{}') into v_added
    from jsonb_array_elements(coalesce(v_new_plan->'adjustments', '[]'::jsonb)) e
   where not exists (select 1 from jsonb_array_elements(coalesce(v_old_plan->'adjustments', '[]'::jsonb)) o where o->>'id' = e->>'id');
  if (jsonb_typeof(v_old_plan->'scientific') = 'object' or coalesce(v_old_plan->>'engineVersion', '') ~ '^2\.')
     and exists (select 1 from unnest(v_added) a where a like 'peki-adapt:%') then
    raise exception 'a scientific plan is not changed by the legacy adaptation' using errcode = '22023';
  end if;
  if ((v_new_plan->'engineVersion') is distinct from (v_old_plan->'engineVersion')
      or exists (select 1 from unnest(v_added) a where a like 'peki-upgrade:%' or a like 'peki-revision:%'))
     and (v_allowed = '' or not (v_allowed = any(v_added)) or cardinality(v_added) <> 1) then
    raise exception 'plan updates and revisions are only accepted through peki_upgrade_plan' using errcode = '22023';
  end if;
  return new;
end;
$$;
alter function public.peki_guard_scientific_revision() owner to postgres;
revoke all on function public.peki_guard_scientific_revision() from public, anon, authenticated, service_role;
drop trigger if exists peki_coach_state_guard_scientific_revision on public.peki_coach_state;
create trigger peki_coach_state_guard_scientific_revision
before update on public.peki_coach_state
for each row execute function public.peki_guard_scientific_revision();
