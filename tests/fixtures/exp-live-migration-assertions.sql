-- Disposable PostgreSQL 17 and Supabase stacks. Run before the first evidence booking.
do $check$
declare
  evidence oid := 'public.screenshot_evidence'::regclass;
  principal text;
  privilege text;
  fn regprocedure;
  helper regprocedure := 'public.reserve_before_evidence(uuid,uuid,jsonb)'::regprocedure;
begin
  if not exists (select from pg_class where oid=evidence and relowner='postgres'::regrole and relrowsecurity)
     or exists (select from pg_policy where polrelid=evidence)
     or exists (select from pg_class c, lateral aclexplode(c.relacl) a where c.oid=evidence and a.grantee=0)
     or exists (select from public.screenshot_evidence) then
    raise exception 'Unexpected evidence ownership, policy, PUBLIC access or prior booking';
  end if;
  foreach principal in array array['anon','authenticated','service_role'] loop
    foreach privilege in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'] loop
      if has_table_privilege(principal,evidence,privilege) then
        raise exception 'Unexpected % for % on evidence', privilege, principal;
      end if;
    end loop;
  end loop;
  foreach fn in array array[helper,'public.reserve_screenshot_activity_award(uuid,uuid,jsonb)'::regprocedure,
                            'public.book_screenshot_v2(uuid,jsonb,jsonb)'::regprocedure] loop
    if not exists (select from pg_proc where oid=fn and proowner='postgres'::regrole and prosecdef
                   and 'search_path=""'=any(proconfig))
       or exists (select from pg_proc p, lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
                  where p.oid=fn and a.grantee=0) then
      raise exception 'Unexpected owner, SECURITY DEFINER, search path or PUBLIC grant on %', fn;
    end if;
    foreach principal in array array['anon','authenticated','service_role'] loop
      if has_function_privilege(principal,fn,'EXECUTE') is distinct from (principal='service_role' and fn<>helper) then
        raise exception 'Unexpected EXECUTE on % for %', fn, principal;
      end if;
    end loop;
  end loop;
end;
$check$;
