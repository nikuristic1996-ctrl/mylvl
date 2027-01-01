// Guard of supabase/migrations/20261231220000_peki_quality_feedback.sql on a DISPOSABLE PostgreSQL 17: only the complete original
// and the complete migrated definitions are accepted; every other state stops with nothing changed.
// DATABASE_URL: local database with the PEKI schema as in production, WITHOUT this migration. It is only the template: every
// case runs in its own copy, once as single statements (psql -f) and once in one transaction (psql -1 -f).
// MIGRATION (optional): another version of the file, to show how the cases behave there.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const { DATABASE_URL } = process.env;
if (!/^postgres(ql)?:\/\/[^@/]*@(127\.0\.0\.1|localhost):\d+\/\w+$/.test(DATABASE_URL ?? "")) throw new Error("only a local disposable database");
const FILE = process.env.MIGRATION ?? new URL("../../supabase/migrations/20261231220000_peki_quality_feedback.sql", import.meta.url).pathname;
const TEMPLATE = DATABASE_URL.split("/").at(-1), at = (db) => DATABASE_URL.replace(/\w+$/, db), COPY = "peki_quality_guard_copy";
const psql = (db, args, input) => { const r = spawnSync("psql", [at(db), "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", ...args], { encoding: "utf8", input }); return { code: r.status, out: r.stdout.trim(), err: r.stderr }; };
const sql = (db, text) => { const r = psql(db, ["-f", "-"], text); assert.equal(r.code, 0, r.err); return r.out; };

const COMPLETE = "public.peki_complete_linked_workout(uuid,text,jsonb)", DOCUMENT = "public.peki_scientific_document_errors(jsonb,date)", ANSWER = "public.peki_quality_answer_ok(jsonb)";
const def = (db, fn) => sql(db, `select pg_get_functiondef('${fn}'::regprocedure)`);
/** Every function of the schema with definition, owner and rights; every table with owner, rights and RLS; every policy and trigger. */
const snapshot = (db) => JSON.parse(sql(db, `select json_build_object(
  'functions', (select json_object_agg(p.oid::regprocedure::text, json_build_object('def', pg_get_functiondef(p.oid), 'owner', pg_get_userbyid(p.proowner), 'acl', p.proacl::text, 'definer', p.prosecdef, 'config', p.proconfig, 'comment', obj_description(p.oid)) order by p.oid::regprocedure::text) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'),
  'tables', (select json_agg(json_build_array(relname, pg_get_userbyid(relowner), relacl::text, relrowsecurity, relforcerowsecurity) order by relname) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'),
  'policies', (select json_agg(row_to_json(x) order by x.tablename, x.policyname) from pg_policies x),
  'triggers', (select json_agg(json_build_array(tgrelid::regclass::text, pg_get_triggerdef(oid), tgenabled) order by tgrelid::regclass::text, tgname) from pg_trigger where not tgisinternal))`));
const copy = (prepare = "") => { sql("postgres", `drop database if exists ${COPY};\ncreate database ${COPY} template ${TEMPLATE};`); if (prepare) sql(COPY, prepare); };
const migrate = (transaction) => psql(COPY, [...(transaction ? ["-1"] : []), "-f", FILE]);
const replaced = (text, from, to) => { assert.equal(text.split(from).length, 2, `once: ${from}`); return text.replace(from, () => to); };

// The two complete states, taken from the real functions.
const original = { [COMPLETE]: def(TEMPLATE, COMPLETE), [DOCUMENT]: def(TEMPLATE, DOCUMENT) };
copy(); const first = migrate(false); assert.equal(first.code, 0, first.err);
const migrated = { [COMPLETE]: def(COPY, COMPLETE), [DOCUMENT]: def(COPY, DOCUMENT), [ANSWER]: def(COPY, ANSWER) };
const run = (...parts) => parts.join(";\n") + ";";
/** Same header, but a body that does nothing; the complete migrated body stands in a comment only. */
const commentOnly = (fn) => migrated[fn].replace(/(AS \$function\$)([\s\S]*)(\$function\$)/, (_, a, body, b) => { assert.ok(!/\/\*|\*\//.test(body)); return `${a}\n/*${body}*/\nbegin\n  return null;\nend;\n${b}`; });
const firstLine = (text) => text.replace(/(AS \$function\$[\s\S]*?\nbegin\n)/, (all) => all + "  perform 1;\n");
const loosened = (text) => { assert.ok(text.includes("'22023'")); return text.replace("'22023'", "'22000'"); };

const failures = [];
const test = (name, check) => { try { check(); console.log("ok   " + name); } catch (error) { failures.push(name); console.log("FAIL " + name + "\n     " + String(error.message).split("\n")[0]); } };
const refused = (name, prepare) => test(name, () => {
  for (const transaction of [false, true]) {
    copy(prepare); const before = snapshot(COPY), r = migrate(transaction);
    assert.notEqual(r.code, 0, "the migration reported success"); assert.match(r.err, /ERROR: {2}55000/); assert.deepEqual(snapshot(COPY), before, "something was changed");
  }
});

test("1, 8, 9: original definitions: migrated; owner, rights, security mode, search_path, comments, RLS, policies and triggers stay", () => {
  // Rights and a comment that differ from the defaults must survive as well.
  for (const transaction of [false, true]) {
    copy(run(`grant execute on function ${DOCUMENT} to service_role`, `comment on function ${COMPLETE} is 'kept'`));
    const before = snapshot(COPY), r = migrate(transaction); assert.equal(r.code, 0, r.err);
    const after = snapshot(COPY), own = after.functions["peki_quality_answer_ok(jsonb)"]; delete after.functions["peki_quality_answer_ok(jsonb)"];
    assert.deepEqual({ ...own, def: 0 }, { def: 0, owner: "postgres", acl: "{postgres=X/postgres}", definer: false, config: ['search_path=""'], comment: null });
    for (const fn of [COMPLETE, DOCUMENT]) { const key = fn.replace("public.", ""); assert.equal(after.functions[key].def.trim(), migrated[fn]); assert.notEqual(after.functions[key].def, before.functions[key].def); before.functions[key].def = after.functions[key].def = ""; }
    assert.deepEqual(after, before);
  }
});
test("2: completely migrated: running it again succeeds and changes nothing", () => {
  copy(); assert.equal(migrate(false).code, 0);
  const before = snapshot(COPY), rows = sql(COPY, "select string_agg(xmin::text, ',' order by oid) from pg_proc where proname like 'peki_%'");
  for (const transaction of [false, true, false]) { const r = migrate(transaction); assert.equal(r.code, 0, r.err); assert.deepEqual(snapshot(COPY), before); }
  assert.equal(sql(COPY, "select string_agg(xmin::text, ',' order by oid) from pg_proc where proname like 'peki_%'"), rows, "no function is written again");
});
refused("3: unexpected function bodies", run(original[COMPLETE].replace(/(AS \$function\$)[\s\S]*(\$function\$)/, (_, a, b) => `${a}\nbegin\n  return null;\nend;\n${b}`), firstLine(original[DOCUMENT])));
refused("4: the target text stands in comments only, in both functions", run(commentOnly(COMPLETE), commentOnly(DOCUMENT)));
refused("4: the same with the finished helper function in place", run(migrated[ANSWER], commentOnly(COMPLETE), commentOnly(DOCUMENT)));
refused("4: the target text in a comment of the otherwise original function", run(...[COMPLETE, DOCUMENT].map((fn) => original[fn].replace("\nbegin\n", () => `\nbegin\n  /* ${migrated[fn].split("AS $function$")[1].split("$function$")[0]} */\n`))));
refused("5: target text present, another line of the document check changed", run(migrated[ANSWER], migrated[COMPLETE], firstLine(migrated[DOCUMENT])));
refused("5: target text present, another line of the completion changed", run(migrated[ANSWER], loosened(migrated[COMPLETE]), migrated[DOCUMENT]));
const allowed = ["array['rpe','recovery','pain','quality']::text[]", "array['rpe','recovery','pain']::text[]"];
refused("6: only some lines of one function are migrated", run(migrated[ANSWER], replaced(migrated[COMPLETE], ...allowed), migrated[DOCUMENT]));
refused("6: first function migrated, second original", run(migrated[ANSWER], migrated[COMPLETE]));
refused("6: second function migrated, first original", run(migrated[ANSWER], migrated[DOCUMENT]));
refused("6: both functions migrated, the helper function is missing", run(migrated[ANSWER], migrated[COMPLETE], migrated[DOCUMENT], `drop function ${ANSWER}`));
refused("6: both functions original, the helper function exists already", run(migrated[ANSWER]));
refused("7: first function as expected, second unexpected", run(firstLine(original[DOCUMENT])));
refused("7: second function as expected, first unexpected", run(firstLine(original[COMPLETE])));
refused("an unexpected helper function is not overwritten", run(`create function ${ANSWER.replace("jsonb", "p jsonb")} returns boolean language sql as 'select true'`));
refused("a function is missing", run(`drop function ${DOCUMENT} cascade`));
for (const [name, change] of [["security invoker", `${COMPLETE} security invoker`], ["another search_path", `${COMPLETE} set search_path = 'public'`], ["no search_path", `${DOCUMENT} reset search_path`], ["another volatility", `${DOCUMENT} volatile`]])
  refused(`changed header: ${name}`, run(`alter function ${change}`));
refused("changed header of a migrated function", run(migrated[ANSWER], migrated[COMPLETE], migrated[DOCUMENT], `alter function ${ANSWER} volatile`));

sql("postgres", `drop database if exists ${COPY};`);
if (failures.length) { console.error(`${failures.length} case(s) failed`); process.exit(1); }
console.log("peki quality migration guard passed");
