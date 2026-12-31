-- PROPOSAL, NOT APPLIED (docs/MOBILE_NATIVE.md, "Personal Preview"). Server-side write lock for single sign-in sessions.
--
-- The Personal Preview app locks its own session right after the sign-in, before any other request. From then on every
-- request of that session through the Data API runs in a READ ONLY transaction: PostgreSQL itself refuses every insert,
-- update and delete, also inside SECURITY DEFINER functions. There is no unlock. Other sessions of the same account
-- (the web app) are not affected; for them the check is one lookup by primary key.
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
declare v_session text := coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'session_id';
begin
  if v_session is not null and exists (select 1 from public.native_preview_sessions where session_id = v_session) then
    perform set_config('transaction_read_only', 'on', true);
  end if;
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
