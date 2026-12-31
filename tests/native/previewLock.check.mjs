// Personal Preview write lock against a DISPOSABLE local Supabase (run-stack-checks.sh): the real auth server, Data API,
// database and all four Edge Functions. The preview session is used directly, as a manipulated app would use it.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { SCIENTIFIC_ENGINE_VERSION } from "../../shared/domain/peki/scientific/config.ts";
import { PREVIEW_READ_ACTIONS } from "../../supabase/functions/_shared/previewLock.ts";

const { SUPABASE_URL: url, SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service, DATABASE_URL: database, JWT_SECRET: secret, GARMIN_OWNER_USER_ID: ownerId, OFFLINE_FUNCTION_URL: offline } = process.env;
for (const address of [url, database, offline]) assert.equal(new URL(address ?? "https://missing").hostname, "127.0.0.1", "Only a disposable local Supabase.");
const ports = JSON.parse(process.env.FUNCTION_PORTS), FUNCTIONS = Object.keys(ports);
const ORIGIN = "https://mylvl-chi.vercel.app", PASSWORD = "Synthetic-Pass-1", ENGINE = SCIENTIFIC_ENGINE_VERSION;
const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const psql = (...args) => execFileSync("psql", [database, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", ...args], { encoding: "utf8" }).trim();
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const claims = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url"));
const signed = (payload, key = secret) => { const text = `${part({ alg: "HS256", typ: "JWT" })}.${part(payload)}`; return `${text}.${createHmac("sha256", key).update(text).digest("base64url")}`; };

/** Fingerprint of every row of every MYLVL table and of the accounts; the lock table itself is the only exception. */
const TABLES = psql("-c", "select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and relname<>'native_preview_sessions' order by 1").split("\n");
const everything = () => Object.fromEntries(psql("-c", TABLES.map((table) => `select '${table}', count(*), md5(coalesce(string_agg(t::text, '|' order by t::text), '')) from public.${table} t`).join(" union all ")).split("\n").map((line) => [line.split("|")[0], line]));

async function account(id) {
  const email = `lock-${randomUUID()}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ ...(id ? { id } : {}), email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  psql("-v", `user=${data.user.id}`, "-f", "tests/native/account-seed.sql");
  return { id: data.user.id, email };
}
async function signIn({ email }) {
  const { data, error } = await createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }).auth.signInWithPassword({ email, password: PASSWORD });
  assert.ifError(error);
  return data.session;
}
const answer = async (response) => { const text = await response.text(); let body = text; try { body = JSON.parse(text); } catch { /* no JSON */ } return { status: response.status, body, headers: response.headers }; };
const send = async (address, method, body, headers) => answer(await fetch(address, { method, headers: { "content-type": "application/json", origin: ORIGIN, ...headers }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }));
const bearer = (token) => (token ? { authorization: `Bearer ${token}` } : {});
const call = (name, body, token, headers = {}) => send(`http://127.0.0.1:${ports[name]}/`, "POST", body, { ...bearer(token), ...headers });
const data = (method, path, body, token, headers = {}) => send(`${url}/rest/v1/${path}`, method, body, { apikey: anon, ...bearer(token), ...headers });
const lock = async (token) => (await data("POST", "rpc/native_preview_lock", {}, token)).body;
async function preview(who) {
  const session = await signIn(who);
  assert.deepEqual(await lock(session.access_token), { locked: true, readOnly: false });
  assert.deepEqual(await lock(session.access_token), { locked: true, readOnly: true });
  return session;
}
const screenshot = (change = {}) => { const key = randomUUID(); return { requestKey: key, activity: { type: "Running", date: new Date(Date.now() - 36e5 * 5).toISOString(), duration: 30, distance: 5, source: "screenshot", sourceKey: key, screenshotConfirmed: true, proofDigest: key.replaceAll("-", "").repeat(2), demo: false, ...change } }; };
const refused = (result, what) => {
  assert.deepEqual([result.status, result.body?.code], [403, "preview_read_only"], `${what}: ${result.status} ${JSON.stringify(result.body)}`);
  assert.equal(result.headers.get("access-control-allow-origin"), result.headers.get("access-control-allow-origin") === "*" ? "*" : ORIGIN, `${what}: CORS`);
};

const EDGE_WRITES = {
  "award-activity": [() => screenshot(), () => ({ ...screenshot(), action: "status" }), () => screenshot({ source: "manual" }), () => screenshot({ source: "nose_counter", type: "pushups" }), () => ({}), () => "not json", () => "[]", () => "null"],
  "garmin-personal": [() => ({ action: "sync", fromDate: "2026-12-01", untilDate: "2026-12-02" }), () => ({ action: "clear" }), () => ({ action: "link", providerActivityId: "x", activityId: randomUUID() }),
    () => ({ action: "award_pending", confirmAward: true, providerActivityIds: ["x"] }), () => ({ action: ["status"] }), () => ({ action: "STATUS" }), () => ({}), () => "not json", () => '{"action":"status","action":"clear"}'],
  "peki-adaptive": [() => ({ action: "evaluate", trigger: "app_open" }), () => ({ action: "revert", eventId: randomUUID() }), () => ({ action: "constructor" }), () => "not json"],
  "peki-scientific": [() => ({ action: "preview", kind: "create", requestId: "synthetic-request-1", clientEngine: ENGINE }), () => ({ action: "confirm", requestId: "synthetic-request-1", clientEngine: ENGINE }),
    () => ({ action: "checkin", clientEngine: ENGINE, readiness: {} }), () => ({ action: "health_confirm", clientEngine: ENGINE, kind: "illness", reportedAt: new Date().toISOString(), confirmed: true }), () => "not json"],
};
const readBody = (name, action) => (name === "peki-scientific" && action !== "status" ? { action, clientEngine: ENGINE } : { action });
const writeEverywhere = (token, headers) => FUNCTIONS.flatMap((name) => EDGE_WRITES[name].map(async (body, at) => [await call(name, body(), token, headers), `${name} #${at}`]));

let owner, other, locked, web;
before(async () => { owner = await account(ownerId); other = await account(); locked = await preview(owner); web = await signIn(owner); });

test("Edge Functions: every write of the preview session is refused, every reading action answers, no row changes", async () => {
  const start = everything();
  for (const [result, what] of await Promise.all(writeEverywhere(locked.access_token))) refused(result, what);
  for (const name of FUNCTIONS) for (const action of PREVIEW_READ_ACTIONS[name]) {
    const result = await call(name, readBody(name, action), locked.access_token);
    // package2 answers 403 not_enabled for an account without pilot access: the function's own answer, not the lock.
    assert.ok(result.status === 200 || (action === "package2" && result.body.error === "not_enabled"), `${name} ${action}: ${result.status} ${JSON.stringify(result.body)}`);
    assert.notEqual(result.body.code, "preview_read_only");
  }
  assert.deepEqual(everything(), start);
});

test("Edge Functions: other spellings of the token do not get around the lock", async () => {
  const start = everything(), token = locked.access_token;
  for (const authorization of [token, `bearer ${token}`, `Bearer  ${token}`, `Bearer ${token} `]) for (const name of FUNCTIONS) {
    const result = await call(name, EDGE_WRITES[name][0](), null, { authorization });
    assert.ok([401, 403].includes(result.status), `${name} "${authorization.slice(0, 8)}": ${result.status}`);
  }
  refused(await call("garmin-personal", { action: "clear" }, null, { authorization: token }), "token without the word Bearer");
  for (const method of ["PUT", "PATCH", "DELETE"]) for (const name of FUNCTIONS) assert.equal((await send(`http://127.0.0.1:${ports[name]}/`, method, EDGE_WRITES[name][0](), bearer(token))).status, 405);
  // A changed session name breaks the signature: the lock is not found, the handler refuses the token.
  const [head, , signature] = token.split(".");
  for (const forged of [`${head}.${part({ ...claims(token), session_id: randomUUID() })}.${signature}`, signed({ ...claims(token), session_id: randomUUID() }, "another-key"), `${head}.${part({ ...claims(token), session_id: undefined })}.${signature}`])
    for (const name of FUNCTIONS) assert.equal((await call(name, EDGE_WRITES[name][0](), forged)).status, 401, name);
  assert.deepEqual(everything(), start);
});

test("Data API: every table and every function that may write is refused with 403, reading works", async () => {
  const start = everything(), token = locked.access_token;
  const columns = Object.fromEntries(psql("-c", `select relname, attname from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attnum=1 where relnamespace='public'::regnamespace and relkind='r'`).split("\n").map((line) => line.split("|")));
  let attempts = 0;
  for (const table of [...TABLES, "native_preview_sessions"]) for (const [method, path, body] of [["POST", table, {}], ["PATCH", `${table}?${columns[table]}=not.is.null`, { [columns[table]]: null }], ["DELETE", `${table}?${columns[table]}=not.is.null`]]) {
    refused(await data(method, path, body, token, { prefer: "return=representation" }), `${method} ${table}`); attempts += 1;
  }
  refused(await data("POST", "profiles?on_conflict=id", { id: owner.id, username: "x" }, token, { prefer: "resolution=merge-duplicates" }), "upsert");
  // Every function the account may execute, by what the database says about it – not by a list kept here.
  const rpcs = psql("-F", "\t", "-c", `select p.proname, p.provolatile, coalesce((select json_object_agg(a.name, null) from unnest(p.proargnames[1:p.pronargs]) a(name)), '{}') from pg_proc p
    where p.pronamespace='public'::regnamespace and p.prokind='f' and p.prorettype not in ('trigger'::regtype,'event_trigger'::regtype) and has_function_privilege('authenticated', p.oid, 'execute')
      and p.proname not in ('native_preview_guard','native_preview_lock') order by 1`).split("\n").map((line) => line.split("\t"));
  const volatile = rpcs.filter(([, kind]) => kind === "v"), reading = rpcs.filter(([, kind]) => kind !== "v");
  for (const known of ["archive_my_ended_seasons", "peki_save_coach_state", "peki_complete_linked_workout", "peki_scientific_set_opt_in"]) assert.ok(volatile.some(([name]) => name === known), known);
  for (const [name, , args] of volatile) { refused(await data("POST", `rpc/${name}`, args, token), `rpc ${name}`); attempts += 1; }
  for (const known of ["get_my_progression_stats", "peki_health_status", "peki_scientific_status", "peki_read_activity_basis"]) assert.ok(reading.some(([name]) => name === known), known);
  for (const name of ["get_my_progression_stats", "peki_health_status", "peki_scientific_status"]) assert.equal((await data("POST", `rpc/${name}`, {}, token)).status, 200, name);
  assert.ok((await data("GET", "rpc/archive_my_ended_seasons", undefined, token)).status >= 400, "a writing function by GET");
  for (const table of ["profiles", "activities", "experience_transactions", "peki_coach_state"]) { const result = await data("GET", `${table}?select=*`, undefined, token); assert.equal(result.status, 200); assert.ok(result.body.length > 0, table); }
  assert.ok((await send(`${url}/graphql/v1`, "POST", { query: "mutation { deleteFromactivitiesCollection(atMost: 9) { affectedCount } }" }, { apikey: anon, ...bearer(token) })).status >= 400);
  assert.deepEqual(everything(), start);
  console.log(`${attempts} refused Data API writes`);
});

test("the database refuses even without the clear answer: read-only transaction, no way back", () => {
  const session = claims(locked.access_token).session_id;
  const attempt = (sql) => { try { psql("-c", `begin; set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ session_id: session, sub: owner.id, role: "authenticated" })}', true), set_config('request.method', 'GET', true); select public.native_preview_guard(); ${sql}; commit;`); return "written"; } catch (error) { return String(error.stderr); } };
  for (const sql of [`update public.profiles set username='x' where id='${owner.id}'`, "select public.archive_my_ended_seasons()"]) assert.match(attempt(sql), /read-only transaction/);
  assert.match(attempt("set transaction read write"), /read-write mode/);
  assert.match(attempt("select set_config('transaction_read_only', 'off', true)"), /read-write mode/);
});

test("refresh, restart and sign-out keep the lock; only a new sign-in is a new session", async () => {
  const session = await preview(other);
  let token = session.access_token, refresh = session.refresh_token;
  for (let round = 0; round < 2; round += 1) {
    const { data: renewed, error } = await createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }).auth.refreshSession({ refresh_token: refresh });
    assert.ifError(error);
    ({ access_token: token, refresh_token: refresh } = renewed.session);
    assert.equal(claims(token).session_id, claims(session.access_token).session_id);
    refused(await data("PATCH", `profiles?id=eq.${other.id}`, { username: "x" }, token), "Data API after a refresh");
    refused(await call("award-activity", screenshot(), token), "award after a refresh");
    assert.deepEqual(await lock(token), { locked: true, readOnly: true });
  }
  await send(`${url}/auth/v1/logout?scope=local`, "POST", undefined, { apikey: anon, ...bearer(token) });
  refused(await call("award-activity", screenshot(), token), "a kept token after the sign-out");
  assert.equal((await data("PATCH", `profiles?id=eq.${other.id}`, { username: "Fresh" }, (await signIn(other)).access_token)).status, 204);
});

test("missing, expired and broken sessions", async () => {
  const start = everything();
  const past = Math.floor(Date.now() / 1000) - 7200;
  const expired = (session) => signed({ ...claims(session.access_token), iat: past - 3600, exp: past });
  for (const name of FUNCTIONS) for (const [what, token] of [["missing", null], ["garbage", "a.b.c"], ["anon key", anon], ["expired", expired(web)]]) {
    const result = await call(name, EDGE_WRITES[name][0](), token);
    assert.equal(result.status, 401, `${name} ${what}: ${JSON.stringify(result.body)}`);
    assert.equal(result.headers.get("access-control-allow-origin"), ORIGIN, `${name} ${what}: CORS`);
  }
  assert.ok([401, 403].includes((await call("award-activity", screenshot(), expired(locked))).status));
  assert.equal((await data("PATCH", `profiles?id=eq.${owner.id}`, { username: "x" }, expired(web))).status, 401);
  assert.ok((await data("PATCH", `profiles?id=eq.${owner.id}`, { username: "x" }, null)).status >= 400);
  assert.ok((await data("POST", "rpc/native_preview_lock", {}, null)).status >= 400, "only signed-in users lock");
  assert.deepEqual(everything(), start);
});

test("other users: neither visible, nor writable, nor locked by this preview", async () => {
  const foreign = await signIn(other), token = locked.access_token;
  for (const table of ["activities", "peki_coach_state", "experience_transactions"]) assert.deepEqual((await data("GET", `${table}?user_id=eq.${other.id}`, undefined, token)).body, [], table);
  assert.equal((await data("GET", "native_preview_sessions", undefined, foreign.access_token)).status, 403);
  assert.ok((await data("POST", "rpc/native_preview_is_locked", { p_session_id: claims(token).session_id }, foreign.access_token)).status >= 400);
  assert.deepEqual((await data("PATCH", `profiles?id=eq.${owner.id}`, { username: "x" }, foreign.access_token, { prefer: "return=representation" })).body, []);
  assert.match((await call("garmin-personal", { action: "status" }, foreign.access_token)).body.error, /restricted/);
  assert.ok([200, 202].includes((await call("award-activity", screenshot(), foreign.access_token)).status), "not locked");
});

test("the web session of the same account works as before: EXP, plan, Garmin and Coach Peki", async () => {
  const token = web.access_token, experience = () => Number(psql("-c", `select coalesce(sum(exp_amount),0) from public.experience_transactions where user_id='${owner.id}'`));
  const start = experience(), body = screenshot();
  const [first, second] = await Promise.all([call("award-activity", body, token), call("award-activity", body, token)]);
  if (first.status === 202) { // with PR #107 a screenshot waits for an independent review; the check stands in for the reviewer
    assert.deepEqual([first.body, second.body], Array(2).fill({ status: "evidence_review", xp: 0 }));
    psql("-c", `update public.screenshot_evidence set approved=submitted where user_id='${owner.id}' and digest='${body.activity.proofDigest}'`);
  } else assert.deepEqual([first.status, second.status], [200, 200], JSON.stringify([first.body, second.body]));
  assert.equal((await call("award-activity", body, token)).body.xp, 500);
  assert.equal(experience() - start, 500, "booked once");
  assert.equal(first.headers.get("access-control-allow-origin"), ORIGIN);
  const saved = (await data("GET", "peki_coach_state?select=state", undefined, token)).body[0].state;
  assert.equal((await data("POST", "rpc/peki_save_coach_state", { p_state: saved, p_expected_state: saved }, token)).status, 200);
  assert.equal((await data("PATCH", `profiles?id=eq.${owner.id}`, { username: "Web" }, token)).status, 204);
  assert.equal((await data("POST", "rpc/archive_my_ended_seasons", {}, token)).status, 200);
  assert.equal((await call("garmin-personal", { action: "status" }, token)).body.configured, false);
  assert.equal((await call("garmin-personal", { action: "preview_awards" }, token)).body.readOnly, true);
  assert.equal((await call("garmin-personal", { action: "sync", fromDate: "2026-12-01", untilDate: "2026-12-02" }, token)).body.code, "configuration_missing", "reached the function; no Garmin key here, so no request to Garmin");
  assert.equal((await call("peki-adaptive", { action: "status" }, token)).body.enabled, true);
  assert.equal((await call("peki-adaptive", { action: "evaluate", trigger: "app_open" }, token)).body.status, "no_plan");
  assert.equal((await call("peki-scientific", { action: "status" }, token)).body.active, false);
  assert.equal((await call("peki-scientific", { action: "preview", kind: "create", requestId: "synthetic-request-1", clientEngine: ENGINE }, token)).body.error, "not_enabled", "the scientific lock is unchanged");
});

test("many requests at once: nothing slips through, the web session is not slowed down or blocked", async () => {
  const fresh = await signIn(owner), token = fresh.access_token;
  assert.ok((await Promise.all(Array.from({ length: 12 }, () => lock(token)))).every((result) => result.locked === true), "parallel locking");
  const activities = () => psql("-c", `select count(*) from public.activities where user_id='${owner.id}'`), start = activities();
  const writes = Array.from({ length: 4 }, () => [...writeEverywhere(token), ...["a", "b", "c"].map(async (name) => [await data("PATCH", `profiles?id=eq.${owner.id}`, { username: name }, token), "profile"])]).flat();
  const reads = Array.from({ length: 10 }, () => data("GET", "activities?select=id", undefined, web.access_token));
  for (const [result, what] of await Promise.all(writes)) refused(result, what);
  for (const result of await Promise.all(reads)) assert.equal(result.status, 200);
  assert.equal(activities(), start);
  assert.equal(psql("-c", `select username from public.profiles where id='${owner.id}'`), "Web");
});

test("CORS: refusals are readable for the allowed origins only, the preflight still answers", async () => {
  for (const name of FUNCTIONS) {
    const refusal = await call(name, EDGE_WRITES[name][0](), locked.access_token);
    for (const header of ["access-control-allow-origin", "access-control-allow-headers", "access-control-allow-methods", "vary", "content-type"]) assert.ok(refusal.headers.get(header), `${name} ${header}`);
    assert.equal((await call(name, EDGE_WRITES[name][0](), locked.access_token, { origin: "https://evil.example" })).headers.get("access-control-allow-origin"), null);
    const preflight = await send(`http://127.0.0.1:${ports[name]}/`, "OPTIONS");
    assert.deepEqual([preflight.status, preflight.headers.get("access-control-allow-origin")], [204, ORIGIN]);
  }
});

test("lock lookup out of order: nobody writes, reading actions still answer, everything recovers", async () => {
  const start = everything();
  const closed = (result, what) => { assert.deepEqual([result.status, result.body.code, result.headers.get("access-control-allow-origin")], [503, "preview_lock_unavailable", ORIGIN], what); };
  closed(await send(offline, "POST", screenshot(), bearer(web.access_token)), "database unreachable");
  const outage = async (broken, repaired, check) => { psql("-c", broken); try { await sleep(1500); await check(); } finally { psql("-c", repaired); await sleep(1500); } };
  await outage("revoke execute on function public.native_preview_is_locked(text) from service_role", "grant execute on function public.native_preview_is_locked(text) to service_role", async () => {
    for (const session of [locked, web]) for (const name of FUNCTIONS) closed(await call(name, EDGE_WRITES[name][0](), session.access_token), name);
    assert.equal((await call("garmin-personal", { action: "status" }, locked.access_token)).status, 200);
  });
  await outage("alter function public.native_preview_is_locked(text) rename to native_preview_gone; notify pgrst, 'reload schema'", "alter function public.native_preview_gone(text) rename to native_preview_is_locked; notify pgrst, 'reload schema'", async () => {
    closed(await call("award-activity", screenshot(), locked.access_token), "not installed");
  });
  await outage("alter table public.native_preview_sessions rename to native_preview_away", "alter table public.native_preview_away rename to native_preview_sessions", async () => {
    for (const session of [locked, web]) assert.ok((await data("PATCH", `profiles?id=eq.${owner.id}`, { username: "x" }, session.access_token)).status >= 400, "Data API");
    closed(await call("award-activity", screenshot(), web.access_token), "award");
  });
  assert.deepEqual(everything(), start);
  refused(await call("award-activity", screenshot(), locked.access_token), "locked again");
  assert.equal((await data("PATCH", `profiles?id=eq.${owner.id}`, { username: "Back" }, web.access_token)).status, 204);
});
