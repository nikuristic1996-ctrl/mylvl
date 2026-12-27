// Applies the prepared health migration the way the rollout does (tests/tools/peki-release-migration-sql.mjs), on a
// disposable database with the recorded production history: fixed version, one transaction, refused when repeated or when
// the history differs, nothing left behind after a failure. Requires DATABASE_URL; never use a production database.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { releaseSql } from "../tools/peki-release-migration-sql.mjs";

const url = process.env.DATABASE_URL;
if (!url || !/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("DATABASE_URL must be a local disposable database");
const psql = (input) => spawnSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-qAt"], { input, encoding: "utf8" });
const ok = (sql) => { const r = psql(sql); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const record = JSON.parse(readFileSync(new URL("../../supabase/production-migrations.json", import.meta.url), "utf8"));
const entry = record.pending.find((item) => item.name === "peki_health_events");
const file = readFileSync(new URL("../../supabase/migrations/" + entry.file, import.meta.url), "utf8");
const release = releaseSql(entry.version);
/** Everything that existed before: functions (with body), triggers, policies, columns and grants of the public schema. */
const objects = () => ok(`select 'f', p.oid::regprocedure::text, md5(p.prosrc), coalesce(p.proacl::text,'') from pg_proc p where pronamespace='public'::regnamespace and proname not like 'peki_health_%'
  union all select 't', tgrelid::regclass || '.' || tgname, md5(pg_get_triggerdef(oid)), tgenabled::text from pg_trigger where not tgisinternal and tgname not like 'peki_health_%'
  union all select 'p', schemaname || '.' || tablename || '.' || policyname, md5(coalesce(qual,'') || coalesce(with_check,'')), cmd from pg_policies
  union all select 'c', c.oid::regclass || '.' || attname, atttypid::regtype::text || attnotnull, coalesce(relacl::text,'') from pg_attribute a join pg_class c on c.oid=attrelid where relnamespace='public'::regnamespace and relkind='r' and attnum>0 and relname<>'peki_health_events'
  order by 1, 2;`);
const created = () => ok("select count(*) filter (where k='f') || '/' || count(*) filter (where k='t') || '/' || count(*) filter (where k='r') from (select 'f' k from pg_proc where pronamespace='public'::regnamespace and proname like 'peki_health_%' union all select 't' from pg_trigger where tgname like 'peki_health_%' union all select 'r' from pg_class where relnamespace='public'::regnamespace and relname='peki_health_events') x;");

ok(`create schema supabase_migrations;
create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text, created_by text, idempotency_key text, rollback text[]);
insert into supabase_migrations.schema_migrations (version, name) values ${record.migrations.map((m) => `('${m.version}','${m.name}')`).join(",")};`);
const before = objects(), rows = record.migrations.length;
assert.equal(created(), "0/0/0");

// An unexpected history refuses the release before anything is created.
ok("insert into supabase_migrations.schema_migrations (version, name) values ('20261221000000', 'unknown');");
assert.match(psql(release).stderr, /refused: latest applied version is 20261221000000/);
assert.equal(created(), "0/0/0");
ok("delete from supabase_migrations.schema_migrations where version = '20261221000000';");

// A failure after the file (here: of the history row) takes everything back.
assert.notEqual(psql(release.replace("(version, name, statements)", "(version, name, missing)")).status, 0);
assert.equal(created(), "0/0/0");

// The release itself: exact version and content, only new objects.
ok(release);
assert.equal(ok("select max(version) || '|' || count(*) from supabase_migrations.schema_migrations;"), `${entry.version}|${rows + 1}`);
assert.equal(ok(`select name || '|' || md5(statements[1]) from supabase_migrations.schema_migrations where version = '${entry.version}';`),
  ok(`select '${entry.name}|' || md5($release$${file}$release$);`));
assert.equal(created(), "6/2/1");
assert.equal(objects(), before, "existing functions, triggers, policies, columns and grants are unchanged");

// Repeating it is refused and changes nothing.
assert.match(psql(release).stderr, new RegExp(`refused: latest applied version is ${entry.version}`));
assert.equal(ok("select count(*) from supabase_migrations.schema_migrations;"), String(rows + 1));
console.log("peki health release passed");
