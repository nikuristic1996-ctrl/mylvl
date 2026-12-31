-- PREPARED – NOT APPLIED TO PRODUCTION. The version in the file name is provisional (supabase/production-migrations.json, "pending").
-- Apply only after explicit approval, as a single migration, BEFORE the Edge Function and the frontend that know `feedback.quality`.
--
-- Why: the optional answer after a quality session (`feedback.quality`) is refused today in two places:
--   1. public.peki_complete_linked_workout        (20261129120000_peki_coach_state.sql; it also drops unknown fields)
--   2. public.peki_scientific_document_errors     (20261220184835_peki_scientific_server_9_5d5.sql, 'workout_feedback')
-- Effect: both accept exactly the shape of qualityAnswerOk (shared/domain/peki/scientific/qualityEvidence.ts), and only, like
-- planDocument.ts, for a quality session of a development plan. Everything else is refused as before, legacy plans included.
-- Feedback without `quality` behaves as before. No row, grant, policy, EXP or plan is changed. Nothing is activated: the
-- document check still refuses the templates of stage 4 (W25 and above), so no development plan can be stored.
--
-- Guard: the file accepts exactly two states of the three functions, compared as a whole. `pg_get_functiondef` is the canonical
-- text PostgreSQL itself gives for a function: name, arguments, result, language, volatility, security mode, search_path and
-- the unchanged body with its comments. Its SHA-256 must be one of the values below. Nothing is searched for or normalised, so
-- text in a comment, a changed line, a changed header or a part of the change is never taken for a finished migration.
--   original: both functions as in production, peki_quality_answer_ok does not exist  -> migrate, then check the result
--   migrated: all three exactly as this file leaves them                              -> nothing to do
--   anything else, also a mixture of the two                                          -> stop, nothing is changed
-- Everything is one statement and therefore atomic, even when a tool runs the file without a transaction.
-- To see the value of a function: select encode(sha256(convert_to(pg_get_functiondef('<signature>'::regprocedure), 'UTF8')), 'hex');
-- Rollback: run the original definitions of both functions again, then drop function public.peki_quality_answer_ok(jsonb).
-- Answers saved in the meantime must be removed from the plans first, otherwise their next change is refused.
do $patch$
declare
  c_complete constant text := 'public.peki_complete_linked_workout(uuid,text,jsonb)';
  c_document constant text := 'public.peki_scientific_document_errors(jsonb,date)';
  c_answer constant text := 'public.peki_quality_answer_ok(jsonb)';
  c_original constant text[] := array[
    '5df690e71796fdf5f64bc0e2d1d338b4a58902154b21c01844e70a47bdb83ac2',
    '5f1a429610ac851046d07f9f09ccf92e243abed93a6b119ef8cffb5288293142',
    'missing'];
  c_migrated constant text[] := array[
    'aa48ab89755d7d0f46bbc5149bba620595195dac6eb3d05094a301949e3e6c7c',
    '6af7d9c548cbd60a4ba560004e23ac1c0d3e8573fd3c3f940ee538368f4e3d1e',
    'c657c4f54323d4719d6bc340a2d5eefc7809627666c601fb9e39fdde40132827'];
  -- The state of the three functions, in this order.
  c_state constant text := $q$select array_agg(coalesce(encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(f)), 'UTF8')), 'hex'), 'missing') order by n)
    from unnest($1) with ordinality as x(f, n)$q$;
  v_state text[];
  v_step record;
begin
  execute c_state into v_state using array[c_complete, c_document, c_answer];
  if v_state = c_migrated then
    return;
  end if;
  if v_state is distinct from c_original then
    raise exception 'unexpected function definitions, nothing was changed (complete_linked_workout, document_errors, quality_answer_ok): %', v_state using errcode = '55000';
  end if;

  execute $create$
create function public.peki_quality_answer_ok(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $fn$
begin
  if p is null or jsonb_typeof(p) <> 'object' or exists (select 1 from jsonb_object_keys(p) k where k not in ('done','reps','each','pace'))
     or coalesce(jsonb_typeof(p->'done'), '') <> 'string' or p->>'done' not in ('planned','different','none') then
    return false;
  end if;
  if p->>'done' <> 'different' then
    return not (p ?| array['reps','each','pace']);
  end if;
  -- Nested on purpose: a value is only cast once it is known to be a number.
  if p ? 'reps' then
    if jsonb_typeof(p->'reps') <> 'number' then return false; end if;
    if (p->>'reps')::numeric not between 1 and 40 or (p->>'reps')::numeric <> trunc((p->>'reps')::numeric) then return false; end if;
  end if;
  if p ? 'each' then
    if jsonb_typeof(p->'each') <> 'number' then return false; end if;
    if (p->>'each')::numeric not between 10 and 10000 or (p->>'each')::numeric <> trunc((p->>'each')::numeric) then return false; end if;
  end if;
  return not (p ? 'pace') or (jsonb_typeof(p->'pace') = 'string' and p->>'pace' in ('slower','planned','faster'));
end;
$fn$
$create$;
  alter function public.peki_quality_answer_ok(jsonb) owner to postgres;
  revoke all on function public.peki_quality_answer_ok(jsonb) from public, anon, authenticated, service_role;

  for v_step in
    select * from (values
      (1, 'public.peki_complete_linked_workout(uuid,text,jsonb)'::regprocedure,
        $a$(p_feedback - array['rpe','recovery','pain']::text[]) is distinct from '{}'::jsonb$a$,
        $b$(p_feedback - array['rpe','recovery','pain','quality']::text[]) is distinct from '{}'::jsonb
     or (p_feedback ? 'quality' and not public.peki_quality_answer_ok(p_feedback->'quality'))$b$),
      (2, 'public.peki_complete_linked_workout(uuid,text,jsonb)'::regprocedure,
        $a$    'savedAt', clock_timestamp()
  );$a$,
        $b$    'savedAt', clock_timestamp()
  ) || case when p_feedback ? 'quality' then jsonb_build_object('quality', p_feedback->'quality') else '{}'::jsonb end;$b$),
      -- Only a quality session of a development plan can carry the answer (v_weeks holds the one matching workout here).
      (3, 'public.peki_complete_linked_workout(uuid,text,jsonb)'::regprocedure,
        $a$no longer planned' using errcode = '23514';
  end if;$a$,
        $b$no longer planned' using errcode = '23514';
  end if;
  if p_feedback ? 'quality' and (jsonb_typeof(v_state #> '{plan,scientific,development}') is distinct from 'object' or not exists (
       select 1 from jsonb_array_elements(v_weeks) as w(value)
         cross join lateral jsonb_array_elements(case when jsonb_typeof(w.value->'workouts') = 'array' then w.value->'workouts' else '[]'::jsonb end) as x(value)
        where x.value->>'id' = p_workout_id and x.value->>'status' = 'planned'
          and coalesce(x.value #>> '{scientific,qualityWorkSeconds}', '') ~ '^[1-9][0-9]*$')) then
    raise exception 'feedback contains unsupported or invalid fields' using errcode = '22023';
  end if;$b$),
      (4, 'public.peki_scientific_document_errors(jsonb,date)'::regprocedure,
        $a$k not in ('rpe', 'recovery', 'pain', 'note', 'savedAt'))$a$,
        $b$k not in ('rpe', 'recovery', 'pain', 'note', 'savedAt', 'quality'))
           or (v_w->'feedback' ? 'quality' and (jsonb_typeof(v_sci->'development') is distinct from 'object'
             or coalesce(v_w #>> '{scientific,qualityWorkSeconds}', '') !~ '^[1-9][0-9]*$'
             or not public.peki_quality_answer_ok(v_w->'feedback'->'quality')))$b$)
    ) as s(n, fn, before_text, after_text) order by n
  loop
    execute replace(pg_get_functiondef(v_step.fn), v_step.before_text, v_step.after_text);
  end loop;

  execute c_state into v_state using array[c_complete, c_document, c_answer];
  if v_state is distinct from c_migrated then
    raise exception 'unexpected result, nothing was changed (complete_linked_workout, document_errors, quality_answer_ok): %', v_state using errcode = '55000';
  end if;
end;
$patch$;
