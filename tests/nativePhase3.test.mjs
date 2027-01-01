// Native apps, phase 3 (docs/MOBILE_NATIVE.md): write lock in the Edge Functions and conditions of the release workflow.
// The same lock against the real database, Data API and functions: tests/native/previewLock.check.mjs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { test } from "node:test";
import { deployProblems, functionProblems, GUARD_VERSION, PREVIEW_FUNCTIONS, releaseProblems } from "../native/tools/preview-protection.mjs";
import { approvalProblems, PREVIEW_LOCK_MIGRATION, valueProblems } from "../native/tools/release-gate.mjs";
import { SCIENTIFIC_ENGINE_VERSION } from "../shared/domain/peki/scientific/config.ts";
import { handleScientificAction } from "../shared/domain/peki/scientific/server.ts";
import { readOnlyDecision } from "../src/native/networkFetch.ts";
import { BOOKING_HEADER, bookingVersion } from "../supabase/functions/_shared/awardBooking.js";
import { PREVIEW_GUARD_HEADER, PREVIEW_GUARD_VERSION, PREVIEW_READ_ACTIONS, withPreviewLock } from "../supabase/functions/_shared/previewLock.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";
import { NOW, observedBase, profile } from "./support/scientificFixtures.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const FUNCTIONS = ["award-activity", "delete-account", "garmin-personal", "peki-adaptive", "peki-scientific"];
const ORIGIN = "https://mylvl-chi.vercel.app";
const token = (claims) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x`;
const post = (authorization, body, origin = ORIGIN) => new Request("https://p.test/", { method: "POST", headers: { ...(authorization ? { Authorization: authorization } : {}), Origin: origin }, body });
function guarded(name, isLocked) {
  const reached = [];
  return { reached, call: withPreviewLock(name, async (request) => { reached.push(await request.text()); return new Response("{}"); }, { isLocked }) };
}
const refusal = async (response) => [response.status, (await response.json()).code, response.headers.get("access-control-allow-origin")];

test("a locked session reaches reading actions only; everything unknown counts as writing", async () => {
  for (const name of FUNCTIONS) {
    let asked = 0;
    const { reached, call } = guarded(name, async () => { asked += 1; return true; }), session = `Bearer ${token({ session_id: "s" })}`;
    for (const action of PREVIEW_READ_ACTIONS[name]) assert.equal((await call(post(session, JSON.stringify({ action })))).status, 200, `${name} ${action}`);
    assert.deepEqual([reached.length, asked], [PREVIEW_READ_ACTIONS[name].length, 0], "reading costs no lookup");
    for (const body of ["{}", "null", "[]", "not json", "", '{"action":"toString"}', '{"action":["status"]}', '{"action":"status","action":"sync"}', '{"action":"some-later-action"}', '{"action":"STATUS"}'])
      assert.deepEqual(await refusal(await call(post(session, body))), [403, "preview_read_only", ORIGIN], `${name} ${body}`);
    assert.equal(reached.length, PREVIEW_READ_ACTIONS[name].length);
  }
  const unknown = guarded("some-later-function", async () => true);
  assert.equal((await unknown.call(post(`Bearer ${token({ session_id: "s" })}`, '{"action":"status"}'))).status, 403);
});

test("the reading actions are the same in the app and on the server", () => {
  assert.deepEqual(PREVIEW_READ_ACTIONS, { "award-activity": [], "delete-account": [], "garmin-personal": ["status", "preview_awards"], "peki-adaptive": ["status", "preview"], "peki-scientific": ["status", "package2"] });
  const actions = ["status", "preview_awards", "preview", "package2", "sync", "clear", "link", "award_pending", "evaluate", "revert", "confirm", "checkin", "health_confirm", "delete"];
  for (const name of FUNCTIONS) for (const action of actions)
    assert.equal(readOnlyDecision("POST", `https://p.test/functions/v1/${name}`, JSON.stringify({ action })) === "allow", PREVIEW_READ_ACTIONS[name].includes(action), `${name} ${action}`);
});

test("normal sessions pass with their body, no answer of the database means no write", async () => {
  const session = `Bearer ${token({ session_id: "web" })}`, normal = guarded("award-activity", async () => false);
  assert.equal((await normal.call(post(session, '{"requestKey":"k"}'))).status, 200);
  assert.deepEqual(normal.reached, ['{"requestKey":"k"}']);
  for (const isLocked of [async () => { throw new Error("db"); }, async () => null, async () => undefined, async () => "false", async () => 0]) {
    const { reached, call } = guarded("award-activity", isLocked);
    assert.deepEqual(await refusal(await call(post(session, "{}"))), [503, "preview_lock_unavailable", ORIGIN]);
    assert.equal(reached.length, 0);
  }
});

test("tokens: the word Bearer is not needed to be recognised, a token without a session never writes", async () => {
  const asked = [], { reached, call } = guarded("garmin-personal", async (id) => { asked.push(id); return true; });
  assert.equal((await call(post(token({ session_id: "raw" }), '{"action":"clear"}'))).status, 403);
  assert.deepEqual(asked, ["raw"]);
  for (const value of ["Bearer x", "Bearer a.b.c", `Bearer ${token({ sub: "u" })}`, `Bearer ${token({ session_id: "" })}`, `Bearer ${token({ session_id: { a: 1 } })}`, "Basic abc"])
    assert.deepEqual(await refusal(await call(post(value, '{"action":"clear"}'))), [401, "invalid_session", ORIGIN], value);
  assert.deepEqual([reached.length, asked.length], [0, 1]);
  // Without a token, and for other methods, the function answers itself (401, 405, preflight).
  assert.equal((await call(post(null, "{}"))).status, 200);
  assert.equal((await call(new Request("https://p.test/", { method: "OPTIONS", headers: { Origin: ORIGIN } }))).status, 200);
  assert.equal(reached.length, 2);
});

test("CORS: a refusal carries the headers of the function, a foreign origin gets none", async () => {
  const { call } = guarded("award-activity", async () => true), session = `Bearer ${token({ session_id: "s" })}`;
  const headers = (await call(post(session, "{}"))).headers;
  for (const [name, value] of [["access-control-allow-origin", ORIGIN], ["access-control-allow-methods", "POST, OPTIONS"], ["access-control-allow-headers", /authorization/], ["vary", "Origin"], ["cache-control", "no-store"], ["content-type", "application/json"]])
    value instanceof RegExp ? assert.match(headers.get(name), value) : assert.equal(headers.get(name), value);
  assert.equal((await call(post(session, "{}", "https://evil.example"))).headers.get("access-control-allow-origin"), null);
});

test("all functions are wrapped at their entry, and nothing answers beside it", () => {
  for (const name of FUNCTIONS) {
    const entry = read(`supabase/functions/${name}/index.ts`);
    assert.equal(entry.match(/Deno\.serve\(/g).length, 1, name);
    assert.ok(entry.includes(`Deno.serve(previewGuarded("${name}", `), name);
  }
  assert.doesNotMatch(read("supabase/functions/_shared/previewGuard.ts"), /PGRST202|sessionId\)?;?\s*$|console\.\w+\([^)]*sessionId/m, "a missing lock is no permission; the session is not logged");
});

test("peki-scientific package2 writes nothing, not even with a plan, pilot access and a reported warning sign", async () => {
  const db = createScientificDb({ userId: "aabbccdd-0000-4000-8000-0000000000b8", now: () => NOW, activities: observedBase() });
  db.setMode("pilot"); db.setGrant("aabbccdd-0000-4000-8000-0000000000b8", true); db.setOptIn(true);
  const { readiness: _r, footballMatchDays: _f, ...input } = JSON.parse(JSON.stringify(profile({ goal: "10k", experience: "experienced" })));
  const call = (body, deps = db.deps()) => handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, ...body }, deps);
  assert.equal((await call({ action: "preview", kind: "create", requestId: "req-phase3-0001", profile: input })).body.status, "preview");
  assert.equal((await call({ action: "confirm", requestId: "req-phase3-0001" })).status, 200);
  const used = [], real = db.deps();
  const readingOnly = new Proxy(real, { get: (target, name) => { if (typeof target[name] === "function") used.push(name); if (["recordHealth", "confirmHealth", "storePreview", "commit"].includes(name)) throw new Error(`write: ${String(name)}`); return target[name]; } });
  const answer = await call({ action: "package2", readiness: { recovery: "fresh", complaints: "none", illness: "systemic", warningSigns: true } }, readingOnly);
  assert.equal(answer.body.status, "overview", JSON.stringify(answer.body));
  assert.ok(used.includes("readState"));
  // The counterpart: "preview" does write, so it is not on the list.
  await call({ action: "preview", kind: "revision", requestId: "req-phase3-0002", readiness: { recovery: "fresh", complaints: "none", illness: "systemic" } }, readingOnly);
  assert.ok(used.some((name) => name === "recordHealth"));
});

const SHA = "a".repeat(40);
const approved = (change = {}, inputs = {}) => ({ event: "workflow_dispatch", ref: "refs/heads/main", sha: SHA, checkedOut: SHA, repositorySecrets: [],
  inputs: { platform: "android", commit: SHA, confirmed: "true", versionCode: "7", ...inputs }, branches: [{ name: "main", type: "branch" }], migrations: [],
  environment: { name: "mobile-release", protection_rules: [{ type: "branch_policy" }, { type: "required_reviewers", reviewers: [{ type: "User" }] }], deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } }, ...change });

test("release: allowed only with every condition; each missing or unreadable one refuses", () => {
  assert.deepEqual(approvalProblems(approved()), []);
  const environment = approved().environment;
  const cases = [
    [{ event: "push" }], [{ ref: "refs/heads/other" }], [{ ref: "refs/tags/main" }], [{ sha: "b".repeat(40) }], [{ sha: undefined }], [{ checkedOut: "b".repeat(40) }], [{ checkedOut: null }],
    [{}, { commit: "" }], [{}, { commit: SHA.slice(0, 7) }], [{}, { commit: "main" }], [{}, { confirmed: "false" }], [{}, { confirmed: undefined }], [{}, { platform: "web" }], [{}, { versionCode: "0" }], [{}, { versionCode: "1; echo" }], [{ inputs: undefined }],
    [{ repositorySecrets: ["ANDROID_UPLOAD_KEY_PASSWORD"] }], [{ repositorySecrets: null }], [{ environment: null }], [{ environment: { ...environment, name: "production" } }], [{ environment: { ...environment, protection_rules: [] } }],
    [{ environment: { ...environment, protection_rules: [{ type: "required_reviewers", reviewers: [] }] } }], [{ environment: { ...environment, deployment_branch_policy: null } }], [{ environment: { ...environment, deployment_branch_policy: { protected_branches: true, custom_branch_policies: false } } }],
    [{ branches: null }], [{ branches: [] }], [{ branches: [{ name: "main" }, { name: "*" }] }], [{ branches: [{ name: "main", type: "tag" }] }],
  ];
  for (const [change, inputs] of cases) assert.notDeepEqual(approvalProblems(approved(change, inputs)), [], JSON.stringify([change, inputs]));
  assert.equal(approvalProblems(approved({}, { platform: "personal-preview-android" })).length, 1, "no preview app before the server lock");
  assert.deepEqual(approvalProblems(approved({ migrations: [{ name: PREVIEW_LOCK_MIGRATION }] }, { platform: "personal-preview-android" })), []);
});

test("release: names of missing values are reported, never the values", () => {
  const url = `https://${"a".repeat(20)}.supabase.co`, names = ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"];
  assert.deepEqual(valueProblems(names, { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" }), []);
  assert.equal(valueProblems(names, {}).length, 2);
  const wrong = valueProblems(names, { VITE_SUPABASE_URL: "http://private-host", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_abc" });
  assert.equal(wrong.length, 2);
  assert.doesNotMatch(wrong.join(), /private-host|sb_secret/);
  assert.equal(valueProblems(["APPLE_TEAM_ID"], { APPLE_TEAM_ID: "  " }).length, 1);
  assert.equal(valueProblems([], {}).length, 1);
});

test("release: the check itself, against a stand-in for the GitHub interface", async () => {
  const head = await new Promise((resolve) => { spawn("git", ["rev-parse", "HEAD"]).stdout.on("data", (data) => resolve(String(data).trim())); });
  const run = async (answers, change = {}) => {
    const paths = [], server = createServer((request, response) => { paths.push(request.url); const body = answers[request.url.split("mobile-release")[1]]; response.writeHead(body ? 200 : 404, { "content-type": "application/json" }); response.end(JSON.stringify(body ?? {})); });
    await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
    const env = { PATH: process.env.PATH, GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`, GITHUB_REPOSITORY: "o/r", GITHUB_TOKEN: "synthetic", GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_REF: "refs/heads/main", GITHUB_SHA: head,
      PLATFORM: "android", APPROVED_COMMIT: head, CONFIRMED: "true", VERSION_CODE: "7", REPOSITORY_SECRETS: '{"ANDROID_UPLOAD_KEY_PASSWORD": false}', ...change };
    const child = spawn(process.execPath, ["native/tools/release-gate.mjs", "approval"], { env });
    let output = "";
    child.stdout.on("data", (data) => { output += data; });
    const code = await new Promise((resolve) => { child.on("close", resolve); });
    server.close();
    return { code, output, paths };
  };
  const complete = { "": approved().environment, "/deployment-branch-policies?per_page=100": { branch_policies: approved().branches } };
  const allowed = await run(complete);
  assert.deepEqual([allowed.code, allowed.paths.length], [0, 2], allowed.output);
  for (const [answers, change, text] of [[{}, {}, /does not exist/], [complete, { REPOSITORY_SECRETS: '{"APPLE_API_KEY_BASE64": true}' }, /APPLE_API_KEY_BASE64/], [complete, { REPOSITORY_SECRETS: "" }, /Signing secrets/], [complete, { CONFIRMED: "" }, /not confirmed/], [complete, { GITHUB_API_URL: "http://127.0.0.1:9" }, /cannot be read/]]) {
    const refused = await run(answers, change);
    assert.equal(refused.code, 1);
    assert.match(refused.output, text);
  }
});

test("release workflow: every job waits for the check, is bound to the environment and builds the approved commit", () => {
  const text = read(".github/workflows/mobile-release.yml"), [head, jobs] = text.split("\njobs:\n");
  assert.match(head, /on:\n  workflow_dispatch:/);
  assert.doesNotMatch(head, /pull_request|push:|schedule|workflow_call/);
  assert.match(head, /confirm_release:[\s\S]*?type: boolean\n\s+default: false/);
  const [gate, ...release] = jobs.split(/^(?=  [a-z-]+:$)/m).filter((job) => /^ {2}[a-z-]+:$/m.test(job));
  assert.match(gate, /^ {2}gate:/m);
  assert.doesNotMatch(gate, /environment:/);
  for (const [value] of gate.matchAll(/secrets\.[^}]*/g)) assert.match(value, /^secrets\.\w+ != '' $/, "presence only");
  assert.deepEqual(release.map((job) => job.match(/^ {2}([a-z-]+):$/m)[1]), ["android", "personal-preview-android", "ios-web", "ios"]);
  for (const job of release) {
    assert.match(job, /\n    needs: (gate|\[gate, ios-web\])\n/);
    assert.match(job, /\n    environment: mobile-release\n/);
    assert.match(job, /actions\/checkout@v4\n        with:\n          ref: \$\{\{ inputs\.approved_commit \}\}/);
    assert.ok(job.indexOf("release-gate.mjs values") > 0 && job.indexOf("release-gate.mjs values") < job.indexOf("npm ci"));
    assert.doesNotMatch(job, /always\(\)|continue-on-error|!cancelled/);
  }
  // Every signing secret is on the list that must be empty on the level of the repository.
  const used = new Set([...release.join("").matchAll(/secrets\.(\w+)/g)].map((match) => match[1]));
  for (const name of used) assert.ok(gate.includes(`"${name}": \${{ secrets.${name} != '' }}`), name);
  // Files stay artifacts of the run: no store, no release, no tag.
  assert.doesNotMatch(text, /contents: write|gh release|altool|upload-app|fastlane|play-publisher|destination string upload|createCommitStatus/);
  assert.match(text, /destination string export/);
});

test("every deployment asks the running project before and after; no other way to deploy a guarded function exists", () => {
  const deploying = {};
  for (const file of readdirSync(new URL("../.github/workflows/", import.meta.url))) {
    const text = read(`.github/workflows/${file}`);
    for (const [, name] of text.matchAll(/supabase functions deploy (\S+)/g)) deploying[name] = file;
    if (!text.includes("supabase functions deploy")) continue;
    const deploy = text.split("  deploy-production:")[1];
    const [before, command, last, after] = [deploy.indexOf("preview-protection.mjs deploy "), deploy.indexOf("supabase functions deploy"), deploy.lastIndexOf("supabase functions deploy"), deploy.indexOf("preview-protection.mjs functions ")];
    assert.ok(before > 0 && before < command && last < after, file);
    assert.doesNotMatch(deploy, /always\(\)|continue-on-error/);
    assert.equal(deploy.match(/MYLVL_SUPABASE_URL: https:\/\/frkkkzzippiaklonpkuw\.supabase\.co\n/g).length, 2, "the project that is deployed to");
  }
  assert.deepEqual(Object.keys(deploying).sort(), PREVIEW_FUNCTIONS);
});

test("the preview app is built and handed out only while the running project confirms the protection", () => {
  const job = read(".github/workflows/mobile-release.yml").split("  personal-preview-android:\n")[1].split("  # Linux builds")[0];
  const checks = [...job.matchAll(/preview-protection\.mjs release/g)].map((match) => match.index);
  assert.equal(checks.length, 2);
  assert.ok(checks[0] < job.indexOf("npm ci") && checks[1] > job.indexOf("assembleCoreDebug") && checks[1] < job.indexOf("upload-artifact"));
  assert.equal(job.match(/MYLVL_SUPABASE_URL: \$\{\{ vars\.MYLVL_SUPABASE_URL \}\}/g).length, 2, "the project the app is built for");
});

test("the guard version is the same in the functions, the database and the check", () => {
  const sql = read("supabase/migrations/20270101040000_native_preview_readonly.sql");
  assert.equal(PREVIEW_GUARD_VERSION, String(GUARD_VERSION));
  assert.ok(sql.includes(`->> '${PREVIEW_GUARD_HEADER}' = '${GUARD_VERSION}'`) && sql.includes(`'version', ${GUARD_VERSION},`));
  for (const name of FUNCTIONS) assert.equal(read(`supabase/functions/${name}/index.ts`).match(/withGuardHeader\(/g).length, 1, `${name}: its service-role client names the guard`);
});

test("live check: anything but the complete protection refuses, an unguarded version only returns to a closed preview", async () => {
  const marker = (name) => `${name}/${GUARD_VERSION}`, state = {}, BOOKING = bookingVersion(read("supabase/functions/award-activity/index.ts"));
  const server = createServer((request, response) => {
    const name = request.url.split("/functions/v1/")[1];
    if (!name) { response.writeHead(state.code ?? 200).end(JSON.stringify(state.status)); return; }
    const header = state.markers[name]?.(state.asked[name] = (state.asked[name] ?? 0) + 1);
    response.writeHead(header === undefined ? 404 : 204, header ? { [PREVIEW_GUARD_HEADER]: header, ...(state.reported ? { [BOOKING_HEADER]: state.reported } : {}) } : {}).end();
  });
  await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  const target = { url: `http://127.0.0.1:${server.address().port}`, key: "sb_publishable_x" };
  const set = (change = {}, markers = {}) => Object.assign(state, { code: 200, asked: {}, reported: String(BOOKING), status: { version: GUARD_VERSION, guarded: true, open: true, booking: BOOKING }, ...change, markers: { ...Object.fromEntries(PREVIEW_FUNCTIONS.map((name) => [name, () => marker(name)])), ...markers } });
  set(); assert.deepEqual(await releaseProblems(target), []);
  for (const change of [{ status: null }, { status: {} }, { status: { version: 2, guarded: true, open: true, booking: BOOKING } }, { status: { version: "1", guarded: true, open: true, booking: BOOKING } }, { status: { version: 1, guarded: false, open: true, booking: BOOKING } }, { status: { version: 1, guarded: "true", open: true, booking: BOOKING } }, { status: { version: 1, guarded: true, open: false, booking: BOOKING } }, { code: 404 }, { code: 500 }]) { set(change); assert.notDeepEqual(await releaseProblems(target), [], JSON.stringify(change)); }
  for (const answer of [() => undefined, () => "", () => "1", () => "award-activity/2", () => "garmin-personal/1", (count) => (count === 4 ? "" : marker("award-activity"))]) { set({}, { "award-activity": answer }); assert.equal((await releaseProblems(target)).length, 1, String(answer)); }
  assert.ok((await releaseProblems({ ...target, url: "http://127.0.0.1:9" })).length >= 6, "unreachable");
  // Guard in place, booking wrong: in the function, in the database, or unknown on either side.
  for (const change of [{ reported: String(3 - BOOKING) }, { reported: "" }, { reported: `${BOOKING}, ${BOOKING}` }, ...[3 - BOOKING, null, undefined, String(BOOKING), 3].map((booking) => ({ status: { version: 1, guarded: true, open: true, booking } }))]) {
    set(change); assert.notDeepEqual(await releaseProblems(target), [], JSON.stringify(change));
    set(change); assert.notDeepEqual(await functionProblems(target, ["award-activity"]), [], JSON.stringify(change));
    set(change); assert.deepEqual(await functionProblems(target, ["garmin-personal"]), []);
    if (change.status) for (const open of [true, false]) { set({ status: { ...change.status, open } }); assert.notDeepEqual(await deployProblems(target, ["award-activity"]), []); assert.deepEqual(await deployProblems(target, ["garmin-personal"]), []); }
  }
  const older = (path) => (path.includes("award-activity") ? read(path).replace("previewGuarded(\"award-activity\", ", "(") : read(path)), incompatible = (path) => read(path).replace('PREVIEW_GUARD_VERSION = "1"', 'PREVIEW_GUARD_VERSION = "0"');
  for (const open of [true, false]) {
    set({ status: { version: 1, guarded: true, open, booking: BOOKING } });
    assert.deepEqual(await deployProblems(target, PREVIEW_FUNCTIONS), []);
    assert.equal((await deployProblems(target, PREVIEW_FUNCTIONS, older)).length, open ? 1 : 0);
    assert.equal((await deployProblems(target, PREVIEW_FUNCTIONS, incompatible)).length, open ? 4 : 0);
  }
  set({ code: 404 }); assert.notDeepEqual(await deployProblems(target, PREVIEW_FUNCTIONS), [], "no database lock, no deployment");
  server.close();
});

test("booking version: read from the code, not from a claim; the running function reports its own", async () => {
  const first = 'await admin.rpc(source ? "x" : "reserve_screenshot_activity_award", { p_activity: activity })', session = "const activity = { edge_session: claims.session_id };", second = 'await admin.rpc("book_screenshot_v2", { p_activity: activity });';
  for (const [code, version] of [[first, 1], [first + session + second, 2],
    [`${first}\n// .rpc("book_screenshot_v2") edge_session: x-mylvl-award-booking: 2`, 1], [`${first}/* ${session}${second} */`, 1],
    [first + second, null], [first + session, null], [`${first}${session}const name = "book_screenshot_v2";`, null], [first + session + second.replace("v2", "v3"), null], [first + session + second + second.replace("v2", "v3"), null],
    [second + session, null], ['headers.set("x-mylvl-award-booking", "2")', null], ["", null]]) assert.equal(bookingVersion(code), version, code);
  const entry = read("supabase/functions/award-activity/index.ts");
  assert.ok([1, 2].includes(bookingVersion(entry)));
  assert.doesNotMatch(entry, /x-mylvl-award-booking|BOOKING_HEADER|bookingVersion/, "nothing in the function sets the number by hand");
  const preflight = (name, handler) => withPreviewLock(name, handler, { isLocked: async () => false })(new Request("https://p.test/", { method: "OPTIONS" }));
  const report = async (name, handler) => (await preflight(name, handler)).headers.get(BOOKING_HEADER);
  const old = async () => { const call = { rpc: (name) => name }; call.rpc("reserve_screenshot_activity_award"); return new Response(null, { status: 204, headers: { [PREVIEW_GUARD_HEADER]: "x" } }); };
  assert.equal(await report("award-activity", old), "1");
  assert.equal(await report("garmin-personal", old), null);
  const claiming = async () => new Response(null, { status: 204, headers: { [BOOKING_HEADER]: "2" } });
  assert.equal(await report("award-activity", claiming), null, "a claim without the code is removed");
});
