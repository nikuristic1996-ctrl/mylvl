// Verifies the official Supabase migration mechanism with the health migration on a DISPOSABLE Supabase stack started by the
// Supabase CLI in CI. The migration history is written only by official tools: the 25 production migrations before it by
// `supabase migration up`, the health migration, as in production on 2026-12-28, by the MCP tool
// `apply_migration` of the stack's own Supabase MCP server (the tool every production migration was applied with; it assigns the version itself). Then the CLI must recognise
// the result, and further migrations must be applicable. The hosted Management API behind the production MCP server cannot
// be exercised without a hosted project; docs/scientific-training/CP_HEALTH_ROLLOUT.md says what that leaves open.
// Env: STACK_DIR (workdir of the running stack), DATABASE_URL and MCP_URL (both local only).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const { STACK_DIR, DATABASE_URL, MCP_URL } = process.env;
for (const url of [DATABASE_URL, MCP_URL]) if (!/^(postgres(ql)?:\/\/\w+:\w+@|http:\/\/)(127\.0\.0\.1|localhost):/.test(url ?? "")) throw new Error("only a local disposable stack");
const ROOT = new URL("../..", import.meta.url).pathname, DIR = join(STACK_DIR, "supabase/migrations");
const record = JSON.parse(readFileSync(join(ROOT, "supabase/production-migrations.json"), "utf8"));
const at = record.migrations.findIndex((m) => m.name === "peki_health_events"), health = record.migrations[at], base = record.migrations.slice(0, at);
const run = (command, args) => { const r = spawnSync(command, args, { encoding: "utf8" }); return { code: r.status, out: (r.stdout ?? "") + (r.stderr ?? "") }; };
const sql = (...args) => { const r = run("psql", [DATABASE_URL, "-v", "ON_ERROR_STOP=1", "-qAt", ...args]); assert.equal(r.code, 0, r.out); return r.out.trim(); };
const cli = (...args) => { const r = run("supabase", [...args, "--local", "--workdir", STACK_DIR]); assert.equal(r.code, 0, `supabase ${args.join(" ")}\n${r.out}`); return r.out; };
/** `supabase migration list` as [local, remote] version pairs. */
const list = () => cli("migration", "list").split("\n").map((line) => line.split(/[|│]/).map((cell) => cell.trim())).filter((cells) => cells.some((cell) => /^\d{14}$/.test(cell))).map(([local, remote]) => [local, remote]);
const history = () => sql("-c", "select version || ' ' || name from supabase_migrations.schema_migrations order by version").split("\n");
const add = (m) => copyFileSync(join(ROOT, "supabase/migrations", m.file), join(DIR, `${m.version}_${m.name}.sql`));

async function mcp(method, params) {
  const response = await fetch(MCP_URL, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const text = await response.text();
  assert.equal(response.status, 200, `${method}: ${response.status} ${text.slice(0, 500)}`);
  const message = JSON.parse(text.startsWith("{") ? text : text.split("\n").filter((line) => line.startsWith("data:")).at(-1).slice(5));
  assert.ok(!message.error, JSON.stringify(message.error));
  return message.result;
}
const applyMigration = async (name, query) => { const r = await mcp("tools/call", { name: "apply_migration", arguments: { name, query } }); assert.ok(!r.isError, JSON.stringify(r).slice(0, 800)); };

// 1. The production history, applied by the CLI under the production versions (base schema first, as in production).
mkdirSync(DIR, { recursive: true });
sql("-c", "create function public.rls_auto_enable() returns event_trigger language plpgsql as $f$ begin end; $f$", "-f", join(ROOT, "supabase/schema.sql"));
const freezeAt = base.findIndex((m) => m.name === "garmin_exp_awards_9_4c2");
base.slice(0, freezeAt).forEach(add);
cli("migration", "up");
sql("-f", join(ROOT, "tests/fixtures/exp-maintenance-freeze-for-migration.sql")); // operating step of that migration
base.slice(freezeAt).forEach(add);
cli("migration", "up");
const applied = base.map((m) => `${m.version} ${m.name}`);
assert.deepEqual(history(), applied);
console.log(`production history: ${applied.length} migrations applied by the Supabase CLI`);

// 2. The health migration through apply_migration: a failing one leaves nothing behind, the real one gets its own version.
const file = readFileSync(join(ROOT, "supabase/migrations", health.file), "utf8");
const tools = (await mcp("tools/list", {})).tools.map((tool) => tool.name);
assert.ok(tools.includes("apply_migration") && tools.includes("list_migrations"), tools.join());
const failing = await mcp("tools/call", { name: "apply_migration", arguments: { name: "failing", query: file + "\nselect 1/0;" } }).catch((error) => ({ isError: true, error }));
assert.ok(failing.isError, "the failure is reported");
assert.deepEqual(history(), applied);
assert.equal(sql("-c", "select to_regclass('public.peki_health_events') is null"), "t", "rolled back as a whole");
await applyMigration(health.name, file);
const entry = history().at(-1), version = entry.split(" ")[0];
assert.equal(entry.split(" ")[1], health.name);
assert.equal(history().length, applied.length + 1);
assert.ok(version > base.at(-1).version);
assert.equal(sql("-c", "select (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname like 'peki_health_%') || '/' || (select count(*) from pg_trigger where tgname like 'peki_health_%') || '/' || (select relrowsecurity from pg_class where oid='public.peki_health_events'::regclass)"), "6/2/true");
// The stack's MCP server runs as its admin role, the hosted one as postgres (owner of the production tables), so the CLI
// (postgres) cannot alter these objects here. The follow-up migrations below are therefore independent of them.
const owner = sql("-c", "select pg_get_userbyid(relowner) from pg_class where oid='public.peki_health_events'::regclass");
console.log(`apply_migration: recorded as ${entry} (object owner on this stack: ${owner})`);

// 3. The repository follows: the file gets the assigned version, then the CLI sees one consistent history without pending files.
add(health);
const before = list();
assert.ok(before.some(([local, remote]) => !local && remote === version), "the CLI sees the applied version as missing locally");
renameSync(join(DIR, `${health.version}_${health.name}.sql`), join(DIR, `${version}_${health.name}.sql`));
const after = list();
assert.equal(after.length, applied.length + 1);
for (const [local, remote] of after) assert.equal(local, remote);
cli("migration", "up");
assert.equal(history().length, applied.length + 1, "nothing is applied twice");
console.log("renamed file: local and applied versions are identical, nothing pending");

// 4. Further migrations work through both tools; the CLI applies only the new one.
await new Promise((done) => setTimeout(done, 1100)); // versions have a resolution of one second
await applyMigration("follow_up_mcp", "create table public.follow_up_mcp (id int);");
const followUp = history().at(-1);
assert.match(followUp, /^\d{14} follow_up_mcp$/);
writeFileSync(join(DIR, followUp.replace(" ", "_") + ".sql"), "create table public.follow_up_mcp (id int);\n");
writeFileSync(join(DIR, "20991231000000_follow_up_cli.sql"), "create table public.follow_up_cli (id int);\n");
// The answer after quality sessions runs on this real stack too, with a version behind the ones above.
const pending = record.migrations.filter((m) => m.name === "peki_quality_feedback").map((m, i) => ({ name: m.name, file: m.file, version: String(20991231000001 + i) }));
const rightsOf = () => sql("-c", "select oid::regprocedure, pg_get_userbyid(proowner), proacl, prosecdef, proconfig from pg_proc where oid in ('public.peki_complete_linked_workout(uuid,text,jsonb)'::regprocedure, 'public.peki_scientific_document_errors(jsonb,date)'::regprocedure) order by 1");
const rightsBefore = rightsOf();
assert.equal(pending.length, 1, "the recorded migration is found");
pending.forEach(add);
cli("migration", "up");
assert.deepEqual(history(), [...applied, entry, followUp, "20991231000000 follow_up_cli", ...pending.map((m) => `${m.version} ${m.name}`)]);
for (const m of pending) sql("-1", "-f", join(ROOT, "supabase/migrations", m.file)); // a second run changes nothing
// Owner, rights, security mode and search_path of the two changed functions stay exactly as they were; the new helper is internal.
assert.equal(rightsOf(), rightsBefore);
if (pending.length) assert.equal(sql("-c", "select pg_get_userbyid(proowner) || ' ' || proacl::text from pg_proc where oid='public.peki_quality_answer_ok(jsonb)'::regprocedure"), "postgres {postgres=X/postgres}");
assert.equal(sql("-c", "select to_regclass('public.follow_up_cli') is not null"), "t");
for (const [local, remote] of list()) assert.equal(local, remote);
console.log("follow-up migrations applied by apply_migration and by the Supabase CLI");
// The health MCP rehearsal above assigned a current timestamp. Backfill the two
// earlier repository versions on this disposable stack only, in their real order.
const qa = record.migrations.find(m => m.name === "qa_exp_ocr_p1");
const live = record.migrations.find(m => m.name === "exp_live_screenshot");
assert.ok(qa && live && qa.version < live.version, "required EXP migrations missing or out of order");
add(qa);
cli("migration", "up", "--include-all");
assert.ok(history().includes(qa.version + " " + qa.name));
const migration = join(ROOT, "supabase/migrations", live.file);
const checks = join(ROOT, "tests/fixtures/exp-live-migration-assertions.sql");
const snapshot = () => sql("-c", `select pg_get_functiondef(oid),proowner,proacl from pg_proc
  where oid='public.reserve_screenshot_activity_award(uuid,uuid,jsonb)'::regprocedure`);
const original = snapshot(), prior = history();
// Force a late error inside the runner's transaction. No schema or ledger residue.
const failed = run("psql", [DATABASE_URL, "-X", "-1", "-v", "ON_ERROR_STOP=1", "-f", migration, "-f", checks, "-c", "select 1/0"]);
assert.notEqual(failed.code, 0);
assert.match(failed.out, /division by zero/);
assert.equal(snapshot(), original);
assert.deepEqual(history(), prior);
assert.equal(sql("-c", "select to_regclass('public.screenshot_evidence') is null and to_regprocedure('public.book_screenshot_v2(uuid,jsonb,jsonb)') is null and to_regprocedure('public.reserve_before_evidence(uuid,uuid,jsonb)') is null"), "t");
add(live);
cli("migration", "up", "--include-all");
sql("-f", checks);
const expected = [...prior, live.version + " " + live.name].sort();
assert.deepEqual(history(), expected);
cli("migration", "up");
assert.deepEqual(history(), expected);
for (const [local, remote] of list()) assert.equal(local, remote);
// Rehearse the pre-booking reversal of a successfully installed schema. Roll
// the rehearsal back so the CLI-owned history stays consistent with the schema.
const restored = sql("-c", `begin;
  lock table public.screenshot_evidence in access exclusive mode;
  do $guard$ begin
    if exists (select from public.screenshot_evidence) then raise exception 'evidence exists'; end if;
  end $guard$;
  drop function public.book_screenshot_v2(uuid,jsonb,jsonb);
  drop function public.reserve_screenshot_activity_award(uuid,uuid,jsonb);
  alter function public.reserve_before_evidence(uuid,uuid,jsonb) rename to reserve_screenshot_activity_award;
  grant execute on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) to service_role;
  drop table public.screenshot_evidence;
  select pg_get_functiondef(oid),proowner,proacl from pg_proc
    where oid='public.reserve_screenshot_activity_award(uuid,uuid,jsonb)'::regprocedure;
  rollback;`);
assert.equal(restored, original);
sql("-f", checks);
console.log("EXP migration: pre-booking reversal restored the original function, owner and grants");
console.log("EXP migration: atomic rollback, CLI order, effective grants and repeat passed");
console.log("supabase migration mechanism passed");
