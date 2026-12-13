-- Phase 7.2d hotfix – APPLIED TO PRODUCTION on 2026-12-13 as migration version 20261213205420
-- (name `peki_save_conflict_not_retryable`, user-approved hotfix). This file carries the production
-- version, so `supabase migration list` shows it as applied. Do NOT apply it again by hand; it is
-- idempotent anyway (create or replace + restated grants), and production prosrc md5 equals this body.
--
-- Incident fix: peki_save_coach_state reported a stale save (compare-and-swap miss) with
-- SQLSTATE 40001 (serialization_failure). PostgREST runs requests through hasql-transaction,
-- which retries a transaction automatically when it fails with 40001. A stale save is not a
-- transient conflict – the expected document never matches again – so the request was retried
-- endlessly inside PostgREST: the client never got an answer and one pool connection stayed busy
-- for good (production 2026-12-13: two such requests since 2026-12-09/11, ~340 failed
-- transactions per second, ~94 million in total, every one rolled back – no data was changed).
--
-- Fix: the same check, message, rights and RLS; only the SQLSTATE changes to the project-specific,
-- non-retryable code 'MP409' (not in class 40, so neither Postgres nor PostgREST treat it as a
-- serialization failure; PostgREST answers HTTP 400 with code "MP409" and the same message).
-- The function body is otherwise byte-identical to 20261207120000_peki_automatic_adaptation.sql.
create or replace function public.peki_save_coach_state(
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
  v_state jsonb;
  v_updated_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_state is null or jsonb_typeof(p_state) is distinct from 'object'
     or p_state->>'schemaVersion' is distinct from '1' then
    raise exception 'invalid PEKI state document' using errcode = '22023';
  end if;

  if p_expected_state is null then
    insert into public.peki_coach_state(user_id, state)
    values (v_user_id, p_state)
    on conflict (user_id) do nothing
    returning state, updated_at into v_state, v_updated_at;
  else
    update public.peki_coach_state
       set state = p_state
     where user_id = v_user_id and state = p_expected_state
     returning state, updated_at into v_state, v_updated_at;
  end if;
  if not found then
    raise exception 'PEKI state changed on another device; reload before saving' using errcode = 'MP409';
  end if;
  return jsonb_build_object('state', v_state, 'updatedAt', v_updated_at);
end;
$$;
-- `create or replace` keeps the existing ACL; restated so the file is self-contained.
revoke all on function public.peki_save_coach_state(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.peki_save_coach_state(jsonb,jsonb) to authenticated;
