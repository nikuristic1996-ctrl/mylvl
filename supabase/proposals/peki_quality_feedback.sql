-- PROPOSAL ONLY – NOT A MIGRATION, NOT APPLIED. Lives outside supabase/migrations on purpose.
-- Apply only after explicit user approval and before the code that sends `feedback.quality` is used (PR 101); then copy it to
-- supabase/migrations/<timestamp>_peki_quality_feedback.sql and record it in supabase/production-migrations.json.
--
-- Why: the optional answer after a quality session (`feedback.quality`) is refused today in two places:
--   1. public.peki_complete_linked_workout        (20261129120000_peki_coach_state.sql, field list; it also drops unknown fields)
--   2. public.peki_scientific_document_errors     (20261220184835_peki_scientific_server_9_5d5.sql, 'workout_feedback')
-- Effect: both accept exactly the shape of qualityAnswerOk (shared/domain/peki/scientific/qualityEvidence.ts), and nothing else.
-- Feedback without `quality` behaves as before. No row, grant, policy, EXP or plan is changed; no stage is activated.
--
-- The two functions are changed in place: only the named lines are replaced in the definition that is live. If a line is not
-- found exactly once, everything stops and nothing is changed. Running the file twice changes nothing.
-- Rollback: run the original definitions of both functions again, then drop function public.peki_quality_answer_ok(jsonb).
-- Answers saved in the meantime must be removed from the plans first, otherwise their next change is refused.
create or replace function public.peki_quality_answer_ok(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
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
$$;
revoke all on function public.peki_quality_answer_ok(jsonb) from public, anon, authenticated, service_role;

do $patch$
declare
  v_step record;
  v_code text;
begin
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
      (3, 'public.peki_scientific_document_errors(jsonb,date)'::regprocedure,
        $a$k not in ('rpe', 'recovery', 'pain', 'note', 'savedAt'))$a$,
        $b$k not in ('rpe', 'recovery', 'pain', 'note', 'savedAt', 'quality'))
           or (v_w->'feedback' ? 'quality' and not public.peki_quality_answer_ok(v_w->'feedback'->'quality'))$b$)
    ) as s(n, fn, before_text, after_text) order by n
  loop
    v_code := pg_get_functiondef(v_step.fn);
    continue when position(v_step.after_text in v_code) > 0;
    if (length(v_code) - length(replace(v_code, v_step.before_text, ''))) <> length(v_step.before_text) then
      raise exception 'step %: % does not have the expected definition', v_step.n, v_step.fn using errcode = '55000';
    end if;
    execute replace(v_code, v_step.before_text, v_step.after_text);
  end loop;
end;
$patch$;
