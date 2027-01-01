-- PREPARED – NOT APPLIED TO PRODUCTION. The version in the file name is provisional (supabase/production-migrations.json, "pending").
-- Apply only after explicit approval, as a single migration, BEFORE the Edge Function `peki-scientific` that knows stage A.
--
-- Stage A: the personal development plan (docs/scientific-training/CP_SCIENTIFIC_STAGE_A.md). Three things are missing today:
--   1. The document check accepts the templates W01–W24 only, so a development plan (W25–W34) can never be stored.
--   2. Nothing in the database says for which account a development plan is meant.
--   3. Nothing binds the way back to the archived plan: a plan of the previous engine is accepted as the client sends it.
-- Effect:
--   * public.peki_scientific_plan_errors stands in front of the existing document check. A document without W25–W34 goes to the
--     existing check unchanged. W25–W34 are accepted only inside a development plan, only in the development library version and
--     only with a variant that template can have; everything else about these units is checked by the existing check as before.
--   * peki_scientific_store_preview, peki_scientific_commit and peki_guard_scientific_state call it (one name each).
--   * A development plan is stored and confirmed only for an account with a personal plan grant (trigger on the previews,
--     checked at storing AND at confirming). The grant is separate from the pilot grant, set by the service role only, and ends
--     with every revocation or renewal of the pilot grant (personal_plan_at must not be older than granted_at).
--   * peki_scientific_status also reports the caller's own `personal_plan`.
--   * While a scientific plan is followed and the newest archived plan of the previous engine still has open sessions, the only
--     plan of that engine that can follow is exactly this archived plan with its open sessions (peki_scientific_return_plan).
--     A trigger on peki_coach_state checks it for every write path (save function and direct table access), independent of mode
--     and grant. Without a way back (event over, nothing open, no such plan) and for every account without a scientific plan
--     nothing changes: new plans of the previous engine are saved as before.
-- Nothing is activated: the migration grants no account anything, and the engine itself stays locked by its approvals.
-- No plan, policy or existing right changes. The existing check, public.peki_scientific_document_errors, is NOT touched: the
-- prepared migration 20261231040000_peki_quality_feedback.sql (pull request 101) compares that function as a whole, so both
-- migrations can be applied in either order.
--
-- Guard: exactly two states are accepted, compared as a whole by SHA-256 of what PostgreSQL itself gives as the definition:
--   original: the four existing functions as in production, none of the new objects   -> migrate, then check the result
--   migrated: everything exactly as this file leaves it                               -> nothing to do
--   anything else, also a mixture of the two                                          -> stop, nothing is changed
-- Everything is one statement and therefore atomic, even when a tool runs the file without a transaction.
-- Rollback (only while no development plan is stored): put `document_errors` back for `plan_errors` in the three functions, take
-- the `personal_plan` line out of access_of, then drop both triggers, the five new functions and the column.
do $patch$
declare
  c_functions constant text[] := array[
    'public.peki_scientific_store_preview(uuid,text,text,jsonb,jsonb,timestamptz,text,text,date,timestamptz)',
    'public.peki_scientific_commit(uuid,text,text)',
    'public.peki_guard_scientific_state()',
    'public.peki_scientific_access_of(uuid)',
    'public.peki_scientific_plan_errors(jsonb,date)',
    'public.peki_scientific_set_personal_plan(uuid,boolean,text)',
    'public.peki_guard_personal_plan()',
    'public.peki_scientific_return_plan(jsonb,date,date)',
    'public.peki_guard_plan_return()'];
  -- Then: the new column, the triggers on the previews and on the plan, and the event list of the access log.
  c_original constant text[] := array[
    'ee5802f6b5585ba0d114bdadf05ba96b341f6aff66bf24349b25393f6f8ff662',
    'f75f1f8ac4bc88fda02379fd897470419600ce223a828e35e92297fca05869f2',
    '9e74b78497d22bf96de9da809346b7111e45f5a1398729bc47a9697d4e149a83',
    'fffdd18083998e9bc5dc0b46424f9f526b3ed8bc17cc79565987a5ea2db98b82',
    'missing', 'missing', 'missing', 'missing', 'missing', 'missing', 'missing', 'missing',
    '79c19fc10bf98564bd1797b9ea986619edf3b963028739aa0e416105f1b69fc1'];
  c_migrated constant text[] := array[
    'c0a8d9a14647db510999b37b35cd697b154c40bf16c5ccc0cc19ea1e2ecab7a7',
    '32e131b464fdb80fbe9f0dd5aa1c5a97b1a36e463d731ae9c10237811add351b',
    'c6961835231637af85cc118fedff2f6ab0abb5d58282f93c50c1d48b0b399623',
    'bcfb317bd67df77f2428fc0f612e9fcf3a5aab012d561394a0c2d46834e96472',
    '9e3885f7912ed400ba6fdf8e251b3a50f0ee26519d14f24fe36ffcf9765be1ff',
    '35491485b798a998947d14f82589f0041b3575f386cc751b2f2139e78ae30a07',
    '8a4dcd4aa49c6e28ef6ce08dde4a7ebdc6bfc668f833021cb1eedf3e642f618f',
    '0eefd924412dbc2740714017855734dc3de4138afe34feb3a55cc88c084b78a5',
    '00637c282af21d6b9b8975256cdeff9bc8eed694b47dca66c66541762420c1df',
    'timestamp with time zone',
    '1c6360c2f2aea12f2cd1008b9a008b2f2990fe23e8a7399ce2e0319be3eecfa7',
    'a27ff78da312eb5e0b3bc238e3d69f836df579720b5107e07f96cf0196210a98',
    '8b81389085758d25c22513fade86d89ace440a2f35bb2eb7146ef94f231b953d'];
  c_state constant text := $q$select array_agg(coalesce(encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(f)), 'UTF8')), 'hex'), 'missing') order by n)
      || array[
        coalesce((select format_type(a.atttypid, a.atttypmod) from pg_attribute a where a.attrelid = 'public.peki_scientific_access'::regclass and a.attname = 'personal_plan_at' and not a.attisdropped), 'missing'),
        coalesce((select encode(sha256(convert_to(pg_get_triggerdef(t.oid) || t.tgenabled::text, 'UTF8')), 'hex') from pg_trigger t where t.tgrelid = 'public.peki_scientific_previews'::regclass and t.tgname = 'peki_guard_personal_plan'), 'missing'),
        coalesce((select encode(sha256(convert_to(pg_get_triggerdef(t.oid) || t.tgenabled::text, 'UTF8')), 'hex') from pg_trigger t where t.tgrelid = 'public.peki_coach_state'::regclass and t.tgname = 'peki_guard_plan_return'), 'missing'),
        coalesce((select encode(sha256(convert_to(pg_get_constraintdef(c.oid), 'UTF8')), 'hex') from pg_constraint c where c.conrelid = 'public.peki_scientific_access_log'::regclass and c.conname = 'peki_scientific_access_log_event_check'), 'missing')]
    from unnest($1) with ordinality as x(f, n)$q$;
  v_state text[];
  v_fn text;
begin
  execute c_state into v_state using c_functions;
  if v_state = c_migrated then
    return;
  end if;
  if v_state is distinct from c_original then
    raise exception 'unexpected definitions, nothing was changed: %', v_state using errcode = '55000';
  end if;

  alter table public.peki_scientific_access add column personal_plan_at timestamptz;
  alter table public.peki_scientific_access_log drop constraint peki_scientific_access_log_event_check;
  alter table public.peki_scientific_access_log add constraint peki_scientific_access_log_event_check
    check (event in ('mode_off', 'mode_pilot', 'grant', 'revoke', 'opt_in', 'opt_out', 'personal_plan_grant', 'personal_plan_revoke'));

  execute $create$
create function public.peki_scientific_plan_errors(p_state jsonb, p_today date)
returns text
language plpgsql
stable
set search_path = ''
as $fn$
declare
  v_weeks jsonb := p_state #> '{plan,weeks}';
  v_dev jsonb := p_state #> '{plan,scientific,development}';
  v_unit jsonb;
  v_id text;
  v_letters text;
  v_key text;
  v_edge constant text := '[wce][0-9]{1,3}';
begin
  -- A document this check does not understand is judged by the existing check.
  if jsonb_typeof(v_weeks) is distinct from 'array'
     or exists (select 1 from jsonb_array_elements(v_weeks) w where jsonb_typeof(w->'workouts') is distinct from 'array') then
    return public.peki_scientific_document_errors(p_state, p_today);
  end if;
  if not exists (select 1 from jsonb_array_elements(v_weeks) w, jsonb_array_elements(w->'workouts') o
                  where o #>> '{scientific,templateId}' ~ '^W(2[5-9]|3[0-4])$') then
    return public.peki_scientific_document_errors(p_state, p_today);
  end if;
  if jsonb_typeof(v_dev) is distinct from 'object' or coalesce(v_dev->>'version', '') !~ '^cp-dev-[0-9]{1,3}$' then
    return 'workout_template';
  end if;
  for v_unit in select o->'scientific' from jsonb_array_elements(v_weeks) w, jsonb_array_elements(w->'workouts') o
                 where o #>> '{scientific,templateId}' ~ '^W(2[5-9]|3[0-4])$' loop
    v_id := v_unit->>'templateId';
    v_key := coalesce(v_unit->>'variant', '');
    -- Intensities a template may contain (developmentLibrary.ts); W33 has none.
    v_letters := case v_id when 'W25' then '[F]' when 'W26' then '[F]' when 'W27' then '[G]' when 'W28' then '[T]' when 'W29' then '[U]'
      when 'W30' then '[MT]' when 'W31' then '[ABHK]' when 'W32' then '[KHBAMU]' when 'W34' then '[S]' end;
    if jsonb_typeof(v_unit->'templateId') <> 'string' or jsonb_typeof(v_unit->'variant') is distinct from 'string'
       or coalesce(v_unit->>'templateVersion', '') !~ '^[A-Za-z0-9.-]{1,30}\+dev-[0-9]{1,3}$' then
      return 'workout_template';
    end if;
    if v_letters is null then
      if v_key !~ ('^' || v_edge || '(_' || v_edge || ')*$') then return 'workout_template'; end if;
    elsif v_key !~ v_letters
       or exists (select 1 from regexp_split_to_table(v_key, '_') t
                   where t !~ ('^(' || v_edge
                     || '|' || v_letters || '[0-9]{1,3}'
                     || '|[0-9]{1,2}x([0-9]{3,5}m[0-9]{2,4}|[0-9]{2,4}s)' || v_letters || '[.]([0-9]{2,4}m)?[0-9]{2,3}'
                     || '|L[0-9]{2,3}(-[0-9]{2,3}){2,8}' || v_letters || '[.][0-9]{2,3})$')) then
      return 'workout_template';
    end if;
  end loop;
  -- The existing check then judges shape, date, segments, duration, quality time, distance, feedback and links of every unit.
  -- It knows W01–W24 only, so it sees the checked units under the neutral id W05; only the race (W24) has rules of its own.
  return public.peki_scientific_document_errors(jsonb_set(p_state, '{plan,weeks}', (
    select jsonb_agg(jsonb_set(w, '{workouts}', coalesce((
      select jsonb_agg(case when o #>> '{scientific,templateId}' ~ '^W(2[5-9]|3[0-4])$' then jsonb_set(o, '{scientific,templateId}', '"W05"') else o end order by i)
        from jsonb_array_elements(w->'workouts') with ordinality x(o, i)), '[]'::jsonb)) order by j)
      from jsonb_array_elements(v_weeks) with ordinality y(w, j))), p_today);
exception when others then
  return 'document_shape';
end;
$fn$
$create$;

  execute $create$
create function public.peki_scientific_set_personal_plan(p_user_id uuid, p_granted boolean, p_actor text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  perform public.peki_scientific_require_service();
  if p_user_id is null or p_granted is null or p_actor is null or length(p_actor) not between 1 and 80 then
    raise exception 'invalid grant request' using errcode = '22023';
  end if;
  update public.peki_scientific_access
     set personal_plan_at = case when p_granted then clock_timestamp() else null end, updated_at = now()
   where user_id = p_user_id and (not p_granted or (granted and revoked_at is null));
  if not found then
    -- The personal plan never opens the pilot by itself.
    raise exception 'not_granted' using errcode = 'MP403';
  end if;
  insert into public.peki_scientific_access_log(user_id, event, actor)
  values (p_user_id, case when p_granted then 'personal_plan_grant' else 'personal_plan_revoke' end, p_actor);
  return public.peki_scientific_access_of(p_user_id);
end;
$fn$
$create$;

  execute $create$
create function public.peki_guard_personal_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if (public.peki_scientific_access_of(new.user_id)->'personal_plan') is distinct from 'true'::jsonb then
    raise exception 'not_enabled' using errcode = 'MP403';
  end if;
  return new;
end;
$fn$
$create$;
  -- Storing a preview and confirming it (commit_token is set), for documents with a development plan only.
  execute $create$
create trigger peki_guard_personal_plan
before insert or update of commit_token on public.peki_scientific_previews
for each row when (new.consumed_at is null and jsonb_typeof(new.next_state #> '{plan,scientific,development}') is not null)
execute function public.peki_guard_personal_plan()
$create$;

  -- The way back: the same rule as returnToPreviousPlan (shared/domain/peki/scientific/personalPlan.ts). The archive cannot
  -- change while a scientific plan is followed (peki_guard_scientific_state compares the whole document). Without planId and
  -- createdAt, which belong to the new plan; null when there is no way back.
  execute $create$
create function public.peki_scientific_return_plan(p_state jsonb, p_today date, p_from date)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  v_old jsonb;
  v_from text := to_char(p_from, 'YYYY-MM-DD');
  v_used text[];
  v_weeks jsonb;
begin
  if jsonb_typeof(p_state->'history') is distinct from 'array' then
    return null;
  end if;
  select h into v_old from jsonb_array_elements(p_state->'history') with ordinality x(h, i)
   where jsonb_typeof(h) = 'object' and not public.peki_scientific_is_plan(h) order by i desc limit 1;
  if v_old is null or coalesce(v_old #>> '{profile,eventDate}', '') collate "C" < to_char(p_today, 'YYYY-MM-DD') then
    return null;
  end if;
  -- Every session that was ever completed or linked stays with its plan.
  select coalesce(array_agg(o->>'id'), '{}') into v_used
    from (select p_state->'plan' as p union all select h from jsonb_array_elements(p_state->'history') h) plans,
         jsonb_array_elements(p->'weeks') w, jsonb_array_elements(w->'workouts') o
   where o->>'status' = 'completed' or coalesce(o->>'linkedActivityId', '') <> '';
  select jsonb_agg(w || jsonb_build_object('number', n, 'workouts', (
           select coalesce(jsonb_agg(o || jsonb_build_object('week', n) order by k), '[]'::jsonb) from jsonb_array_elements(open) with ordinality z(o, k))) order by n)
    into v_weeks
    from (select w, open, row_number() over (order by j) as n
            from jsonb_array_elements(v_old->'weeks') with ordinality y(w, j)
            cross join lateral (select coalesce(jsonb_agg(o order by i), '[]'::jsonb) as open from jsonb_array_elements(w->'workouts') with ordinality x(o, i)
                                 where o->>'status' = 'planned' and coalesce(o->>'linkedActivityId', '') = '' and o->>'feedback' is null
                                   and o->>'date' collate "C" >= v_from and o->>'id' <> all (v_used)) s
           where w->>'endsOn' collate "C" >= v_from or open <> '[]'::jsonb) kept;
  if not exists (select 1 from jsonb_array_elements(v_weeks) w, jsonb_array_elements(w->'workouts') o where o->>'kind' is distinct from 'race') then
    return null;
  end if;
  return (v_old - 'planId' - 'createdAt') || jsonb_build_object('weeks', v_weeks, 'adjustments', '[]'::jsonb);
end;
$fn$
$create$;

  execute $create$
create function public.peki_guard_plan_return()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_plan jsonb := new.state->'plan';
  v_today date := (now() at time zone 'Europe/Zurich')::date;
  v_ran boolean;
  v_expected jsonb;
begin
  if not public.peki_scientific_is_plan(old.state->'plan') or public.peki_scientific_is_plan(v_plan) then
    return new;
  end if;
  -- Was today run already? The runs selectPekiRuns trusts (pekiRunEligibility.ts), or a session of today marked as completed.
  v_ran := exists (select 1 from jsonb_array_elements(old.state #> '{plan,weeks}') w, jsonb_array_elements(w->'workouts') o
                    where o->>'date' = to_char(v_today, 'YYYY-MM-DD') and o->>'status' = 'completed')
    or exists (select 1 from public.activities a
                 left join lateral (select i.data_quality from public.garmin_activity_imports i where i.user_id = a.user_id and i.linked_activity_id = a.id limit 1) g on true
                where a.user_id = new.user_id and (a.activity_date at time zone 'Europe/Zurich')::date = v_today
                  and lower(a.activity_type) = 'running' and a.validation_status not in ('rejected', 'demo')
                  and coalesce(a.metadata->>'demo', 'false') in ('false', '0', '')
                  and a.distance_km between 0.2 and 100 and a.duration_minutes > 0 and a.duration_minutes <= 600
                  and a.duration_minutes / a.distance_km between 2.5 and 20
                  and g.data_quality is distinct from 'partial'
                  and case when a.source in ('manual', 'screenshot') then a.validation_status = 'user_confirmed'
                           when a.source in ('camera', 'nose_counter') then false else coalesce(g.data_quality = 'complete', false) end)
    or exists (select 1 from public.garmin_activity_imports i
                cross join lateral (select coalesce(i.duration_seconds, i.moving_duration_seconds, i.elapsed_duration_seconds) / 60.0 as minutes, i.distance_meters / 1000.0 as km) m
                where i.user_id = new.user_id and (i.started_at at time zone 'Europe/Zurich')::date = v_today
                  and lower(i.activity_type) = 'running' and i.data_quality = 'complete' and i.linked_activity_id is null
                  and coalesce(i.possible_duplicate_count, 0) = 0 and coalesce(i.exp_award_status, '') not in ('duplicate_review', 'duplicate_suppressed')
                  and m.km between 0.2 and 100 and m.minutes > 0 and m.minutes <= 600 and m.minutes / m.km between 2.5 and 20);
  v_expected := public.peki_scientific_return_plan(old.state, v_today, v_today + case when v_ran then 1 else 0 end);
  if v_expected is null then
    return new;  -- no way back: a new plan of the previous engine, under the rules every such plan has
  end if;
  if (v_plan - 'planId' - 'createdAt') is distinct from v_expected
     or (new.state - 'plan' - 'history') is distinct from (old.state - 'plan' - 'history')
     or (new.state->'history') is distinct from ((old.state->'history') || jsonb_build_array(old.state->'plan'))
     -- An identity of its own, never one of the archive, and created today.
     or jsonb_typeof(v_plan->'planId') is distinct from 'string'
     or exists (select 1 from jsonb_array_elements(new.state->'history') h where h->'planId' = v_plan->'planId')
     or jsonb_typeof(v_plan->'createdAt') is distinct from 'string' or not pg_input_is_valid(v_plan->>'createdAt', 'timestamptz')
     or ((v_plan->>'createdAt')::timestamptz at time zone 'Europe/Zurich')::date is distinct from v_today then
    raise exception 'return_mismatch' using errcode = 'MP409';
  end if;
  return new;
end;
$fn$
$create$;
  execute $create$
create trigger peki_guard_plan_return
before update on public.peki_coach_state
for each row execute function public.peki_guard_plan_return()
$create$;

  foreach v_fn in array c_functions[1:3] loop
    execute replace(pg_get_functiondef(v_fn::regprocedure), 'public.peki_scientific_document_errors(', 'public.peki_scientific_plan_errors(');
  end loop;
  execute replace(pg_get_functiondef(c_functions[4]::regprocedure),
    $a$    'opted_in', coalesce(a.granted and a.revoked_at is null and a.opted_in_at is not null, false))$a$,
    $b$    'opted_in', coalesce(a.granted and a.revoked_at is null and a.opted_in_at is not null, false),
    'personal_plan', coalesce(a.granted and a.revoked_at is null and a.personal_plan_at >= a.granted_at, false))$b$);

  foreach v_fn in array c_functions[5:9] loop
    execute 'alter function ' || v_fn || ' owner to postgres';
    execute 'revoke all on function ' || v_fn || ' from public, anon, authenticated, service_role';
  end loop;
  grant execute on function public.peki_scientific_set_personal_plan(uuid, boolean, text) to service_role;

  execute c_state into v_state using c_functions;
  if v_state is distinct from c_migrated then
    raise exception 'unexpected result, nothing was changed: %', v_state using errcode = '55000';
  end if;
end;
$patch$;
