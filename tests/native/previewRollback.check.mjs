// Half-finished deployments and the rollback of the Personal Preview lock, against a DISPOSABLE local Supabase: the real
// functions of main from before the lock run next to the guarded ones on the same database. The order of the tests is the
// order of the rollback in docs/MOBILE_NATIVE.md.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { SCIENTIFIC_ENGINE_VERSION as ENGINE } from "../../shared/domain/peki/scientific/config.ts";
import { account, anon, bearer, claims, data, everything, lock, psql, screenshot, send, service, signIn, sleep, TABLES, url } from "./stackClient.mjs";

const guarded = JSON.parse(process.env.FUNCTION_PORTS), unguarded = JSON.parse(process.env.UNGUARDED_PORTS), FUNCTIONS = Object.keys(guarded);
const call = (ports, name, body, token) => send(`http://127.0.0.1:${ports[name]}/`, "POST", body, bearer(token));
const older = Number(process.env.OLDER_BOOKING_PORT); // current guard, booking code from before pull request 107
const SECOND = psql("-c", "select public.native_preview_status() ->> 'booking'") === "2"; // what the database of this run needs
const WRITES = {
  "award-activity": () => screenshot({ source: "manual" }),
  "garmin-personal": () => ({ action: "clear" }),
  "peki-adaptive": () => ({ action: "evaluate", trigger: "app_open" }),
  "peki-scientific": () => ({ action: "checkin", clientEngine: ENGINE, readiness: {} }),
};
const server = (method, path, body, headers = {}) => data(method, path, body, service, { apikey: service, ...headers });
const stored = (id) => Number(psql("-c", `select count(*) from public.activities where user_id='${id}'`));
const rollback = () => { try { psql("-f", "supabase/proposals/native_preview_readonly_rollback.sql"); return "done"; } catch (error) { return String(error.stderr); } };
const refused = async (token, id, what) => assert.deepEqual((({ status, body }) => [status, body?.code])(await data("PATCH", `profiles?id=eq.${id}`, { username: "x" }, token)), [403, "preview_read_only"], what);
const refresh = (session) => createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }).auth.refreshSession({ refresh_token: session.refresh_token });

// The project as the release check sees it: one address, each function guarded, unguarded or missing.
let gateway, address, deployed;
const everywhere = (ports) => Object.fromEntries(FUNCTIONS.map((name) => [name, ports[name]]));
const TOOL = new URL("../../native/tools/preview-protection.mjs", import.meta.url).pathname;
const protection = (mode, ...names) => protectionFrom(process.cwd(), mode, ...names);
async function protectionFrom(cwd, mode, ...names) {
  const child = spawn(process.execPath, [TOOL, mode, ...names], { cwd, env: { PATH: process.env.PATH, MYLVL_SUPABASE_URL: address, MYLVL_SUPABASE_PUBLISHABLE_KEY: anon, WAIT_SECONDS: "0" } });
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  const code = await new Promise((resolve) => { child.on("close", resolve); });
  assert.ok(!output.includes(anon), "no key in the log");
  return { allowed: code === 0, output };
}

let owner, preview, renewed, web;
before(async () => {
  deployed = everywhere(guarded);
  gateway = createServer(async (request, response) => {
    const name = request.url.match(/^\/functions\/v1\/([\w-]+)$/)?.[1];
    if (name && !deployed[name]) { response.writeHead(404).end(); return; }
    const answer = await fetch(name ? `http://127.0.0.1:${deployed[name]}/` : `${url}${request.url}`, { method: request.method, headers: name ? {} : { apikey: request.headers.apikey ?? "" } });
    const markers = ["x-mylvl-preview-guard", "x-mylvl-award-booking"].filter((header) => answer.headers.has(header)).map((header) => [header, answer.headers.get(header)]);
    response.writeHead(answer.status, Object.fromEntries(markers)).end(Buffer.from(await answer.arrayBuffer()));
  });
  await new Promise((resolve) => { gateway.listen(0, "127.0.0.1", resolve); });
  address = `http://127.0.0.1:${gateway.address().port}`;
  owner = await account("c0000000-0000-4000-8000-000000000002");
  preview = await signIn(owner); web = await signIn(owner);
  await lock(preview.access_token);
  assert.deepEqual(await lock(preview.access_token), { locked: true, readOnly: true });
  renewed = (await refresh(preview)).data.session;
});
after(() => gateway.close());

test("release check: only the complete, compatible and open protection is accepted", async () => {
  const complete = await protection("release");
  assert.ok(complete.allowed, complete.output);
  for (const name of FUNCTIONS) {
    deployed = { ...everywhere(guarded), [name]: unguarded[name] };
    const older = await protection("release");
    assert.ok(!older.allowed && older.output.includes(`${name}: the deployed version has no compatible guard (none)`), older.output);
    assert.ok(!(await protection("functions", name)).allowed);
    deployed = { ...everywhere(guarded), [name]: undefined };
    assert.ok(!(await protection("release")).allowed, `${name} missing`);
  }
  deployed = { ...everywhere(guarded), "garmin-personal": guarded["award-activity"] };
  assert.ok(!(await protection("release")).allowed, "another function answers");
  deployed = { ...everywhere(guarded), "delete-account": new URL(process.env.DELETE_FUNCTION_URL).port };
  assert.match((await protection("release")).output, /delete-account must not be deployed/);
  deployed = everywhere(guarded);
  for (const [change, undo, text] of [
    ["alter role authenticator reset pgrst.db_pre_request", "alter role authenticator set pgrst.db_pre_request = 'public.native_preview_guard'", /not active for the Data API/],
    ["alter function public.native_preview_status() rename to native_preview_status_away", "alter function public.native_preview_status_away() rename to native_preview_status", /no compatible write lock/],
  ]) {
    psql("-c", `${change}; notify pgrst, 'reload config'; notify pgrst, 'reload schema'`); await sleep(1500);
    try { for (const args of [["release"], ["deploy", ...FUNCTIONS]]) { const result = await protection(...args); assert.ok(!result.allowed); assert.match(result.output, text); } }
    finally { psql("-c", `${undo}; notify pgrst, 'reload config'; notify pgrst, 'reload schema'`); await sleep(1500); }
  }
  assert.ok((await protection("deploy", ...FUNCTIONS)).allowed);
});

const ride = () => screenshot({ source: "manual", type: "Cycling", distance: 20 + Math.round(Math.random() * 5000) / 100 });
/** Does this function really book for a normal session? An answer alone does not count, the stored activity does. */
async function books(port) {
  const count = stored(owner.id), result = await call({ "award-activity": port }, "award-activity", ride(), web.access_token);
  assert.equal(result.status === 200, stored(owner.id) === count + 1, JSON.stringify(result));
  return result.status === 200;
}

test("booking: the reported version is the one that really books, for every mix of function and database", async () => {
  for (const [port, source] of [[guarded["award-activity"], process.cwd()], [older, process.env.OLDER_BOOKING_SOURCE]]) {
    deployed = { ...everywhere(guarded), "award-activity": port };
    const works = await books(port), fits = [await protection("release"), await protection("functions", "award-activity"), await protectionFrom(source, "deploy", "award-activity")];
    assert.deepEqual(fits.map((answer) => answer.allowed), [works, works, works], fits.map((answer) => answer.output).join());
    assert.equal(works, port !== older || !SECOND, "only the older booking code on the newer database fails");
    if (!works) for (const answer of fits) assert.match(answer.output, /books in way 1, the database needs 2/);
    assert.ok((await protectionFrom(source, "deploy", "garmin-personal")).allowed, "the other functions do not depend on it");
  }
  deployed = everywhere(guarded);
});

test("booking: a database that is installed half or needs something else is refused, whatever the function reports", async () => {
  const closed = async (change, undo, text) => {
    psql("-c", change);
    try { for (const args of [["release"], ["functions", "award-activity"], ["deploy", "award-activity"]]) { const answer = await protection(...args); assert.ok(!answer.allowed, `${change}: ${args[0]}`); assert.match(answer.output, text); } }
    finally { psql("-c", undo); }
  };
  await closed("revoke execute on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) from service_role", "grant execute on function public.reserve_screenshot_activity_award(uuid,uuid,jsonb) to service_role", /the database needs unknown/);
  await closed("create function public.book_screenshot_v3() returns void language sql as 'select'", "drop function public.book_screenshot_v3()", /the database needs unknown/);
  if (SECOND) await closed("revoke execute on function public.book_screenshot_v2(uuid,jsonb,jsonb) from service_role", "grant execute on function public.book_screenshot_v2(uuid,jsonb,jsonb) to service_role", /the database needs unknown/);
  else {
    await closed("create table public.screenshot_evidence()", "drop table public.screenshot_evidence", /the database needs unknown/);
    await closed("create table public.screenshot_evidence(); create function public.reserve_before_evidence(uuid,uuid,jsonb) returns jsonb language sql as 'select null::jsonb'; create function public.book_screenshot_v2(uuid,jsonb,jsonb) returns jsonb language sql as 'select null::jsonb'; grant execute on function public.book_screenshot_v2(uuid,jsonb,jsonb) to service_role",
      "drop function public.book_screenshot_v2(uuid,jsonb,jsonb), public.reserve_before_evidence(uuid,uuid,jsonb); drop table public.screenshot_evidence", /books in way 1, the database needs 2/);
  }
  assert.ok((await protection("release")).allowed, "and accepted again");
});

test("half-finished deployment: while a preview is active, unguarded functions write for nobody", async () => {
  const start = everything();
  for (const token of [preview.access_token, renewed.access_token, web.access_token]) for (const name of FUNCTIONS) {
    const result = await call(unguarded, name, WRITES[name](), token);
    // An old version has its own words for the refusal of the database; what counts is that no row changes.
    if (name === "award-activity") assert.ok(result.status >= 500, `${name}: ${result.status}`);
  }
  assert.deepEqual(everything(), start);
  // Everything such a function could send: each table and each function of the service role, found in the database.
  const columns = Object.fromEntries(psql("-c", "select relname, attname from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attnum=1 where relnamespace='public'::regnamespace and relkind='r'").split("\n").map((line) => line.split("|")));
  const rpcs = psql("-F", "\t", "-c", `select p.proname, coalesce((select json_object_agg(a.name, null) from unnest(p.proargnames[1:p.pronargs]) a(name)), '{}') from pg_proc p
    where p.pronamespace='public'::regnamespace and p.prokind='f' and p.prorettype not in ('trigger'::regtype,'event_trigger'::regtype) and has_function_privilege('service_role', p.oid, 'execute') and p.provolatile='v' and p.proname <> 'native_preview_guard' order by 1`).split("\n").map((line) => line.split("\t"));
  let attempts = 0;
  const closed = (result, what) => { assert.deepEqual([result.status, result.body?.code], [503, "preview_guard_missing"], `${what}: ${result.status} ${JSON.stringify(result.body)}`); attempts += 1; };
  for (const table of TABLES) for (const [method, path, body] of [["POST", table, {}], ["PATCH", `${table}?${columns[table]}=not.is.null`, { [columns[table]]: null }], ["DELETE", `${table}?${columns[table]}=not.is.null`]]) closed(await server(method, path, body), `${method} ${table}`);
  for (const [name, args] of rpcs) closed(await server("POST", `rpc/${name}`, args), name);
  for (const version of ["0", "2", "", "1, 1"]) closed(await server("DELETE", "activities?id=not.is.null", undefined, { "x-mylvl-preview-guard": version }), `guard version "${version}"`);
  assert.deepEqual(everything(), start);
  assert.equal(attempts, 3 * TABLES.length + rpcs.length + 4, "nothing was skipped");
  assert.ok(rpcs.length > 10, String(rpcs.length));
  console.log(`${attempts} refused service-role writes: ${TABLES.length} tables x 3 + ${rpcs.length} functions + 4 versions`);
  assert.equal((await server("GET", "profiles?select=id&limit=1")).status, 200, "reading stays possible");
});

test("half-finished deployment: guarded functions and the Data API keep working for the web session", async () => {
  const start = stored(owner.id), result = await call(guarded, "award-activity", WRITES["award-activity"](), web.access_token);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(stored(owner.id), start + 1);
  assert.equal((await data("PATCH", `profiles?id=eq.${owner.id}`, { username: "Web" }, web.access_token)).status, 204);
  assert.equal((await call(guarded, "award-activity", WRITES["award-activity"](), renewed.access_token)).body.code, "preview_read_only");
});

test("rollback, step 0: taking the lock away is blocked while the preview is open", async () => {
  assert.match(rollback(), /rollback blocked: run select public\.native_preview_close/);
  await refused(renewed.access_token, owner.id, "still locked");
  for (const name of ["native_preview_open", "native_preview_close"]) for (const key of [anon, web.access_token, service]) assert.ok((await data("POST", `rpc/${name}`, {}, key)).status >= 400, `${name} is for the operator only`);
});

test("rollback, step 1: closing signs out every preview session, also one that locks itself at the same moment", async () => {
  const late = await Promise.all(Array.from({ length: 6 }, () => signIn(owner)));
  const locking = late.map((session) => lock(session.access_token));
  psql("-c", "select public.native_preview_close()");
  const answers = await Promise.all(locking);
  assert.equal(psql("-c", "select count(*) from public.native_preview_sessions p join auth.sessions a on a.id::text = p.session_id"), "0");
  for (const [at, session] of late.entries()) assert.equal(answers[at].locked === true, psql("-c", `select count(*) from auth.sessions where id='${claims(session.access_token).session_id}'`) === "0", "locked means signed out");
  const start = everything();
  for (const session of [preview, renewed]) {
    assert.ok((await refresh(session)).error, "cannot be refreshed");
    for (const ports of [guarded, unguarded]) for (const name of FUNCTIONS) assert.ok([401, 403].includes((await call(ports, name, WRITES[name](), session.access_token)).status), name);
    await refused(session.access_token, owner.id, "Data API until the token expires");
  }
  assert.equal((await lock((await signIn(owner)).access_token)).locked, undefined, "no new preview");
  assert.deepEqual(everything(), start);
  assert.match((await protection("release")).output, /The preview is closed/);
});

test("rollback, step 2: now older functions may return; the web session works, old preview tokens still do not", async () => {
  // With the database of pull request 107 an award-activity from before it books nothing any more, guarded or not. Closing
  // the preview does not change that, and the deployment check refuses this way back.
  for (const [port, source] of [[unguarded["award-activity"], process.env.UNGUARDED_SOURCE], [older, process.env.OLDER_BOOKING_SOURCE]]) {
    assert.equal(await books(port), !SECOND);
    const back = await protectionFrom(source, "deploy", "award-activity");
    assert.equal(back.allowed, !SECOND, back.output);
    if (SECOND) assert.match(back.output, /books in way 1, the database needs 2/);
  }
  assert.ok(await books(guarded["award-activity"]), "the compatible version books");
  assert.equal((await call(unguarded, "garmin-personal", { action: "clear" }, web.access_token)).status, 200);
  assert.equal((await call(unguarded, "peki-adaptive", { action: "status" }, web.access_token)).status, 200);
  assert.equal((await call(unguarded, "peki-scientific", { action: "status" }, web.access_token)).status, 200);
});

test("rollback, step 3: the database lock goes last, and only after the last preview token has expired", async () => {
  assert.match(rollback(), /rollback blocked until .*tokens of preview sessions are still valid/);
  psql("-c", "update public.native_preview_control set closed_at = now() - interval '2 hours'"); // stands in for waiting
  // A session that is signed in again must not be overlooked either.
  psql("-c", `insert into public.native_preview_sessions values ('${claims(web.access_token).session_id}', '${owner.id}', now(), 3600)`);
  assert.match(rollback(), /still signed in/);
  psql("-c", `delete from public.native_preview_sessions where session_id='${claims(web.access_token).session_id}'`);
  assert.equal(rollback(), "done");
  await sleep(1500);
  try {
    assert.match((await protection("release")).output, /not active for the Data API/);
    assert.throws(() => psql("-c", "select public.native_preview_open()"), /the write lock is not active/);
    assert.equal((await data("PATCH", `profiles?id=eq.${owner.id}`, { username: "After" }, web.access_token)).status, 204);
    for (const ports of [guarded, unguarded]) assert.equal((await call(ports, "garmin-personal", ports === guarded ? { action: "status" } : { action: "clear" }, web.access_token)).status, ports === guarded ? 403 : 200);
    const award = await call(guarded, "award-activity", { requestKey: randomUUID(), activity: {} }, web.access_token);
    assert.notEqual(award.status, 503, "guarded functions keep working without the Data API check");
  } finally {
    psql("-c", "alter role authenticator set pgrst.db_pre_request = 'public.native_preview_guard'; notify pgrst, 'reload config'"); await sleep(1500);
  }
  assert.match((await protection("release")).output, /The preview is closed/, "and it returns closed");
});
