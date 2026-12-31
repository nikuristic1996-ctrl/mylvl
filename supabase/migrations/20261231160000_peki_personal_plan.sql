-- PREPARED – NOT APPLIED TO PRODUCTION. The version in the file name is provisional (supabase/production-migrations.json, "pending").
-- Apply only after explicit approval, as a single migration, BEFORE the Edge Function `peki-scientific` that knows stage A.
--
-- Stage A: the personal development plan (docs/scientific-training/CP_SCIENTIFIC_STAGE_A.md). Two things are missing today:
--   1. The document check accepts the templates W01–W24 only, so a development plan (W25–W34) can never be stored.
--   2. Nothing in the database says for which account a development plan is meant.
-- Effect:
--   * public.peki_scientific_plan_errors stands in front of the existing document check. A document without W25–W34 goes to the
--     existing check unchanged. W25–W34 are accepted only inside a development plan, only in the development library version and
--     only with a variant that template can have; everything else about these units is checked by the existing check as before.
--   * peki_scientific_store_preview, peki_scientific_commit and peki_guard_scientific_state call it (one name each).
--   * A development plan is stored and confirmed only for an account with a personal plan grant (trigger on the previews,
--     checked at storing AND at confirming). The grant is separate from the pilot grant, set by the service role only, and ends
--     with every revocation or renewal of the pilot grant (personal_plan_at must not be older than granted_at).
--   * peki_scientific_status also reports the caller's own `personal_plan`.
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
-- the `personal_plan` line out of access_of, then drop the trigger, the three new functions and the column.
do $patch$
declare
  c_functions constant text[] := array[
    'public.peki_scientific_store_preview(uuid,text,text,jsonb,jsonb,timestamptz,text,text,date,timestamptz)',
    'public.peki_scientific_commit(uuid,text,text)',
    'public.peki_guard_scientific_state()',
    'public.peki_scientific_access_of(uuid)',
    'public.peki_scientific_plan_errors(jsonb,date)',
    'public.peki_scientific_set_personal_plan(uuid,boolean,text)',
    'public.peki_guard_personal_plan()'];
  -- Then: the new column, the trigger on the previews and the event list of the access log.
  c_original constant text[] := array[
    'ee5802f6b5585ba0d114bdadf05ba96b341f6aff66bf24349b25393f6f8ff662',
    'f75f1f8ac4bc88fda02379fd897470419600ce223a828e35e92297fca05869f2',
    '9e74b78497d22bf96de9da809346b7111e45f5a1398729bc47a9697d4e149a83',
    'fffdd18083998e9bc5dc0b46424f9f526b3ed8bc17cc79565987a5ea2db98b82',
    'missing', 'missing', 'missing', 'missing', 'missing',
    '79c19fc10bf98564bd1797b9ea986619edf3b963028739aa0e416105f1b69fc1'];
  c_migrated constant text[] := array[
    'c0a8d9a14647db510999b37b35cd697b154c40bf16c5ccc0cc19ea1e2ecab7a7',
    '32e131b464fdb80fbe9f0dd5aa1c5a97b1a36e463d731ae9c10237811add351b',
    'c6961835231637af85cc118fedff2f6ab0abb5d58282f93c50c1d48b0b399623',
    'bcfb317bd67df77f2428fc0f612e9fcf3a5aab012d561394a0c2d46834e96472',
    '9e3885f7912ed400ba6fdf8e251b3a50f0ee26519d14f24fe36ffcf9765be1ff',
    '35491485b798a998947d14f82589f0041b3575f386cc751b2f2139e78ae30a07',
    '8a4dcd4aa49c6e28ef6ce08dde4a7ebdc6bfc668f833021cb1eedf3e642f618f',
    'timestamp with time zone',
    '1c6360c2f2aea12f2cd1008b9a008b2f2990fe23e8a7399ce2e0319be3eecfa7',
    '8b81389085758d25c22513fade86d89ace440a2f35bb2eb7146ef94f231b953d'];
  c_state constant text := $q$select array_agg(coalesce(encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(f)), 'UTF8')), 'hex'), 'missing') order by n)
      || array[
        coalesce((select format_type(a.atttypid, a.atttypmod) from pg_attribute a where a.attrelid = 'public.peki_scientific_access'::regclass and a.attname = 'personal_plan_at' and not a.attisdropped), 'missing'),
        coalesce((select encode(sha256(convert_to(pg_get_triggerdef(t.oid) || t.tgenabled::text, 'UTF8')), 'hex') from pg_trigger t where t.tgrelid = 'public.peki_scientific_previews'::regclass and t.tgname = 'peki_guard_personal_plan'), 'missing'),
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

  foreach v_fn in array c_functions[1:3] loop
    execute replace(pg_get_functiondef(v_fn::regprocedure), 'public.peki_scientific_document_errors(', 'public.peki_scientific_plan_errors(');
  end loop;
  execute replace(pg_get_functiondef(c_functions[4]::regprocedure),
    $a$    'opted_in', coalesce(a.granted and a.revoked_at is null and a.opted_in_at is not null, false))$a$,
    $b$    'opted_in', coalesce(a.granted and a.revoked_at is null and a.opted_in_at is not null, false),
    'personal_plan', coalesce(a.granted and a.revoked_at is null and a.personal_plan_at >= a.granted_at, false))$b$);

  foreach v_fn in array c_functions[5:7] loop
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
