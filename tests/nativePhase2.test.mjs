// Native apps, phase 2 (docs/MOBILE_NATIVE.md): local OCR and pose files, Personal Preview lock, account deletion.
// Mocks only; the server side runs against a disposable database and auth server in tests/native/.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { createDemoBackend, DEMO_EMAIL, DEMO_PASSWORD, DEMO_URL } from "../native/demo/demoBackend.ts";
import { contentSecurityPolicy, useLocalMedia } from "../native/media/vitePlugin.ts";
import { bundleProblems } from "../native/tools/check-bundle.mjs";
import { createAccountDeletion } from "../src/native/accountDeletion.ts";
import { authCallbackUrl, nativeConfig, PREVIEW_APP_ID } from "../src/native/config.ts";
import { parseDeepLink } from "../src/native/deepLinks.ts";
import { createPreviewFetch } from "../src/native/previewLock.ts";
import { PREVIEW_READ_ACTIONS, withPreviewLock } from "../supabase/functions/_shared/previewLock.ts";
import { handleDeleteAccount, REAUTHENTICATION_SECONDS } from "../supabase/functions/delete-account/handler.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const token = (claims) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x`;
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const access = (client) => ({ authorization: async () => { const { session } = (await client.auth.getSession()).data; return session && `Bearer ${session.access_token}`; }, bearer: (session) => `Bearer ${session.access_token}` });

test("local media: every address of the web version is replaced, a changed one stops the build", () => {
  for (const path of ["/src/features/import/screenshotOcr.ts", "/src/features/camera/poseRuntime.ts"]) {
    const web = read(path.slice(1)), native = useLocalMedia(web, path);
    assert.match(web, /cdn\.jsdelivr\.net/, "the web app keeps its versioned addresses");
    assert.doesNotMatch(native, /jsdelivr|storage\.googleapis/);
    assert.throws(() => useLocalMedia(web.replaceAll("cdn.jsdelivr.net", "cdn.example"), path), /expected exactly once/);
  }
  assert.equal(useLocalMedia("x", "/src/other.ts"), "x");
  const lock = JSON.parse(read("native/media/media.lock.json"));
  assert.ok(JSON.stringify(lock).match(/sha512-/g).length >= 5, "every download has a checksum");
  assert.deepEqual(bundleProblems('import("https://cdn.jsdelivr.net/npm/x")', "demo"), ["program code or a model from another server"]);
});

test("content security policy: only the app itself and its own Supabase project", () => {
  assert.doesNotMatch(contentSecurityPolicy(null), /https?:/);
  assert.match(contentSecurityPolicy("https://p.test/path"), /connect-src [^;]* https:\/\/p\.test;/);
});

test("Personal Preview: own identifier and link, neither health access nor deletion", () => {
  const env = { VITE_NATIVE_PROFILE: "readonly", VITE_SUPABASE_URL: "https://p.test", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" };
  assert.equal(nativeConfig(env).accountDeletion, false);
  assert.throws(() => nativeConfig({ ...env, VITE_NATIVE_HEALTH: "1" }), /neither health/);
  assert.throws(() => nativeConfig({ ...env, VITE_NATIVE_ACCOUNT_DELETION: "1" }), /neither health/);
  assert.equal(nativeConfig({ ...env, VITE_NATIVE_PROFILE: "live" }).accountDeletion, false, "off until the server part is approved");
  const callback = authCallbackUrl("readonly");
  assert.equal(callback, `${PREVIEW_APP_ID}://auth/callback`);
  assert.equal(parseDeepLink(`${callback}?code=abcdef12-3456`, callback).kind, "auth-code");
  assert.equal(parseDeepLink(`${authCallbackUrl("demo")}?code=abcdef12-3456`, callback).kind, "rejected");
});

test("Personal Preview: nothing is loaded before the server confirms the lock", async () => {
  const url = "https://p.test", auth = (session) => ({ headers: { Authorization: `Bearer ${token({ sub: "u", session_id: session })}` } });
  const sent = [];
  const server = (answers) => async (input, init) => {
    const request = new Request(input, init);
    sent.push(`${request.method} ${new URL(request.url).pathname}`);
    return request.url.includes("native_preview_lock") ? answers.shift()() : json(200, []);
  };
  const locked = createPreviewFetch(server([() => json(200, { locked: true, readOnly: false }), () => json(200, { locked: true, readOnly: true })]), url, "key");
  const answers = await Promise.all([locked(`${url}/rest/v1/activities`, auth("s1")), locked(`${url}/rest/v1/profiles`, auth("s1"))]);
  assert.deepEqual(answers.map(({ status }) => status), [200, 200]);
  assert.deepEqual(sent.slice(0, 2), Array(2).fill("POST /rest/v1/rpc/native_preview_lock"), "locked once, then checked, before any data");
  assert.equal(sent.length, 4);
  assert.equal((await locked(`${url}/rest/v1/activities`, { ...auth("s1"), method: "DELETE" })).status, 403);
  assert.equal(sent.length, 4, "a write does not even leave the app");
  assert.equal((await locked(`${url}/auth/v1/token?grant_type=password`, { method: "POST", body: "{}" })).status, 200);

  // Missing on the server, a lock that does not take effect, or offline: no account data at all.
  for (const answer of [() => json(404, { code: "PGRST202" }), () => json(200, { locked: true, readOnly: false }), () => { throw new TypeError("offline"); }]) {
    sent.length = 0;
    const refused = await createPreviewFetch(server(Array(9).fill(answer)), url, "key")(`${url}/rest/v1/activities`, auth("s2"));
    assert.equal((await refused.json()).code, "preview_lock_missing");
    assert.ok(sent.every((line) => line.endsWith("native_preview_lock")));
  }
});

test("Edge Functions: a locked session may only use the reading actions, others are not affected", async () => {
  const post = (session, body) => new Request("https://p.test/", { method: "POST", headers: { Authorization: `Bearer ${token({ session_id: session })}` }, body });
  let asked = 0;
  const guarded = withPreviewLock("garmin-personal", async (request) => json(200, { reached: await request.text() }), { isLocked: async (session) => { asked += 1; if (session === "broken") throw new Error("db"); return session === "locked"; } });
  assert.equal((await guarded(post("locked", '{"action":"status"}'))).status, 200);
  assert.equal(asked, 0, "reading costs the web app no extra request");
  for (const body of ['{"action":"sync"}', "{}", "not json", '{"action":"toString"}']) assert.equal((await guarded(post("locked", body))).status, 403, body);
  assert.deepEqual(await (await guarded(post("web", '{"action":"sync"}'))).json(), { reached: '{"action":"sync"}' });
  assert.equal((await guarded(post("broken", '{"action":"sync"}'))).status, 503);
  const award = withPreviewLock("award-activity", async () => json(200, {}), { isLocked: async () => true });
  assert.equal((await award(post("locked", '{"action":"status"}'))).status, 403, "award-activity has no reading action");
  assert.deepEqual(PREVIEW_READ_ACTIONS, { "garmin-personal": ["status", "preview_awards"], "peki-adaptive": ["status"], "peki-scientific": ["status"] });
});

const NOW = Date.parse("2026-12-30T12:00:00Z");
const session = (change = {}) => token({ sub: "u1", session_id: "s", amr: [{ method: "password", timestamp: NOW / 1000 - 30 }], ...change });
function deletionServer({ env = {}, user = { id: "u1" }, failure = null } = {}) {
  const deleted = [];
  const deps = { env: (key) => ({ ACCOUNT_DELETION_ENABLED: "true", SUPABASE_URL: "https://p.test", SUPABASE_SERVICE_ROLE_KEY: "k", ...env })[key], now: () => NOW,
    createClient: () => ({ rpc: async () => ({}), auth: { getUser: async () => ({ data: { user }, error: user ? null : new Error("bad") }), admin: { deleteUser: async (id, soft) => { deleted.push([id, soft]); return { data: null, error: failure }; } } } }) };
  const call = async (body, bearer = session()) => {
    const answer = await handleDeleteAccount(new Request("https://p.test/", { method: "POST", headers: bearer ? { Authorization: `Bearer ${bearer}` } : {}, body: JSON.stringify(body) }), deps);
    return [answer.status, (await answer.json()).code ?? "deleted"];
  };
  return { deleted, call };
}
test("account deletion on the server: off by default, own account only, fresh sign-in and confirmation required", async () => {
  const confirm = { action: "delete", confirmUserId: "u1" };
  for (const value of [undefined, "", "1", "TRUE"]) assert.deepEqual(await deletionServer({ env: { ACCOUNT_DELETION_ENABLED: value } }).call(confirm), [503, "deletion_disabled"]);
  const server = deletionServer();
  assert.deepEqual(await server.call(confirm, null), [401, "authentication_required"]);
  assert.deepEqual(await deletionServer({ user: null }).call(confirm), [401, "invalid_session"]);
  for (const body of [{}, null, { action: "delete" }, { action: "delete", confirmUserId: "u2" }, { confirmUserId: "u1" }]) assert.deepEqual(await server.call(body), [400, "confirmation_missing"]);
  for (const amr of [undefined, [], ["password"], [{ method: "password", timestamp: NOW / 1000 - REAUTHENTICATION_SECONDS - 1 }], [{ timestamp: NOW / 1000 + 3600 }]]) {
    assert.deepEqual(await server.call(confirm, session({ amr })), [403, "reauthentication_required"]);
  }
  assert.deepEqual(server.deleted, []);
  assert.deepEqual(await server.call(confirm), [200, "deleted"]);
  assert.deepEqual(server.deleted, [["u1", false]]);
  assert.deepEqual(await deletionServer({ failure: new Error("row of u1") }).call(confirm), [500, "deletion_failed"]);
});

test("account deletion in the app (demo account): wrong password changes nothing, success ends the session", async () => {
  const backend = createDemoBackend();
  const client = (persistSession) => createClient(DEMO_URL, "demo", { global: { fetch: backend }, auth: { persistSession, autoRefreshToken: false, detectSessionInUrl: false, storageKey: `t${persistSession}` } });
  const app = client(false), cleared = [];
  const deletion = createAccountDeletion({ app, fresh: () => client(false), clearDevice: async (userId) => { cleared.push(userId); } });
  assert.equal(await deletion.account(access(app)), null);
  await app.auth.signInWithPassword({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
  const account = await deletion.account(access(app));
  assert.deepEqual([account.email, account.needsPassword, account.recent], [DEMO_EMAIL, true, true]);
  assert.equal(await deletion.remove(access(app), account.userId, "wrong"), "wrong_password");
  assert.equal(await deletion.remove(access(app), "someone-else", DEMO_PASSWORD), "changed");
  assert.ok((await app.from("activities").select("*")).data.length > 0);
  assert.ok((await app.auth.getSession()).data.session, "the running session is untouched");
  assert.equal(await deletion.remove(access(app), account.userId, DEMO_PASSWORD), "deleted");
  assert.deepEqual(cleared, [account.userId]);
  assert.equal((await app.auth.getSession()).data.session, null);
  assert.ok((await app.auth.signInWithPassword({ email: DEMO_EMAIL, password: DEMO_PASSWORD })).error);
});

test("account deletion: a lost answer is checked, never repeated or reported as success", async () => {
  let calls = 0;
  const google = session({ app_metadata: { providers: ["google"] } }), own = { authorization: async () => `Bearer ${google}`, bearer: () => { throw new Error("not used"); } };
  const make = (check) => createAccountDeletion({ clearDevice: async () => {}, fresh: () => { throw new Error("not used"); }, app: {
    auth: { getUser: async (used) => { assert.equal(used, google); return { error: check }; }, signOut: async () => ({ error: null }) },
    functions: { invoke: async (_name, { headers }) => { calls += 1; assert.equal(headers.Authorization, `Bearer ${google}`); return { error: new Error("network") }; } } }, now: () => NOW });
  assert.deepEqual([(await make(null).account(own)).needsPassword, (await make(null).account(own)).recent], [false, true]);
  assert.equal(await make(null).remove(own, "u1", null), "network");
  assert.equal(await make({ status: 0 }).remove(own, "u1", null), "network");
  assert.equal(await make({ status: 403 }).remove(own, "u1", null), "deleted");
  assert.equal(calls, 3);
});

test("prepared server parts are not active: no migration, no deployment, no switched-on function", () => {
  const migrations = readdirSync(new URL("../supabase/migrations/", import.meta.url)).map((name) => {
    const sql = read(`supabase/migrations/${name}`);
    if (name !== "20261231210000_exp_live_screenshot.sql") return sql;
    // The two EXP entry points consult an existing lock conditionally. Neither installs it.
    return sql.replaceAll("to_regclass('public.native_preview_sessions')", "")
      .replaceAll("public.native_preview_is_locked(p_activity->>'edge_session')", "");
  }).join("\n");
  assert.doesNotMatch(migrations + read("supabase/schema.sql"), /native_preview|peki_scientific_access_log_user_id_fkey/);
  const workflows = readdirSync(new URL("../.github/workflows/", import.meta.url));
  for (const name of workflows) assert.doesNotMatch(read(`.github/workflows/${name}`), /functions deploy delete-account/, name);
  for (const name of ["award-activity", "garmin-personal", "peki-adaptive", "peki-scientific"]) assert.doesNotMatch(read(`supabase/functions/${name}/index.ts`), /withPreviewLock/);
  // Every function that writes must be covered by the documented wiring.
  assert.deepEqual(readdirSync(new URL("../supabase/functions/", import.meta.url)).filter((name) => !/^[_.]|\.json$|\.lock$/.test(name)).sort(), ["award-activity", "delete-account", "garmin-personal", "peki-adaptive", "peki-scientific"]);
});

test("Xcode project: every object id is defined once", () => {
  const ids = [...readFileSync(new URL("../ios/App/App.xcodeproj/project.pbxproj", import.meta.url), "utf8").matchAll(/^\t\t([0-9A-F]{24}) .*= \{/gm)].map((match) => match[1]);
  assert.ok(ids.length > 20);
  assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), []);
});
