-- psql -v user=<seeded account to delete> -v other=<seeded account that must stay>. Disposable databases only.
select set_config('native.user', :'user', false), set_config('native.other', :'other', false) \g /dev/null
begin;
create function pg_temp.rows_of(p_user uuid) returns table(t text, n bigint) language plpgsql as $$
declare r record;
begin
  -- Every table with a user id, so a table added later cannot be forgotten.
  for r in select c.relname, a.attname from pg_class c join pg_attribute a on a.attrelid = c.oid
           where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and (a.attname = 'user_id' or (c.relname = 'profiles' and a.attname = 'id')) loop
    t := r.relname;
    execute format('select count(*) from public.%I where %I = $1', r.relname, r.attname) into n using p_user;
    return next;
  end loop;
end $$;
do $$
declare v_user uuid := current_setting('native.user')::uuid; v_other uuid := current_setting('native.other')::uuid; v_text text; v_before jsonb; v_log bigint;
begin
  select string_agg(t, ', ') into v_text from pg_temp.rows_of(v_user) where n = 0 and t <> 'native_preview_sessions';
  if v_text is not null then raise exception 'the synthetic account has no rows in: %', v_text; end if;
  select jsonb_object_agg(t, n) into v_before from pg_temp.rows_of(v_other);
  select count(*) into v_log from public.peki_scientific_access_log;
  delete from auth.users where id = v_user;
  select string_agg(t || '=' || n, ', ') into v_text from pg_temp.rows_of(v_user) where n > 0;
  if v_text is not null then raise exception 'rows left after the deletion: %', v_text; end if;
  if v_before is distinct from (select jsonb_object_agg(t, n) from pg_temp.rows_of(v_other)) then raise exception 'another account was changed'; end if;
  if v_log <> (select count(*) from public.peki_scientific_access_log) then raise exception 'the approval log lost an entry'; end if;
  raise notice 'account deletion: % tables empty, other account unchanged', (select count(*) from pg_temp.rows_of(v_user));
end $$;
rollback;
