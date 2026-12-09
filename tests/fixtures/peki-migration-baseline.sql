create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
grant usage on schema auth to authenticated;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.activities(
 id uuid primary key,
 user_id uuid not null references auth.users(id),
 activity_type text not null,
 validation_status text not null
);

-- Match the production-like Supabase default ACL that caused broad direct grants.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO authenticated, anon, public;
