-- PROPOSAL, NOT APPLIED (docs/MOBILE_NATIVE.md, "Personal Preview"). Server-side write lock for single sign-in sessions.
--
-- The Personal Preview app locks its own session right after the sign-in, before any other request. From then on the
-- database answers this session as follows:
--   1. A writing request (POST, PATCH, PUT, DELETE, or a function that may write) gets HTTP 403, code preview_read_only.
--      Functions declared STABLE or IMMUTABLE only read (the Data API runs them read-only itself) and stay available.
--   2. Whatever else runs in a READ ONLY transaction: PostgreSQL itself refuses every insert, update and delete, also
--      inside SECURITY DEFINER functions. 1 is the clear answer, 2 the guarantee; neither relies on a list of names.
-- The lock belongs to the session named in the signed token. Refreshing the token or restarting the app keeps the
-- session; there is no unlock. Other sessions of the same account (the web app) are not affected; for them the check is
-- one lookup by primary key. If the lookup fails, the request fails.
-- Edge Functions write with the service role and never pass this check: see supabase/functions/_shared/previewLock.ts.
begin;

create table public.native_preview_sessions (
  session_id text primary key check (length(session_id) between 8 and 64),
  user_id uuid not null references auth.users(id) on delete cascade,
  locked_at timestamptz not null default now()
);
comment on table public.native_preview_sessions is 'Sign-in sessions that may only read. Rows outlive the session on purpose: an access token stays valid for up to an hour after sign-out.';
alter table public.native_preview_sessions enable row level security;
revoke all on public.native_preview_sessions from public, anon, authenticated, service_role;

-- Runs before every Data API request, with the role of the request. Must stay minimal: an error here stops the web app.
create function public.native_preview_guard() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_session text := coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'session_id';
  v_path text := coalesce(current_setting('request.path', true), '');
begin
  if v_session is null or not exists (select 1 from public.native_preview_sessions where session_id = v_session) then return; end if;
  perform set_config('transaction_read_only', 'on', true);
  if coalesce(current_setting('request.method', true), '') in ('GET', 'HEAD') or v_path = '/rpc/native_preview_lock' then return; end if;
  -- A function counts as reading only if every function of this name does.
  if v_path like '/rpc/%' and (select coalesce(bool_and(p.provolatile <> 'v'), false) from pg_catalog.pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = substr(v_path, 6)) then return; end if;
  raise sqlstate 'PGRST' using
    message = '{"code":"preview_read_only","message":"This session may only read. Nothing was saved.","details":null,"hint":null}',
    detail = '{"status":403,"headers":{}}';
end;
$$;
revoke all on function public.native_preview_guard() from public;
grant execute on function public.native_preview_guard() to anon, authenticated, service_role;

-- Locks the caller's own session. "readOnly" is what the database enforces in this very request: false on the first
-- call, true on every later one. The app opens the account only after it has seen true.
create function public.native_preview_lock() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_claims jsonb := coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
  v_session text := v_claims ->> 'session_id';
begin
  if v_session is null or v_claims ->> 'sub' is null then raise exception 'a signed-in session is required' using errcode = '42501'; end if;
  if not exists (select 1 from public.native_preview_sessions where session_id = v_session) then
    insert into public.native_preview_sessions(session_id, user_id) values (v_session, (v_claims ->> 'sub')::uuid) on conflict do nothing;
  end if;
  return jsonb_build_object('locked', true, 'readOnly', current_setting('transaction_read_only') = 'on');
end;
$$;
revoke all on function public.native_preview_lock() from public, anon, service_role;
grant execute on function public.native_preview_lock() to authenticated;

-- For Edge Functions.
create function public.native_preview_is_locked(p_session_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.native_preview_sessions where session_id = p_session_id);
$$;
revoke all on function public.native_preview_is_locked(text) from public, anon, authenticated;
grant execute on function public.native_preview_is_locked(text) to service_role;

-- The Data API knows one pre-request function; never replace an existing one silently.
do $$
begin
  if exists (select 1 from pg_catalog.pg_db_role_setting s join pg_catalog.pg_roles r on r.oid = s.setrole, unnest(s.setconfig) c
             where r.rolname = 'authenticator' and c like 'pgrst.db\_pre\_request=%' and c <> 'pgrst.db_pre_request=public.native_preview_guard') then
    raise exception 'another pgrst.db_pre_request is configured';
  end if;
end $$;
alter role authenticator set pgrst.db_pre_request = 'public.native_preview_guard';
notify pgrst, 'reload config';
commit;

-- Rollback, in this order (the setting first, otherwise every request fails):
--   alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';
--   drop function public.native_preview_guard(), public.native_preview_lock(), public.native_preview_is_locked(text);
--   drop table public.native_preview_sessions;
