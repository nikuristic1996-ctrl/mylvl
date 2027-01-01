-- PREPARED – NOT APPLIED TO PRODUCTION. The version in the file name is provisional (supabase/production-migrations.json, "pending").
-- Apply only after explicit approval with the Supabase MCP tool `apply_migration` (name native_preview_readonly, this unchanged
-- file), never with `supabase db push`, and BEFORE the Edge Functions with the preview guard. Order: docs/MOBILE_NATIVE.md.
-- Changes no existing row, table, policy or function; the preview itself stays closed.
--
-- Server-side write lock for single sign-in sessions ("Personal Preview").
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
-- Edge Functions write with the service role, so they check the session themselves (supabase/functions/_shared/
-- previewLock.ts). The database does not take that on trust: while a locked session can still be used, it refuses every
-- write of the service role that does not name this guard version. An older or unguarded function can therefore not
-- write for anybody until the preview is closed – also after a half-finished deployment or an unplanned rollback.
-- The preview starts CLOSED. Operator only (SQL editor, no API role may call them):
--   select public.native_preview_open();    after native/tools/preview-protection.mjs has confirmed all functions
--   select public.native_preview_close();   first step of every rollback: no new locks, all preview sessions signed out

create table public.native_preview_control (
  only_row boolean primary key default true check (only_row),
  open boolean not null default false,
  closed_at timestamptz not null default now()
);
insert into public.native_preview_control default values;
alter table public.native_preview_control enable row level security;
revoke all on public.native_preview_control from public, anon, authenticated, service_role;

create table public.native_preview_sessions (
  session_id text primary key check (length(session_id) between 8 and 64),
  user_id uuid not null references auth.users(id) on delete cascade,
  locked_at timestamptz not null default now(),
  token_seconds integer not null check (token_seconds > 0) -- lifetime of its access tokens, for the rollback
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
  v_locked boolean := v_session is not null and exists (select 1 from public.native_preview_sessions where session_id = v_session);
begin
  perform set_config('mylvl.preview_guard', '1', true); -- native_preview_status(): this check really ran
  if v_locked then perform set_config('transaction_read_only', 'on', true);
  elsif current_setting('role', true) is distinct from 'service_role'
    or coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-mylvl-preview-guard' = '1'
    or not exists (select 1 from public.native_preview_sessions p join auth.sessions a on a.id::text = p.session_id) then return;
  end if;
  if coalesce(current_setting('request.method', true), '') in ('GET', 'HEAD') or (v_locked and v_path = '/rpc/native_preview_lock') then return; end if;
  -- A function counts as reading only if every function of this name does.
  if v_path like '/rpc/%' and (select coalesce(bool_and(p.provolatile <> 'v'), false) from pg_catalog.pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = substr(v_path, 6)) then return; end if;
  if not v_locked then
    raise sqlstate 'PGRST' using
      message = '{"code":"preview_guard_missing","message":"A Personal Preview is active and this server function has no compatible write lock. Nothing was saved.","details":null,"hint":null}',
      detail = '{"status":503,"headers":{}}';
  end if;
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
    -- The row lock makes native_preview_close() wait for this session, so it is signed out as well.
    if not coalesce((select open from public.native_preview_control for share), false) then raise exception 'the preview is closed' using errcode = '55000'; end if;
    insert into public.native_preview_sessions(session_id, user_id, token_seconds)
      values (v_session, (v_claims ->> 'sub')::uuid, (v_claims ->> 'exp')::integer - (v_claims ->> 'iat')::integer) on conflict do nothing;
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

-- What is really active, for deployment and release checks (public, no account data). "guarded" is true only if the
-- check above ran in this very request, not merely because it is installed.
-- "booking" is the way award-activity has to book, read from what is installed at this moment: 1 = reserve_screenshot_
-- activity_award alone, 2 = book_screenshot_v2 with the session of the caller (pull request 107), null = anything else,
-- also a half-installed version 2. The same number is read from the code of the function: functions/_shared/awardBooking.js.
create function public.native_preview_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version', 1, 'guarded', current_setting('mylvl.preview_guard', true) is not distinct from '1',
    'open', coalesce((select open from public.native_preview_control), false),
    'booking', case
      when to_regclass('public.screenshot_evidence') is null and not exists (select 1 from pg_catalog.pg_proc
          where pronamespace = 'public'::regnamespace and (proname like 'book\_screenshot%' or proname = 'reserve_before_evidence'))
        then case when has_function_privilege('service_role', to_regprocedure('public.reserve_screenshot_activity_award(uuid,uuid,jsonb)'), 'execute') then 1 end
      when to_regclass('public.screenshot_evidence') is not null and to_regprocedure('public.reserve_before_evidence(uuid,uuid,jsonb)') is not null
          and has_function_privilege('service_role', to_regprocedure('public.reserve_screenshot_activity_award(uuid,uuid,jsonb)'), 'execute')
          and has_function_privilege('service_role', to_regprocedure('public.book_screenshot_v2(uuid,jsonb,jsonb)'), 'execute')
          and (select count(*) from pg_catalog.pg_proc where pronamespace = 'public'::regnamespace and proname like 'book\_screenshot%') = 1
        then 2 end);
$$;
revoke all on function public.native_preview_status() from public;
grant execute on function public.native_preview_status() to anon, authenticated, service_role;

create function public.native_preview_open() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_db_role_setting s join pg_catalog.pg_roles r on r.oid = s.setrole, unnest(s.setconfig) c
                 where r.rolname = 'authenticator' and c = 'pgrst.db_pre_request=public.native_preview_guard') then
    raise exception 'the write lock is not active' using errcode = '55000';
  end if;
  update public.native_preview_control set open = true where only_row;
end;
$$;

-- Returns the number of sessions signed out. Without its session a token is refused by the auth server, which every Edge
-- Function asks, old or new, and it cannot be refreshed. The Data API accepts it until it expires: the lock stays.
create function public.native_preview_close() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_count integer;
begin
  update public.native_preview_control set open = false, closed_at = clock_timestamp() where only_row; -- waits for running locks
  delete from auth.sessions where id::text in (select session_id from public.native_preview_sessions);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.native_preview_open(), public.native_preview_close() from public, anon, authenticated, service_role;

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

-- Rollback: supabase/proposals/native_preview_readonly_rollback.sql (refuses while a preview session could still write).
