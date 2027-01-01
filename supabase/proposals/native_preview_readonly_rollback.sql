-- PROPOSAL, NOT APPLIED. Takes the Personal Preview lock out of the Data API (docs/MOBILE_NATIVE.md, "Rollback").
-- Refuses while a token of a preview session may still be valid. Tables and functions stay on purpose: guarded Edge
-- Functions keep asking them and would otherwise refuse every write. Before the first preview it works at once.
begin;
do $$
declare v_control public.native_preview_control; v_until timestamptz;
begin
  select * into v_control from public.native_preview_control for update;
  if v_control.open is distinct from false then raise exception 'rollback blocked: run select public.native_preview_close() first' using errcode = '55000'; end if;
  if exists (select 1 from public.native_preview_sessions p join auth.sessions a on a.id::text = p.session_id) then
    raise exception 'rollback blocked: a preview session is still signed in, run select public.native_preview_close() again' using errcode = '55000';
  end if;
  select v_control.closed_at + make_interval(secs => max(token_seconds)) + interval '5 minutes' into v_until from public.native_preview_sessions;
  if v_until > clock_timestamp() then raise exception 'rollback blocked until %: tokens of preview sessions are still valid', v_until using errcode = '55000'; end if;
end $$;
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
commit;
-- To return: alter role authenticator set pgrst.db_pre_request = 'public.native_preview_guard'; notify pgrst, 'reload config';
