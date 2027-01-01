// Stage A (supabase/migrations/20270102100000_peki_personal_plan.sql) on a DISPOSABLE PostgreSQL 17. DATABASE_URL: local database
// with the PEKI schema as in production, WITHOUT this migration; it is only the template, every part runs in a copy.
//  1. Guard: only the complete original and the complete migrated state are accepted, everything else stops with nothing changed.
//  2. Independence from pull request 101: functions that migration changes may be original or changed, before and after.
//  3. The real server core (server.ts) over the real database functions: switch, confirmation, replays, races, the way back, other users.
//     With the migration of pull request 101 in the repository both real migrations also run in both orders. It is found by its
//     manifest entry; expected but missing is an error, and only a checkout without pull request 101 leaves this case out.
// Synthetic data only; the approvals injected here exist in this process only.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { STAGE_A_APPROVALS, STAGE_A_BASE_CONDITIONS } from "../../shared/domain/peki/scientific/development.ts";
import { returnToPreviousPlan } from "../../shared/domain/peki/scientific/personalPlan.ts";
import { generateScientificPlan } from "../../shared/domain/peki/scientific/planner.ts";
import { workoutsOf } from "../../shared/domain/peki/scientific/revision.ts";
import { handleScientificAction, SERVER_PILOT_CONTEXT } from "../../shared/domain/peki/scientific/server.ts";
import { pekiAddDays, pekiLocalDay } from "../../shared/domain/peki/pekiRunEligibility.ts";
import { activityFromDatabaseRow } from "../../shared/domain/activity/activityRow.ts";
import { buildActivityTimeline } from "../../shared/domain/activity/activityTimeline.ts";
import { scientificDeps } from "../../supabase/functions/peki-scientific/handler.ts";
import { preparedMigration, QUALITY } from "../support/preparedMigration.mjs";

const { DATABASE_URL } = process.env, QUALITY_MIGRATION = preparedMigration(QUALITY);
console.log(QUALITY_MIGRATION ? `both orders: required, with ${QUALITY_MIGRATION.split("/").at(-1)}` : "both orders: not part of this checkout (no manifest entry and no file of pull request 101)");
if (!/^postgres(ql)?:\/\/[^@/]*@(127\.0\.0\.1|localhost):\d+\/\w+$/.test(DATABASE_URL ?? "")) throw new Error("only a local disposable database");
const FILE = new URL("../../supabase/migrations/20270102100000_peki_personal_plan.sql", import.meta.url).pathname;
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
  // The first run of each file must change something: otherwise the template already contains it and no order is tested.
  const results = [[FILE, QUALITY_MIGRATION], [QUALITY_MIGRATION, FILE]].map((order) => {
    copy(); let state = all();
    for (const [i, f] of [...order, ...order].entries()) {
      const r = migrate(false, f), now = all(), name = f.split("/").at(-1); assert.equal(r.code, 0, r.err);
      if (i < 2) assert.notEqual(now, state, `${name} changed nothing: the template database already contains it`); else assert.equal(now, state, `${name}: a second run changes something`);
      state = now;
    }
    console.log("     ran " + order.map((f) => f.split("/").at(-1)).join(" -> ")); return state;
  });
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
await test("P2-01: an account without a run gets no plan, with and without MED-S4-2", async () => {
  access("peki_scientific_set_personal_plan", B, true);
  for (const more of [[], ["MED-S4-2"]]) {
    const r = await handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, action: "preview", kind: "create", personal: true, profile, requestId: "req-no-runs-" + more.length }, { ...deps(B), developmentContext: () => ({ ...open(), approvals: new Set([...STAGE_A_APPROVALS, ...more]) }) });
    assert.deepEqual([r.body.status, r.body.reasons], ["not_allowed", ["NO_RUNS_RECORDED"]], "MED-S4-2: " + more.length);
  }
  assert.equal(sql(`select count(*) from public.peki_scientific_previews where user_id='${B}';`), "0");
});

// ------------------------------------------------------------------------------------------------- 4. the way back (P2-02)
const wayBack = (s = personal, runsNow = activities) => { const r = returnToPreviousPlan(s, runsNow, new Date().toISOString(), crypto.randomUUID()); assert.ok(r.ok, r.reason); return r; };
/** One attempt that never stays, whatever the answer: "" when it was accepted, otherwise code and message. */
const attempt = (role, text) => { const r = psql(COPY, ["-f", "-"], `${role}begin;\n${text}\nrollback;`); return r.code === 0 ? "" : (/ERROR: {2}(\w{5}: .*)/.exec(r.err)?.[1] ?? r.err).replace(": ", " "); };
const MISMATCH = "MP409 return_mismatch";
const PATHS = {
  "save path": [user(A), (next) => `select public.peki_save_coach_state(p_state => ${lit(next)}::jsonb, p_expected_state => (select state from public.peki_coach_state where user_id='${A}'));`],
  "table update": [user(A), (next) => `update public.peki_coach_state set state = ${lit(next)}::jsonb where user_id='${A}';`],
  "table upsert": [user(A), (next) => `insert into public.peki_coach_state(user_id, state) values ('${A}', ${lit(next)}::jsonb) on conflict (user_id) do update set state = excluded.state;`],
};
const refusedReturn = (cases) => { for (const [name, change] of cases) { const next = structuredClone(wayBack().next), units = workoutsOf(next.plan).filter((w) => w.kind !== "race"); change(next, units); for (const [path, [role, text]] of Object.entries(PATHS)) assert.match(attempt(role, text(next)), /^(MP409 return_mismatch|22023 PEKI plan identity)/, `${name}, ${path}: accepted`); } };
sql(`${service}select public.peki_scientific_set_mode('off', 'synthetic');`);
await test("P2-02: a manipulated way back is refused on every write path; the honest one is accepted", () => {
  for (const [path, [role, text]] of Object.entries(PATHS)) assert.equal(attempt(role, text(wayBack().next)), "", path);
  refusedReturn([
    ["999 minutes", (s, u) => { u[0].durationMinutes = 999; }], ["distance", (s, u) => { u[1].distanceKm += 0.1; }], ["pace", (s, u) => { u[0].paceSecondsPerKm = 200; }],
    ["intensity", (s, u) => { u[0].kind = "quality"; }], ["title", (s, u) => { u[0].title = "x"; }], ["date", (s, u) => { u[0].date = day(1 + 3 * 7); }], ["extra field", (s, u) => { u[0].note = "x"; }],
    ["added session", (s, u) => { s.plan.weeks[0].workouts.push({ ...u[0], id: "added" }); }], ["session twice", (s, u) => { s.plan.weeks[0].workouts.push({ ...u[0] }); }], ["removed session", (s) => { s.plan.weeks[1].workouts.pop(); }], ["removed week", (s) => { s.plan.weeks.pop(); }], ["empty plan", (s) => { s.plan.weeks = []; }],
    ["a past session again", (s) => { s.plan.weeks[0].workouts.unshift({ ...workoutsOf(legacy.plan)[0], status: "planned", feedback: undefined, linkedActivityId: undefined }); }],
    ["week summary", (s) => { s.plan.weeks[0].plannedKm = 200; }], ["profile", (s) => { s.plan.profile.eventDate = day(200); }], ["engine", (s) => { s.plan.engineVersion = "1.0.0"; }], ["session renamed", (s, u) => { u[0].id = "renamed"; u[0].durationMinutes = 999; }],
    ["another plan of the same account", (s) => { s.plan = { ...generatePekiPlan({ ...profile, currentWeeklyKm: 80, performanceResults: [], today: TODAY }) }; }],
    ["history changed", (s) => { s.history[0].weeks[0].workouts[0].durationMinutes = 999; }], ["history dropped", (s) => { s.history = s.history.slice(1); }], ["state field added", (s) => { s.extra = 1; }],
    ["identity of the archived plan", (s) => { s.plan.planId = legacy.plan.planId ?? s.history[0].planId; }], ["identity of the current plan", (s) => { s.plan.planId = personal.plan.planId; }], ["no identity", (s) => { delete s.plan.planId; }], ["created on another day", (s) => { s.plan.createdAt = "2020-01-01T08:00:00.000Z"; }],
  ].filter(([name]) => name !== "identity of the archived plan" || legacy.plan.planId));
  assert.deepEqual(state(), personal, "nothing was saved");
});
await test("P2-02: only the newest archived plan counts; other accounts cannot use or write it", () => {
  // A second, older plan of the previous engine in the archive: the way back leads to the newest one.
  const older = structuredClone({ ...generatePekiPlan({ ...profile, currentWeeklyKm: 45, performanceResults: [], today: day(-60) }), planId: crypto.randomUUID() }), stored = JSON.parse(JSON.stringify({ ...personal, history: [older, ...personal.history] }));
  const prepare = `set local session_replication_role = replica; update public.peki_coach_state set state = ${lit(stored)}::jsonb where user_id='${A}'; set local session_replication_role = origin;\n`;
  const write = (next) => attempt("", `${prepare}select set_config('request.jwt.claim.role','authenticated',true), set_config('request.jwt.claim.sub','${A}',true); set local role authenticated;\n${PATHS["save path"][1](next)}`);
  const right = wayBack(stored).next, wrong = wayBack({ ...stored, history: [older] }).next;
  assert.equal(write(right), ""); assert.equal(write({ ...wrong, history: right.history }), MISMATCH);
  // Another account: not the row of A, and nothing of A as its own first plan replacement.
  assert.equal(sql(`${user(B)}with x as (update public.peki_coach_state set state = ${lit(wayBack().next)}::jsonb where user_id='${A}' returning 1) select count(*) from x;`).split("\n").at(-1), "0"); assert.deepEqual(state(), personal);
  assert.match(attempt(user(B), `insert into public.peki_coach_state(user_id, state) values ('${A}', ${lit(wayBack().next)}::jsonb) on conflict (user_id) do update set state = excluded.state;`), /^42501/);
  assert.match(attempt("set role anon;\n", PATHS["save path"][1](wayBack().next)), /^42501/);
});
await test("P2-02: today's session follows the recorded runs exactly as in the app", () => {
  // Every kind of record of today: the database and selectPekiRuns must agree on whether today was run.
  const id = "e1e1e1e1-0000-4000-8000-000000000777", linked = activities[0].id, noon = TODAY + "T10:00:00.000Z";
  const clear = `delete from public.activities where user_id='${A}' and activity_date >= '${TODAY}T00:00:00Z'::timestamptz - interval '3 hours';`;
  const act = (o = {}) => { const r = { type: "running", status: "user_confirmed", minutes: 40, km: 6, source: "manual", meta: {}, date: noon, ...o }; return `insert into public.activities(id, user_id, activity_type, validation_status, activity_date, duration_minutes, distance_km, source, metadata) values ('${id}','${A}','${r.type}','${r.status}','${r.date}',${r.minutes},${r.km},'${r.source}',${lit(r.meta)}::jsonb);`; };
  const imp = (o = {}) => { const r = { type: "running", quality: "complete", link: null, dup: 0, award: "history_only", seconds: 2400, meters: 6000, ...o }; return `insert into public.garmin_activity_imports(user_id, provider_activity_id, activity_type, started_at, duration_seconds, distance_meters, data_quality, linked_activity_id, possible_duplicate_count, exp_award_status) values ('${A}','g-today','${r.type}','${noon}',${r.seconds},${r.meters},'${r.quality}',${r.link ? `'${r.link}'` : "null"},${r.dup},'${r.award}');`; };
  const cases = { nothing: "", run: act(), screenshot: act({ source: "screenshot" }), walk: act({ type: "walking" }), rejected: act({ status: "rejected" }), unverified: act({ status: "unverified" }), demo: act({ meta: { demo: true } }), "too fast": act({ km: 30 }), "too long": act({ minutes: 700 }), "no distance": act({ km: "null" }), camera: act({ source: "camera" }), "garmin activity alone": act({ source: "garmin", status: "provider_verified" }),
    "yesterday late": act({ date: new Date(Date.parse(noon) - 864e5).toISOString() }), garmin: imp(), "garmin walk": imp({ type: "walking" }), "garmin partial": imp({ quality: "partial" }), "garmin duplicate": imp({ dup: 1 }), "garmin review": imp({ award: "duplicate_review" }), "garmin too short": imp({ meters: 100 }),
    "linked, complete": act() + imp({ link: id, dup: 1 }), "linked, partial": act() + imp({ link: id, quality: "partial" }), "garmin source, linked": act({ source: "garmin", status: "provider_verified" }) + imp({ link: id }), "same run twice": act() + imp() };
  // The plan without the session completed today, so only the records decide.
  const plain = structuredClone(personal); for (const w of workoutsOf(plain.plan)) if (w.date === TODAY) { w.status = "planned"; delete w.linkedActivityId; delete w.feedback; }
  const session = workoutsOf(plain.history[0]).find((w) => w.date > TODAY && w.kind !== "race"), today = { ...session, id: "today-open", date: TODAY }; plain.history[0].weeks.find((w) => w.workouts.some((x) => x.id === session.id)).workouts.push(today);
  const prepare = `set local session_replication_role = replica; ${clear} delete from public.peki_activity_links where user_id='${A}'; update public.peki_coach_state set state = ${lit(plain)}::jsonb where user_id='${A}'; set local session_replication_role = origin;\n`;
  const seen = new Set();
  for (const [name, rows] of Object.entries(cases)) {
    const basis = value(sql(`begin;\n${prepare}${rows}\nselect jsonb_build_object('a', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from public.activities a where user_id='${A}'), 'i', (select coalesce(jsonb_agg(to_jsonb(g)), '[]') from public.garmin_activity_imports g where user_id='${A}'));`).split("\n").at(-1));
    const list = buildActivityTimeline(basis.a.map((r) => activityFromDatabaseRow(r)), basis.i), app = wayBack(plain, list), ran = app.from > TODAY, other = wayBack(plain, ran ? list.filter((a) => pekiLocalDay(a.date) !== TODAY) : [...list, { ...runs[0], id: "x", type: "Running", date: noon }]); seen.add(ran); assert.notEqual(other.from, app.from, name);
    const write = (next) => attempt("", `${prepare}${rows}\nselect set_config('request.jwt.claim.role','authenticated',true), set_config('request.jwt.claim.sub','${A}',true); set local role authenticated;\n${PATHS["save path"][1](next)}`);
    assert.equal(write(app.next), "", `${name}: what the app offers`); assert.equal(write(other.next), MISMATCH, `${name}: the other day`);
  }
  assert.equal(seen.size, 2); void linked;
});
await test("P2-02: way back with the pilot off and the grant withdrawn: health entries refuse it, one of several requests is saved, nothing is lost", async () => {
  access("peki_scientific_set_grant", A, false); assert.deepEqual(ask(user(A), "public.peki_scientific_status()"), { mode: "off", granted: false, opted_in: false, personal_plan: false });
  const back = wayBack(); assert.ok(back.from > TODAY, "today was run already");
  for (const kind of ["warning_signs", "medical_advice", "illness", "pain"]) {
    sql(`${service}select public.peki_health_record('${A}', array['${kind}']);`); assert.equal(failing(save(back.next, personal), ""), "MP409 medical_stop", kind);
    sql(`${service}select public.peki_health_confirm('${A}', '${kind}', (select reported_at from public.peki_health_events where user_id='${A}' and closed_at is null));`.replace("set role service_role;\n", ""));
  }
  // Preview opened before a feedback was saved on another device: stale, whichever expected state is sent.
  const stale = structuredClone(personal); workoutsOf(stale.plan).at(-2).status = "missed"; assert.match(failing(save(back.next, stale), ""), /^MP409/);
  const others = Array.from({ length: 3 }, () => ({ ...back.next, plan: { ...back.next.plan, planId: crypto.randomUUID() } })), forged = structuredClone(back.next); workoutsOf(forged.plan)[0].durationMinutes = 999;
  const links = sql(`select jsonb_agg(to_jsonb(l) order by l.workout_id) from public.peki_activity_links l where user_id='${A}';`);
  const results = await Promise.all([forged, back.next, ...others].map((next) => parallel(save(next, personal))));
  assert.notEqual(results[0].code, 0, "the manipulated one"); assert.equal(results.filter((r) => r.code === 0).length, 1, results.map((r) => r.err).join());
  const now = state(); assert.deepEqual(now.history, [...personal.history, personal.plan]); assert.deepEqual(now.history[0], legacy.plan);
  assert.ok(workoutsOf(now.plan).every((w) => w.status === "planned" && w.date > TODAY)); assert.equal(sql(`select jsonb_agg(to_jsonb(l) order by l.workout_id) from public.peki_activity_links l where user_id='${A}';`), links);
  const ids = [now.plan, ...now.history].map((p) => p.planId); assert.equal(new Set(ids).size, ids.length, "an identity of its own");
  assert.match(failing(save(back.next, personal), ""), /^MP409 PEKI state changed/, "the same request again"); assert.deepEqual(state(), now);
  // A run stays with the plan it was recorded in.
  const linkedRun = JSON.parse(links)[0].activity_id; assert.notEqual(attempt(user(A), `select public.peki_complete_linked_workout('${linkedRun}', '${workoutsOf(now.plan)[0].id}', '{"rpe":3,"recovery":"normal","pain":"none"}'::jsonb);`), "", "a second assignment");
});
await test("P2-02: plans of the previous engine are created, replaced and followed as before", () => {
  const fresh = (weekly) => JSON.parse(JSON.stringify(generatePekiPlan({ ...profile, currentWeeklyKm: weekly, performanceResults: [], today: TODAY })));
  // After the way back, and for an account that never had a scientific plan.
  const now = state(), next = { ...now, plan: fresh(35), history: [...now.history, now.plan] }; sql(save(next, now)); assert.deepEqual(state(), next);
  const missed = structuredClone(next); workoutsOf(missed.plan)[0].status = "missed"; sql(save(missed, next)); assert.deepEqual(state(), missed);
  const first = { schemaVersion: 1, history: [], plan: fresh(20) }; sql(save(first, null, B)); const second = { ...first, plan: fresh(25), history: [first.plan] }; sql(save(second, first, B)); assert.deepEqual(state(B), second);
  // A scientific plan with no way back (event of the previous plan over, or no previous plan): a new plan of the previous engine may follow.
  for (const history of [[], [{ ...legacy.plan, profile: { ...legacy.plan.profile, eventDate: day(-1) } }]]) {
    const stored = { ...personal, history }, prepare = `set local session_replication_role = replica; update public.peki_coach_state set state = ${lit(stored)}::jsonb where user_id='${A}'; set local session_replication_role = origin;\nselect set_config('request.jwt.claim.role','authenticated',true), set_config('request.jwt.claim.sub','${A}',true); set local role authenticated;\n`;
    assert.equal(attempt("", prepare + PATHS["save path"][1]({ ...stored, plan: fresh(30), history: [...history, personal.plan] })), "");
  }
});
sql(`drop database if exists ${COPY};`, "postgres");
if (failures) { console.error(`${failures} case(s) failed`); process.exit(1); }
console.log("peki personal plan database checks passed");
