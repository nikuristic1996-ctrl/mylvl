// Stage A (supabase/migrations/20261231160000_peki_personal_plan.sql) on a DISPOSABLE PostgreSQL 17. DATABASE_URL: local database
// with the PEKI schema as in production, WITHOUT this migration; it is only the template, every part runs in a copy.
//  1. Guard: only the complete original and the complete migrated state are accepted, everything else stops with nothing changed.
//  2. Independence from pull request 101: functions that migration changes may be original or changed, before and after.
//  3. The real server core (server.ts) over the real database functions: switch, confirmation, replays, races, the way back, other users.
// QUALITY_MIGRATION: the file of pull request 101, to run both real migrations in both orders (used by itself once it is in the repository).
// Synthetic data only; the approvals injected here exist in this process only.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { STAGE_A_APPROVALS, STAGE_A_BASE_CONDITIONS } from "../../shared/domain/peki/scientific/development.ts";
import { returnToPreviousPlan } from "../../shared/domain/peki/scientific/personalPlan.ts";
import { generateScientificPlan } from "../../shared/domain/peki/scientific/planner.ts";
import { workoutsOf } from "../../shared/domain/peki/scientific/revision.ts";
import { handleScientificAction, SERVER_PILOT_CONTEXT } from "../../shared/domain/peki/scientific/server.ts";
import { pekiAddDays, pekiLocalDay } from "../../shared/domain/peki/pekiRunEligibility.ts";
import { scientificDeps } from "../../supabase/functions/peki-scientific/handler.ts";

const { DATABASE_URL } = process.env, quality = fileURLToPath(new URL("../../supabase/migrations/20261231040000_peki_quality_feedback.sql", import.meta.url));
const QUALITY_MIGRATION = process.env.QUALITY_MIGRATION ?? (existsSync(quality) ? quality : undefined);
if (!/^postgres(ql)?:\/\/[^@/]*@(127\.0\.0\.1|localhost):\d+\/\w+$/.test(DATABASE_URL ?? "")) throw new Error("only a local disposable database");
const FILE = new URL("../../supabase/migrations/20261231160000_peki_personal_plan.sql", import.meta.url).pathname;
const TEMPLATE = DATABASE_URL.split("/").at(-1), COPY = "peki_stage_a_copy", at = (db) => DATABASE_URL.replace(/\w+$/, db), ARGS = ["-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"];
const psql = (db, args, input) => { const r = spawnSync("psql", [at(db), ...ARGS, ...args], { encoding: "utf8", input, maxBuffer: 1 << 28 }); return { code: r.status, out: r.stdout.trim(), err: r.stderr }; };
const sql = (text, db = COPY) => { const r = psql(db, ["-f", "-"], text); assert.equal(r.code, 0, r.err.slice(0, 600)); return r.out; };
const parallel = (text) => new Promise((done) => { const c = spawn("psql", [at(COPY), ...ARGS, "-f", "-"]); let out = "", err = ""; c.stdout.on("data", (d) => out += d); c.stderr.on("data", (d) => err += d); c.on("close", (code) => done({ code, out: out.trim(), err })); c.stdin.end(text); });
const copy = (prepare = "") => { sql(`drop database if exists ${COPY};\ncreate database ${COPY} template ${TEMPLATE};`, "postgres"); if (prepare) sql(prepare); };
const migrate = (transaction = false, file = FILE) => psql(COPY, [...(transaction ? ["-1"] : []), "-f", file]);
const F = {
  store: "public.peki_scientific_store_preview(uuid,text,text,jsonb,jsonb,timestamptz,text,text,date,timestamptz)", commit: "public.peki_scientific_commit(uuid,text,text)",
  state: "public.peki_guard_scientific_state()", access: "public.peki_scientific_access_of(uuid)", errors: "public.peki_scientific_plan_errors(jsonb,date)",
  set: "public.peki_scientific_set_personal_plan(uuid,boolean,text)", guard: "public.peki_guard_personal_plan()",
};
const def = (fn) => sql(`select pg_get_functiondef('${fn}'::regprocedure)`);
const snapshot = () => sql(`select json_build_object(
  'functions', (select json_agg(json_build_array(p.oid::regprocedure::text, pg_get_functiondef(p.oid), pg_get_userbyid(p.proowner), p.proacl::text, p.xmin::text) order by p.oid) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'),
  'tables', (select json_agg(json_build_array(relname, relacl::text, relrowsecurity) order by relname) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'),
  'columns', (select json_agg(json_build_array(table_name, column_name, data_type) order by table_name, ordinal_position) from information_schema.columns where table_schema = 'public'),
  'checks', (select json_agg(json_build_array(conrelid::regclass::text, conname, pg_get_constraintdef(oid)) order by conrelid, conname) from pg_constraint where connamespace = 'public'::regnamespace),
  'policies', (select json_agg(row_to_json(x) order by x.tablename, x.policyname) from pg_policies x),
  'triggers', (select json_agg(json_build_array(pg_get_triggerdef(oid), tgenabled) order by tgrelid, tgname) from pg_trigger where not tgisinternal))`);
let failures = 0;
const test = async (name, check) => { try { await check(); console.log("ok   " + name); } catch (error) { failures++; console.log("FAIL " + name + "\n     " + String(error?.stack ?? error).split("\n").slice(0, 6).join("\n     ")); } };

// ------------------------------------------------------------------------------------------------------------- 1. guard
const firstLine = (text) => { const next = text.replace(/\nbegin\n/i, (all) => all + "  perform 1;\n"); assert.notEqual(next, text); return next; };
const refused = (name, prepare) => test("guard: " + name, () => { for (const tx of [false, true]) { copy(prepare); const before = snapshot(), r = migrate(tx); assert.notEqual(r.code, 0, "reported success"); assert.match(r.err, /ERROR: {2}55000/); assert.equal(snapshot(), before, "something was changed"); } });
copy(); const original = Object.fromEntries(["store", "commit", "state", "access"].map((k) => [k, def(F[k])]));
const first = migrate(); assert.equal(first.code, 0, first.err);
const migrated = Object.fromEntries(Object.keys(F).map((k) => [k, def(F[k])]));
await test("guard: original state is migrated, a second run changes nothing", () => {
  for (const tx of [false, true]) { copy(); assert.equal(migrate(tx).code, 0); const before = snapshot(); assert.equal(migrate(!tx).code, 0); assert.equal(snapshot(), before); }
  for (const k of ["store", "commit", "state"]) assert.equal(migrated[k], original[k].replace("public.peki_scientific_document_errors(", "public.peki_scientific_plan_errors("), k + ": one name");
});
await refused("one of the changed functions differs", firstLine(original.commit));
await refused("the new check exists already", migrated.errors);
await refused("only some functions are migrated", migrated.errors + ";\n" + migrated.store);
await refused("migrated, but another line changed", sql("select 1", "postgres") && [migrated.errors, migrated.set, migrated.guard, firstLine(migrated.state)].join(";\n"));
await refused("another header", `alter function ${F.commit} security invoker`);
await refused("the column exists already", "alter table public.peki_scientific_access add column personal_plan_at timestamptz");

// ------------------------------------------------------------------------------------------- 2. independence from pull request 101
const DOCUMENT = "public.peki_scientific_document_errors(jsonb,date)", COMPLETE = "public.peki_complete_linked_workout(uuid,text,jsonb)";
const others = () => sql(`select md5(pg_get_functiondef('${DOCUMENT}'::regprocedure) || pg_get_functiondef('${COMPLETE}'::regprocedure))`);
await test("order: the functions of pull request 101 are never touched, whatever their state", () => {
  copy(); const untouched = others(); assert.equal(migrate().code, 0); assert.equal(others(), untouched);
  copy([firstLine(def(DOCUMENT)), firstLine(def(COMPLETE))].join(";\n")); const changed = others(); assert.notEqual(changed, untouched);
  assert.equal(migrate().code, 0); assert.equal(others(), changed); assert.equal(migrate().code, 0);
});
if (QUALITY_MIGRATION) await test("order: both real migrations, each twice, in both orders, with the same result", () => {
  const all = () => sql("select md5(string_agg(pg_get_functiondef(oid), '' order by oid::regprocedure::text)) from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f'");
  const results = [[FILE, QUALITY_MIGRATION], [QUALITY_MIGRATION, FILE]].map((order) => { copy(); for (const f of [...order, ...order]) { const r = migrate(false, f); assert.equal(r.code, 0, r.err); } return all(); });
  assert.equal(results[0], results[1]);
});

// --------------------------------------------------------------------------------------------- 3. server core over the real database
copy(); assert.equal(migrate().code, 0);
if (QUALITY_MIGRATION) assert.equal(migrate(false, QUALITY_MIGRATION).code, 0);
const A = "aabbccdd-0000-4000-8000-00000000a001", B = "aabbccdd-0000-4000-8000-00000000a002", NOW = new Date().toISOString(), TODAY = pekiLocalDay(NOW), day = (n) => pekiAddDays(TODAY, n);
const lit = (v) => v === null || v === undefined ? "null" : `$zz$${typeof v === "string" ? v : JSON.stringify(v)}$zz$`;
const user = (id) => `select set_config('request.jwt.claim.role','authenticated',false), set_config('request.jwt.claim.sub','${id}',false);\nset role authenticated;\n`;
const service = "select set_config('request.jwt.claim.role','service_role',false), set_config('request.jwt.claim.sub','',false);\nset role service_role;\n";
const value = (out) => { const line = out.split("\n").at(-1); return line === "" ? null : JSON.parse(line); };
const ask = (role, expression) => value(sql(`${role}select to_jsonb(${expression});`));
const failing = (role, text) => { const r = psql(COPY, ["-f", "-"], role + text); assert.notEqual(r.code, 0, "succeeded: " + text.slice(0, 80)); const m = /ERROR: {2}(\w{5}): (.*)/.exec(r.err); return m[1] + " " + m[2]; };
const runs = Array.from({ length: 24 }, (_, i) => ({ id: `e1e1e1e1-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`, type: "running", date: day(-2 - 2 * i) + "T07:00:00.000Z", duration: 45 + (i % 3) * 10, distance: 7.5 + (i % 3) * 1.6, source: "manual", validationStatus: "user_confirmed" }));
for (const id of [A, B]) sql(`insert into auth.users(id) values ('${id}');`);
const addRun = (r, id = A) => sql(`insert into public.activities(id, user_id, activity_type, validation_status, activity_date, duration_minutes, distance_km, source) values ('${r.id}', '${id}', 'running', 'user_confirmed', '${r.date}', ${r.duration}, ${r.distance}, 'manual');`);
runs.forEach((r) => addRun(r));
const state = (id = A) => value(sql(`select state from public.peki_coach_state where user_id='${id}';`) || "null");
const save = (next, expected, id = A) => `${user(id)}select public.peki_save_coach_state(p_state => ${lit(next)}::jsonb, p_expected_state => ${lit(expected)}::jsonb);`;
const open = () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(STAGE_A_APPROVALS), base: new Set(STAGE_A_BASE_CONDITIONS) });
let n = 0, activities = runs;
const commitSql = (requestId, id = A) => `${service}select public.peki_scientific_commit('${id}', '${requestId}', '${SCIENTIFIC_ENGINE_VERSION}');`;
/** The database client of the Edge Function, answered by psql: named parameters, errors with code and message. */
const client = (role, id) => {
  const run = (text) => { const r = psql(COPY, ["-f", "-"], role + text); if (!r.code) return { data: value(r.out), error: null }; const m = /ERROR: {2}(\w{5}): (.*)/.exec(r.err); return { data: null, error: { code: m?.[1], message: m?.[2] ?? r.err } }; };
  const arg = (v) => typeof v === "string" || v === null || v === undefined ? lit(v) : Array.isArray(v) ? `array[${v.map(lit).join()}]` : typeof v === "object" ? lit(v) + "::jsonb" : String(v);
  const list = (table, columns) => run(`select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (select ${columns} from public.${table} where user_id='${id}') x;`);
  return { rpc: async (name, params = {}) => run(`select to_jsonb(public.${name}(${Object.entries(params).map(([k, v]) => `${k} => ${arg(v)}`).join(", ")}));`),
    from: (table) => ({ select: (columns) => ({ eq: () => ({ maybeSingle: async () => { const r = list(table, columns); return { ...r, data: r.data?.[0] ?? null }; }, then: (done, no) => Promise.resolve(list(table, columns)).then(done, no) }) }) }) };
};
/** The real dependencies of the Edge Function; only the approvals are synthetic. */
const deps = (id = A) => ({ ...scientificDeps(client(user(id), id), () => client(service, id), id, () => new Date(), () => crypto.randomUUID()), developmentContext: open });
const profile = { eventName: "Synthetic", eventDate: day(110), distanceKm: 21.0975, experience: "experienced", trainingDays: [0, 2, 4], longRunDay: 0, currentWeeklyKm: 30, recentLongestKm: 11, recentConsistencyWeeks: 8 };
const act = (body, id = A) => handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, ...body }, deps(id));
const preview = async (id = A) => { const requestId = "req-stage-a-" + String(++n).padStart(3, "0"); return { requestId, ...(await act({ action: "preview", kind: "create", personal: true, profile, requestId }, id)) }; };
const access = (fn, id, on) => sql(`${service}select public.${fn}('${id}', ${on}, 'synthetic');`);
const legacy = { schemaVersion: 1, history: [], plan: generatePekiPlan({ ...profile, performanceResults: [], today: day(-20) }) };
/** The legacy plan as it is followed: one session done and linked, one missed. */
const past = workoutsOf(legacy.plan).filter((w) => w.date < TODAY && w.kind !== "race"); past.at(-1).status = "missed";
// Exactly as PostgreSQL returns it.
Object.assign(past[0], { status: "completed", linkedActivityId: runs.at(-1).id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: NOW } });

await test("rights: only the service role sets the personal grant, and only on top of the pilot grant", () => {
  sql(save(legacy, null)); Object.assign(legacy, state());
  for (const role of [user(A), "set role anon;\n"]) assert.match(failing(role, `select public.peki_scientific_set_personal_plan('${A}', true, 'x');`), /^42501/);
  assert.match(failing(user(A), `update public.peki_scientific_access set personal_plan_at = now();`), /^42501/);
  for (const fn of [`peki_scientific_plan_errors('{}'::jsonb, current_date)`, "peki_guard_personal_plan()"]) for (const role of [user(A), service]) assert.match(failing(role, `select public.${fn};`), /^42501/, fn);
  assert.equal(failing(service, `select public.peki_scientific_set_personal_plan('${A}', true, 'x');`), "MP403 not_granted");
  sql(`${service}select public.peki_scientific_set_mode('pilot', 'synthetic');`);
  for (const id of [A, B]) { access("peki_scientific_set_grant", id, true); sql(`${user(id)}select public.peki_scientific_set_opt_in(true);`); }
});
await test("without the personal grant no development plan is stored; another account's grant does not help", async () => {
  assert.equal((await preview()).body.reasons[0], "STAGE_A_LOCKED");
  access("peki_scientific_set_personal_plan", A, true);
  assert.equal((await preview(B)).body.reasons[0], "STAGE_A_LOCKED");
  // Straight to the database, past the server core: the plan of A for B.
  const made = await preview(); assert.equal(made.body.status, "preview", JSON.stringify(made.body).slice(0, 300));
  const copied = (id, request) => `insert into public.peki_scientific_previews(user_id, request_id, kind, expected_state, next_state, basis_since, basis_fingerprint, engine_version, preview_day, expires_at)
    select '${id}', '${request}', kind, expected_state, next_state, basis_since, basis_fingerprint, engine_version, preview_day, expires_at from public.peki_scientific_previews where request_id='${made.requestId}';`;
  assert.equal(failing("", copied(B, "req-other-user")), "MP403 not_enabled");
  assert.equal((await act({ action: "confirm", requestId: made.requestId }, B)).body.error, "not_found");
  // The user writes the previewed plan straight into the table or through the save path.
  const next = { schemaVersion: 1, plan: made.body.plan, history: [legacy.plan] };
  assert.match(failing(save(next, state()), ""), /^22023 scientific plans are only created/);
  assert.deepEqual(state(), legacy, "nothing changed");
});
let personal;
await test("a grant that was withdrawn, or renewed without the personal part, stops the confirmation", async () => {
  const made = await preview(); access("peki_scientific_set_personal_plan", A, false);
  assert.equal((await act({ action: "confirm", requestId: made.requestId })).body.error, "not_enabled");
  access("peki_scientific_set_personal_plan", A, true); const again = await preview();
  access("peki_scientific_set_grant", A, false); access("peki_scientific_set_grant", A, true); sql(`${user(A)}select public.peki_scientific_set_opt_in(true);`);
  assert.equal(ask(user(A), "public.peki_scientific_status()").personal_plan, false);
  assert.equal((await act({ action: "confirm", requestId: again.requestId })).body.error, "not_enabled");
  access("peki_scientific_set_personal_plan", A, true); assert.deepEqual(state(), legacy);
  assert.deepEqual(sql(`select string_agg(event, ',' order by id) from public.peki_scientific_access_log where user_id='${A}' and event like 'personal%';`).split(","), ["personal_plan_grant", "personal_plan_revoke", "personal_plan_grant", "personal_plan_grant"]);
});
await test("switch: two previews confirmed at the same time give one plan; a repeated request changes nothing; the archive is untouched", async () => {
  const one = await preview(), two = await preview();
  const results = await Promise.all([parallel(commitSql(one.requestId)), parallel(commitSql(two.requestId)), parallel(commitSql(one.requestId))]);
  const good = results.filter((r) => r.code === 0).map((r) => value(r.out)); assert.ok(good.length >= 1 && results.some((r) => r.code !== 0 && /MP409: stale_state/.test(r.err)), JSON.stringify(results.map((r) => r.err.slice(0, 120))));
  assert.equal(new Set(good.map((g) => g.state.plan.planId)).size, 1); assert.equal(good.filter((g) => !g.replayed).length, 1);
  personal = state(); assert.ok(personal.plan.scientific.development); assert.deepEqual(personal.history, [legacy.plan], "the previous plan is archived byte for byte");
  assert.ok(workoutsOf(personal.plan).some((w) => /^W(2[5-9]|3[0-4])$/.test(w.scientific?.templateId ?? "")), "development sessions"); assert.ok(workoutsOf(personal.plan).every((w) => w.date > TODAY));
  assert.equal(sql(`select count(*) from public.activities where user_id='${A}';`), String(runs.length));
});
await test("the document check: W25–W34 only in a development plan, only known versions and variants, everything else as before", () => {
  const unit = "W2[5-9]|W3[0-4]", next = (change) => { const s = structuredClone(personal); change(s.plan, workoutsOf(s.plan).find((w) => new RegExp(unit).test(w.scientific?.templateId)).scientific); return s; };
  const check = (states) => value(sql(`select jsonb_agg(public.peki_scientific_plan_errors(s, '${TODAY}'::date) order by i) from jsonb_array_elements(${lit(states)}::jsonb) with ordinality x(s, i);`));
  const cases = [
    ["accepted", null, () => {}], ["no development plan", "workout_template", (p) => { delete p.scientific.development; }], ["development is no object", "workout_template", (p) => { p.scientific.development = "cp-dev-1"; }],
    ["unknown development version", "workout_template", (p) => { p.scientific.development.version = "x"; }], ["unknown template", "workout_template", (p, u) => { u.templateId = "W35"; }], ["not the development library", "workout_template", (p, u) => { u.templateVersion = "s4-draft-1"; }],
    ["foreign variant", "workout_template", (p, u) => { u.variant = "w12_T10_c10; drop"; }], ["empty variant", "workout_template", (p, u) => { u.variant = ""; }], ["intensity of another template", "workout_template", (p, u) => { u.templateId = "W27"; u.variant = "w12_6x400m126F.400m190_c10"; }],
    ["segments do not add up", "workout_segments", (p, u) => { u.durationSeconds += 60; }], ["too much quality", "workout_quality", (p, u) => { u.qualityWorkSeconds = u.durationSeconds + 1; }],
  ];
  const result = check(cases.map(([, , change]) => next(change)));
  cases.forEach(([name, expected], i) => expected === null ? assert.equal(result[i], null, name) : assert.ok(result[i], name + ": accepted"));
  cases.slice(1, 9).forEach(([name, expected], i) => assert.equal(result[i + 1], expected, name));
  // Every goal, level and week the real planner can produce here passes the check.
  const history = runs, plans = [];
  for (const distanceKm of [5, 10, 21.0975, 42.195]) for (const experience of ["beginner", "experienced", "pro"]) for (const weekly of [18, 60]) {
    const r = generateScientificPlan({ profile: { ...profile, distanceKm, experience, currentWeeklyKm: weekly, recentLongestKm: weekly / 2.5, trainingDays: weekly > 20 ? [0, 1, 2, 4, 5] : [0, 2, 4], performanceResults: [{ distanceKm: 10, timeMinutes: 50, date: day(-30), kind: "race_best", source: "self_reported" }] }, activities: runs, now: NOW, context: SERVER_PILOT_CONTEXT, planId: crypto.randomUUID(), development: { history } });
    if (r.status === "planCandidate") plans.push({ schemaVersion: 1, plan: r.plan, history: [] });
  }
  assert.ok(plans.length >= 20, String(plans.length)); assert.deepEqual([...new Set(check(plans))], [null]);
  const seen = new Set(plans.flatMap((s) => workoutsOf(s.plan)).map((w) => w.scientific?.templateId).filter((id) => new RegExp(unit).test(id ?? ""))); assert.ok(seen.size >= 9, [...seen].join());
});
await test("a run is linked in the new plan and stays linked", () => {
  const w = workoutsOf(personal.plan)[0], r = { ...runs[0], id: "e1e1e1e1-0000-4000-8000-000000000999", date: NOW }; addRun(r); activities = [r, ...runs];
  sql(`${user(A)}select public.peki_complete_linked_workout('${r.id}', '${w.id}', '{"rpe":3,"recovery":"normal","pain":"none"}'::jsonb);`);
  personal = state(); assert.equal(workoutsOf(personal.plan)[0].linkedActivityId, r.id);
});
await test("calculating again keeps the replaced plan with its link and never repeats a session name", async () => {
  const made = await preview(); assert.equal(made.body.status, "preview", JSON.stringify(made.body).slice(0, 300)); assert.equal((await act({ action: "confirm", requestId: made.requestId })).status, 200);
  const now = state(), names = new Set(workoutsOf(personal.plan).map((w) => w.id)); assert.deepEqual(now.history.at(-1), personal.plan); assert.ok(workoutsOf(now.plan).every((w) => !names.has(w.id)));
  assert.equal(sql(`select count(*) from public.peki_activity_links where user_id='${A}';`), "1"); personal = now;
});
await test("way back: refused under an open health entry, saved once, both plans complete, also with the pilot switched off", async () => {
  sql(`${service}select public.peki_scientific_set_mode('off', 'synthetic');`);
  const back = returnToPreviousPlan(personal, activities, new Date().toISOString(), crypto.randomUUID()); assert.ok(back.ok); assert.ok(back.from > TODAY, "today was run already");
  sql(`${service}select public.peki_health_record('${A}', array['warning_signs']);`); assert.equal(failing(save(back.next, personal), ""), "MP409 medical_stop");
  sql(`${service}select public.peki_health_confirm('${A}', 'warning_signs', (select reported_at from public.peki_health_events where user_id='${A}' and closed_at is null));`.replace("set role service_role;\n", ""));
  const results = await Promise.all([parallel(save(back.next, personal)), parallel(save({ ...back.next, plan: { ...back.next.plan, planId: crypto.randomUUID() } }, personal))]);
  assert.equal(results.filter((r) => r.code === 0).length, 1, results.map((r) => r.err).join());
  const now = state(); assert.deepEqual(now.history, [...personal.history, personal.plan]); assert.deepEqual(now.history[0], legacy.plan);
  assert.ok(workoutsOf(now.plan).every((w) => w.status === "planned" && w.date > TODAY)); assert.equal(sql(`select count(*) from public.peki_activity_links where user_id='${A}';`), "1");
});
sql(`drop database if exists ${COPY};`, "postgres");
if (failures) { console.error(`${failures} case(s) failed`); process.exit(1); }
console.log("peki personal plan database checks passed");
