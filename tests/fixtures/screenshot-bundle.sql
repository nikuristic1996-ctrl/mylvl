do $$
declare
  fn regprocedure:='public.book_screenshot_bundle(uuid,jsonb,jsonb)'::regprocedure;
begin
  if has_function_privilege('anon',fn,'execute') or has_function_privilege('authenticated',fn,'execute')
    or not has_function_privilege('service_role',fn,'execute')
    or exists(select from pg_proc p cross join lateral aclexplode(p.proacl) a where p.oid=fn and a.grantee=0)
    or not exists(select from pg_proc where oid=fn and prosecdef and 'search_path=""'=any(proconfig)
      and proowner=(select proowner from pg_proc where oid='public.book_screenshot_v2(uuid,jsonb,jsonb)'::regprocedure))
    then raise exception 'Unsafe bundle RPC'; end if;
end;
$$;
