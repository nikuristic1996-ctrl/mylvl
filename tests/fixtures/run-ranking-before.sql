-- Synthetic disposable database only. State before the run-ranking migration, compared by run-ranking-assertions.sql.
create temp table rights_before as
  select r.role, c.oid::regclass::text || '.' || a.attname as object, p.privilege
  from (values ('anon'), ('authenticated'), ('service_role')) r(role)
  cross join pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p(privilege)
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_column_privilege(r.role, c.oid, a.attnum, p.privilege)
  union all
  select r.role, c.oid::regclass::text, p.privilege
  from (values ('anon'), ('authenticated'), ('service_role')) r(role) cross join pg_class c
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) p(privilege)
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege(r.role, c.oid, p.privilege);
create temp table policies_before as select * from pg_policies where schemaname = 'public';
create temp table functions_before as select oid, proacl::text, md5(prosrc) as source from pg_proc where pronamespace = 'public'::regnamespace;
