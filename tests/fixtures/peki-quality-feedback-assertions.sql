-- Checks supabase/migrations/20261231040000_peki_quality_feedback.sql on a disposable database (PostgreSQL 17) with the PEKI
-- schema as in production. Runs in the same session as the output of peki-scientific-sql-fixtures.mjs. Everything is rolled back.
\set ON_ERROR_STOP on
reset role;
begin;

-- 1) Every kind of answer gets the same verdict as in the app (qualityAnswerOk, computed by the fixtures script).
do $$
declare r record; n integer := 0;
begin
  for r in select answer, ok from sci_quality loop
    n := n + 1;
    if public.peki_quality_answer_ok(r.answer) is distinct from r.ok then raise exception 'answer % must be %', r.answer, r.ok; end if;
  end loop;
  if n < 30 then raise exception 'only % answers compared', n; end if;
end $$;

-- 2) Functions: owner, security mode, search_path and EXECUTE, effective and direct, against an explicit allowlist.
create temp table quality_fn(sig text, secdef boolean, exec_roles text[]) on commit drop;
insert into quality_fn values ('peki_quality_answer_ok(jsonb)', false, '{}'), ('peki_scientific_document_errors(jsonb,date)', false, '{}'), ('peki_complete_linked_workout(uuid,text,jsonb)', true, '{authenticated}');
-- Tables: all privileges of PostgreSQL 17 for the client roles. A table or privilege that is not listed is a violation.
create temp table quality_tables(tbl text, role text, privs text[]) on commit drop;
insert into quality_tables values ('peki_activity_links', 'authenticated', '{SELECT}'), ('peki_adaptation_events', 'authenticated', '{SELECT}'),
  ('peki_coach_state', 'authenticated', '{INSERT,SELECT,UPDATE}'), ('peki_race_forecast_snapshots', 'authenticated', '{INSERT,SELECT}');
create function pg_temp.quality_violation() returns text language plpgsql as $$
declare r record; v_oid oid; v_role text; v_priv text;
begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('peki_quality_answer_ok', 'peki_scientific_document_errors', 'peki_complete_linked_workout')) <> 3 then return 'missing or additional overload'; end if;
  for r in select * from quality_fn loop
    v_oid := ('public.' || r.sig)::regprocedure;
    if not exists (select 1 from pg_proc where oid = v_oid and pg_get_userbyid(proowner) = 'postgres' and prosecdef = r.secdef and proconfig = array['search_path=""']) then return 'owner, security mode or search_path of ' || r.sig; end if;
    foreach v_role in array array['public', 'anon', 'authenticated', 'service_role'] loop
      if has_function_privilege(v_role, v_oid, 'EXECUTE') is distinct from (v_role = any (r.exec_roles)) then return v_role || ' EXECUTE on ' || r.sig; end if;
    end loop;
    if exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.oid = v_oid and a.grantee <> p.proowner
                and (a.grantee = 0 or a.is_grantable or not pg_get_userbyid(a.grantee) = any (r.exec_roles))) then return 'direct ACL entry on ' || r.sig; end if;
  end loop;
  for r in select c.oid, c.relname::text as tbl, c.relrowsecurity as rls from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname like 'peki\_%' loop
    if not r.rls then return 'RLS is off on ' || r.tbl; end if;
    foreach v_role in array array['public', 'anon', 'authenticated'] loop
      foreach v_priv in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'] loop
        if has_table_privilege(v_role, r.oid, v_priv) is distinct from exists (select 1 from quality_tables q where q.tbl = r.tbl and q.role = v_role and v_priv = any (q.privs)) then
          return format('%s %s on %s', v_role, v_priv, r.tbl);
        end if;
      end loop;
    end loop;
    if exists (select 1 from pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a where c.oid = r.oid and a.grantee = 0) then return 'PUBLIC has a direct grant on ' || r.tbl; end if;
  end loop;
  return null;
end $$;
create function pg_temp.quality_probe(p_expected text) returns void language plpgsql as $$
begin
  if pg_temp.quality_violation() is distinct from p_expected then raise exception 'expected violation "%", got "%"', p_expected, pg_temp.quality_violation(); end if;
end $$;
select pg_temp.quality_probe(null);
-- Wrong states must be found, also when a privilege is only inherited. Each one is undone.
create role peki_quality_probe nologin;
grant execute on function public.peki_quality_answer_ok(jsonb) to public;            select pg_temp.quality_probe('public EXECUTE on peki_quality_answer_ok(jsonb)');
revoke execute on function public.peki_quality_answer_ok(jsonb) from public;
grant execute on function public.peki_complete_linked_workout(uuid,text,jsonb) to anon; select pg_temp.quality_probe('anon EXECUTE on peki_complete_linked_workout(uuid,text,jsonb)');
revoke execute on function public.peki_complete_linked_workout(uuid,text,jsonb) from anon;
grant peki_quality_probe to authenticated; grant execute on function public.peki_quality_answer_ok(jsonb) to peki_quality_probe;
select pg_temp.quality_probe('authenticated EXECUTE on peki_quality_answer_ok(jsonb)');
revoke execute on function public.peki_quality_answer_ok(jsonb) from peki_quality_probe;
grant maintain on public.peki_coach_state to peki_quality_probe;                      select pg_temp.quality_probe('authenticated MAINTAIN on peki_coach_state');
revoke maintain on public.peki_coach_state from peki_quality_probe;
alter function public.peki_complete_linked_workout(uuid,text,jsonb) security invoker; select pg_temp.quality_probe('owner, security mode or search_path of peki_complete_linked_workout(uuid,text,jsonb)');
alter function public.peki_complete_linked_workout(uuid,text,jsonb) security definer;
alter function public.peki_quality_answer_ok(jsonb) reset search_path;                select pg_temp.quality_probe('owner, security mode or search_path of peki_quality_answer_ok(jsonb)');
alter function public.peki_quality_answer_ok(jsonb) set search_path = '';
select pg_temp.quality_probe(null);

-- 3) Document check. No development plan can be stored today (stage 4 templates are refused), so a valid plan of the fixtures
-- gets the development marker and keeps its own templates.
create temp table quality_case on commit drop as
  select jsonb_set(p.doc, '{plan,scientific,development}', '{}') as state, d.day as today, array['plan','weeks',(w.n - 1)::text,'workouts',(x.n - 1)::text] as path, x.v->>'id' as id,
         (select e.v->>'id' from jsonb_array_elements(p.doc #> '{plan,weeks}') f(v), jsonb_array_elements(f.v->'workouts') e(v) where e.v->>'status' = 'planned' and e.v->>'kind' <> 'race' and (e.v #>> '{scientific,qualityWorkSeconds}')::int = 0 limit 1) as easy
    from (select doc from sci_fx where name = 'plan_a') p, sci_today d, jsonb_array_elements(p.doc #> '{plan,weeks}') with ordinality w(v, n), jsonb_array_elements(w.v->'workouts') with ordinality x(v, n)
   where x.v->>'status' = 'planned' and x.v->>'kind' <> 'race' and (x.v #>> '{scientific,qualityWorkSeconds}')::int > 0 limit 1;
do $$
declare c record; s jsonb; f constant jsonb := '{"rpe":5,"recovery":"normal","pain":"none","savedAt":"2026-01-01T00:00:00Z"}'; r record; v text;
begin
  select * into strict c from quality_case;
  s := jsonb_set(jsonb_set(c.state, c.path || array['status'], '"completed"'), c.path || array['feedback'], f);
  if public.peki_scientific_document_errors(c.state, c.today) is not null or public.peki_scientific_document_errors(s, c.today) is not null then raise exception 'plan without an answer'; end if;
  for r in select answer, ok from sci_quality loop
    v := public.peki_scientific_document_errors(jsonb_set(s, c.path || array['feedback','quality'], r.answer), c.today);
    if v is distinct from (case when r.ok then null else 'workout_feedback' end) then raise exception 'document with answer %: %', r.answer, v; end if;
  end loop;
  s := jsonb_set(s, c.path || array['feedback','quality'], '{"done":"different","reps":5}');
  if public.peki_scientific_document_errors(s #- '{plan,scientific,development}', c.today) is distinct from 'workout_feedback' then raise exception 'answer in a plan that is no development plan'; end if;
  if public.peki_scientific_document_errors(jsonb_set(s, c.path || array['feedback','other'], '1'), c.today) is distinct from 'workout_feedback' then raise exception 'unknown field'; end if;
  -- The lock of stage 4 in this check is untouched.
  if public.peki_scientific_document_errors(jsonb_set(s, c.path || array['scientific','templateId'], '"W26"'), c.today) is distinct from 'workout_template' then raise exception 'a stage 4 template was accepted'; end if;
end $$;

-- 4) Completion as a signed-in user, with all guards of the table in place: development plan (1), legacy plan (2), another user (3).
insert into auth.users(id) select ('f100000' || n || '-0000-4000-8000-000000000001')::uuid from generate_series(1, 3) n;
insert into public.activities(id, user_id, activity_type, validation_status)
  select ('f100000' || n || '-0000-4000-8000-0000000000a' || k)::uuid, ('f100000' || n || '-0000-4000-8000-000000000001')::uuid, 'running', 'user_confirmed' from generate_series(1, 3) n, generate_series(1, 2) k;
alter table public.peki_coach_state disable trigger user;
insert into public.peki_coach_state(user_id, state) select 'f1000001-0000-4000-8000-000000000001', state from quality_case;
insert into public.peki_coach_state(user_id, state) select ('f100000' || n || '-0000-4000-8000-000000000001')::uuid, (select doc from sci_fx where name = 'legacy_replace') from generate_series(2, 3) n;
alter table public.peki_coach_state enable trigger user;
create function pg_temp.quality_run(p_user integer, p_activity uuid, p_workout text, p_feedback jsonb) returns jsonb language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', 'f100000' || p_user || '-0000-4000-8000-000000000001', true), set_config('request.jwt.claims', format('{"sub":"f100000%s-0000-4000-8000-000000000001","role":"authenticated"}', p_user), true);
  return public.peki_complete_linked_workout(p_activity, p_workout, p_feedback);
end $$;
create function pg_temp.quality_refused(p_state text, p_user integer, p_activity uuid, p_workout text, p_feedback jsonb) returns void language plpgsql as $$
begin
  begin perform pg_temp.quality_run(p_user, p_activity, p_workout, p_feedback);
  exception when others then
    if sqlstate <> p_state then raise exception 'expected %, got % (%)', p_state, sqlstate, sqlerrm; end if; return;
  end;
  raise exception 'accepted: %', p_feedback;
end $$;
grant select on quality_case, sci_quality, sci_fx to authenticated;
set local role authenticated;
do $$
declare c record; r record; v jsonb; v_old jsonb; f constant jsonb := '{"rpe":5,"recovery":"normal","pain":"none"}'; a1 constant uuid := 'f1000001-0000-4000-8000-0000000000a1'; a2 constant uuid := 'f1000001-0000-4000-8000-0000000000a2'; w text;
begin
  select * into strict c from quality_case;
  for r in select answer from sci_quality where not ok loop perform pg_temp.quality_refused('22023', 1, a1, c.id, f || jsonb_build_object('quality', r.answer)); end loop;
  perform pg_temp.quality_refused('22023', 1, a1, c.id, f || '{"extra":1}');
  perform pg_temp.quality_refused('22023', 1, a1, c.id, '{"quality":{"done":"planned"}}');
  perform pg_temp.quality_refused('22023', 1, a1, c.easy, f || '{"quality":{"done":"planned"}}');
  -- Another user's run or session is out of reach, with or without an answer.
  perform pg_temp.quality_refused('42501', 3, a1, c.id, f || '{"quality":{"done":"planned"}}');
  perform pg_temp.quality_refused('23514', 3, 'f1000003-0000-4000-8000-0000000000a1', c.id, f);
  if exists (select 1 from public.peki_coach_state where user_id <> auth.uid()) then raise exception 'RLS shows another user'; end if;
  -- Saved exactly as given; nothing else in the plan changes.
  v := pg_temp.quality_run(1, a1, c.id, f || '{"quality":{"done":"different","reps":8,"each":400,"pace":"planned"}}');
  if v #> (c.path || array['feedback','quality']) is distinct from '{"done":"different","reps":8,"each":400,"pace":"planned"}'::jsonb or (select state from public.peki_coach_state) is distinct from v then raise exception 'the answer was not saved'; end if;
  if jsonb_set(v, c.path, c.state #> c.path) is distinct from c.state then raise exception 'something else in the plan changed'; end if;
  v := pg_temp.quality_run(1, a2, c.easy, f);
  if not exists (select 1 from jsonb_array_elements(v #> '{plan,weeks}') p(o), jsonb_array_elements(p.o->'workouts') x(o) where x.o->>'id' = c.easy and x.o->>'status' = 'completed' and not (x.o->'feedback') ? 'quality') then raise exception 'feedback without an answer'; end if;
  -- Legacy plan: the answer is refused, the existing feedback works and has the same fields as before.
  select doc into v_old from sci_fx where name = 'legacy_replace';
  select x.o->>'id' into w from jsonb_array_elements(v_old #> '{plan,weeks}') p(o), jsonb_array_elements(p.o->'workouts') x(o) where x.o->>'status' = 'planned' limit 1;
  perform pg_temp.quality_refused('22023', 2, 'f1000002-0000-4000-8000-0000000000a1', w, f || '{"quality":{"done":"planned"}}');
  v := pg_temp.quality_run(2, 'f1000002-0000-4000-8000-0000000000a1', w, f);
  if (select array_agg(k order by k) from jsonb_array_elements(v #> '{plan,weeks}') p(o), jsonb_array_elements(p.o->'workouts') x(o), jsonb_object_keys(x.o->'feedback') k where x.o->>'id' = w) is distinct from array['pain','recovery','rpe','savedAt'] then raise exception 'legacy feedback changed'; end if;
end $$;
reset role;
rollback;
select 'peki quality feedback assertions passed' as result;
