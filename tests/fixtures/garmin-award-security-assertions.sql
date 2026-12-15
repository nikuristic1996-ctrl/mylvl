-- Disposable integration assertions for Phase 6.10.4.6.
do $$
declare
  v_privilege text;
  v_role text;
  v_proc regprocedure;
begin
  if not (select relrowsecurity from pg_class where oid='public.garmin_activity_award_ledger'::regclass) then
    raise exception 'Garmin award ledger RLS must be enabled';
  end if;
  foreach v_role in array array['anon','authenticated','service_role'] loop
    foreach v_privilege in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] loop
      if has_table_privilege(v_role,'public.garmin_activity_award_ledger',v_privilege) then
        raise exception 'Unexpected effective % privilege for % on Garmin ledger',v_privilege,v_role;
      end if;
    end loop;
    if current_setting('server_version_num')::integer >= 170000
       and has_table_privilege(v_role,'public.garmin_activity_award_ledger','MAINTAIN') then
      raise exception 'Unexpected effective MAINTAIN privilege for % on Garmin ledger',v_role;
    end if;
  end loop;
  if exists (
    select 1 from pg_class c, lateral aclexplode(coalesce(c.relacl, acldefault('r',c.relowner))) acl
    where c.oid='public.garmin_activity_award_ledger'::regclass
      and acl.grantee=0
  ) then raise exception 'PUBLIC must have no Garmin ledger table privileges'; end if;

  if (not has_table_privilege((select pg_catalog.pg_get_userbyid(proowner) from pg_catalog.pg_proc where oid='public.preview_garmin_activity_awards(uuid)'::regprocedure),
      'public.activities','SELECT')
      or not has_table_privilege((select pg_catalog.pg_get_userbyid(proowner) from pg_catalog.pg_proc where oid=coalesce(to_regprocedure('public.reserve_garmin_activity_award(uuid,text,text)'),
        to_regprocedure('public.reserve_garmin_activity_award(uuid,text)'))),
      'public.activities','INSERT')) then
    raise exception 'SECURITY DEFINER owner lacks required activity access';
  end if;

  if not has_table_privilege(
    (select proowner from pg_proc where oid='public.activate_garmin_auto_awards(uuid)'::regprocedure),
    'public.garmin_sync_state','UPDATE') then
    raise exception 'Activation RPC owner lacks Garmin sync state update access';
  end if;
  if (select column_default from information_schema.columns
      where table_schema='public' and table_name='garmin_sync_state'
        and column_name='automatic_exp_awards_activated_at') is not null then
    raise exception 'Automatic award activation boundary must default to disabled (NULL)';
  end if;

  foreach v_proc in array array[
    'public.preview_garmin_activity_awards(uuid)'::regprocedure,
    -- Phase 9.4c.2 adds an award-mode argument; the assertions hold for both signatures.
    coalesce(to_regprocedure('public.reserve_garmin_activity_award(uuid,text,text)'),
      to_regprocedure('public.reserve_garmin_activity_award(uuid,text)')),
    'public.activate_garmin_auto_awards(uuid)'::regprocedure
  ] loop
    if not (select prosecdef from pg_proc where oid=v_proc) then raise exception 'Garmin award RPC must be SECURITY DEFINER'; end if;
    if not exists(select 1 from pg_proc p, unnest(p.proconfig) cfg where p.oid=v_proc and cfg='search_path=""') then
      raise exception 'Garmin award RPC must pin search_path';
    end if;
    if has_function_privilege('anon',v_proc,'EXECUTE')
       or has_function_privilege('authenticated',v_proc,'EXECUTE') then
      raise exception 'A client role can execute a private Garmin award RPC';
    end if;
    if not has_table_privilege((select proowner from pg_proc where oid=v_proc),'public.garmin_activity_award_ledger','SELECT') then
      raise exception 'SECURITY DEFINER owner must have ledger read access';
    end if;
    if not has_function_privilege('service_role',v_proc,'EXECUTE') then
      raise exception 'service_role cannot execute Garmin award RPC';
    end if;
    if exists(select 1 from pg_proc p, lateral aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) acl
      where p.oid=v_proc and acl.grantee=0 and acl.privilege_type='EXECUTE') then
      raise exception 'PUBLIC can execute a private Garmin award RPC';
    end if;
  end loop;
end $$;

