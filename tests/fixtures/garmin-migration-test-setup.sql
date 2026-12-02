do $$
begin
  if not exists (select 1 from pg_roles where rolname='service_role') then
    create role service_role nologin bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname='authenticator') then
    create role authenticator nologin noinherit;
  end if;
  if to_regprocedure('auth.role()') is null then
    execute $fn$create function auth.role() returns text language sql stable as $body$
      select nullif(current_setting('request.jwt.claim.role', true), '')
    $body$
$fn$;
  end if;
end;
$$;
-- Model broad hosted default grants so migrations prove they explicitly revoke them.
alter default privileges in schema public grant all on tables to public, anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to public, anon, authenticated, service_role;
grant usage on schema auth to service_role;
-- Mirror Supabase PostgREST role switching: authenticator can SET ROLE to JWT roles.
grant anon, authenticated, service_role to authenticator with inherit false, set true;
alter role authenticator noinherit;
-- Match hosted Supabase service_role read access on pre-existing MYLVL tables for preservation assertions.
grant select on public.activities, public.experience_transactions to service_role;
create role garmin_privilege_parent nologin;
create table if not exists public.garmin_sync_race_results (sync_lock_token uuid);
