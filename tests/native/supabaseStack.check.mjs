// Native sign-in, Personal Preview lock and account deletion against a DISPOSABLE local Supabase (native-server.yml).
// Real auth server, Data API, database and Edge Function; synthetic accounts; mails end in the local test mailbox.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { createAccountDeletion } from "../../src/native/accountDeletion.ts";
import { authCallbackUrl } from "../../src/native/config.ts";
import { createAuthLinkHandler } from "../../src/native/deepLinks.ts";
import { createPreviewFetch } from "../../src/native/previewLock.ts";
import { createAuthStorage } from "../../src/native/secureStorage.ts";

const { SUPABASE_URL: url, SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service, DATABASE_URL: database, MAIL_URL: mail, DELETE_FUNCTION_URL: deleteUrl } = process.env;
for (const address of [url, mail, deleteUrl, database]) assert.equal(new URL(address ?? "https://missing").hostname, "127.0.0.1", "Only a disposable local Supabase.");
const CALLBACK = authCallbackUrl("live"), PREVIEW_CALLBACK = authCallbackUrl("readonly");
const PASSWORD = "Synthetic-Pass-1", NEW_PASSWORD = "Synthetic-Pass-2";
const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const psql = (...args) => execFileSync("psql", [database, "-q", "-v", "ON_ERROR_STOP=1", ...args], { encoding: "utf8" });
const claims = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url"));

/** One installation of the app: the real storage rules, the real link handler, PKCE. The delete function runs separately. */
function installation({ store = new Map(), callback = CALLBACK, preview = false } = {}) {
  const secure = { getItem: async (key) => store.get(key) ?? null, setItem: async (key, value) => { store.set(key, value); }, removeItem: async (key) => { store.delete(key); }, clear: async () => { store.clear(); } };
  const direct = (input, init) => {
    const request = new Request(input, init);
    return request.url === `${url}/functions/v1/delete-account` ? fetch(new Request(deleteUrl, request)) : fetch(input, init);
  };
  const client = createClient(url, anon, { global: { fetch: preview ? createPreviewFetch(direct, url, anon) : direct },
    auth: { flowType: "pkce", detectSessionInUrl: false, persistSession: true, autoRefreshToken: false, storage: createAuthStorage(secure, { getItem: () => "1", setItem: () => {} }), storageKey: "mylvl.auth" } });
  const events = [];
  client.auth.onAuthStateChange((event) => { events.push(event); });
  return { client, store, events, direct, open: createAuthLinkHandler((code) => client.auth.exchangeCodeForSession(code), callback) };
}
async function mailLink(address, known = new Set()) {
  for (let tries = 0; tries < 40; tries += 1) {
    const { messages } = await (await fetch(`${mail}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`)).json();
    const message = messages?.find(({ ID }) => !known.has(ID));
    if (message) {
      known.add(message.ID);
      const { HTML } = await (await fetch(`${mail}/api/v1/message/${message.ID}`)).json();
      return HTML.match(/href="([^"]*\/verify\?[^"]*)"/)[1].replaceAll("&amp;", "&");
    }
    await new Promise((resolve) => { setTimeout(resolve, 250); });
  }
  throw new Error("no mail arrived");
}
/** Follows a mail link like the browser of the phone, up to the address that opens the app. */
const appAddress = async (link) => (await fetch(link, { redirect: "manual" })).headers.get("location");
async function account() {
  const email = `native-${randomUUID()}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  psql("-v", `user=${data.user.id}`, "-f", "tests/native/account-seed.sql");
  return { email, id: data.user.id };
}
const access = (client) => ({ authorization: async () => { const { session } = (await client.auth.getSession()).data; return session && `Bearer ${session.access_token}`; }, bearer: (session) => `Bearer ${session.access_token}` });
const signIn = async (app, email, password = PASSWORD) => { const { error } = await app.client.auth.signInWithPassword({ email, password }); assert.ifError(error); return (await app.client.auth.getSession()).data.session; };

test("registration: confirmation mail, link into the app, one-time use, other installation", async () => {
  const email = `native-${randomUUID()}@example.test`, app = installation(), other = installation();
  const { data, error } = await app.client.auth.signUp({ email, password: PASSWORD, options: { emailRedirectTo: CALLBACK } });
  assert.ifError(error);
  assert.equal(data.session, null, "not signed in before the confirmation");
  assert.match((await installation().client.auth.signInWithPassword({ email, password: PASSWORD })).error.message, /not confirmed/i);
  const link = await mailLink(email);
  const address = await appAddress(link);
  assert.ok(address.startsWith(`${CALLBACK}?code=`), address?.split("?")[0]);
  assert.doesNotMatch(address, /access_token|refresh_token/);
  assert.equal(await other.open(address), "failed", "useless on another phone: the verifier is missing");
  assert.equal(await app.open(address.replace("?code=", "?code=0")), "failed", "changed code");
});

test("registration: complete sign-in and a link used twice", async () => {
  const email = `native-${randomUUID()}@example.test`, app = installation();
  await app.client.auth.signUp({ email, password: PASSWORD, options: { emailRedirectTo: CALLBACK } });
  const link = await mailLink(email), address = await appAddress(link);
  assert.equal(await app.open(address), "signed-in");
  assert.equal((await app.client.auth.getUser()).data.user.email, email);
  assert.equal(await app.open(address), "ignored");
  const again = await appAddress(link);
  assert.ok(again.startsWith(CALLBACK), "a used link also returns to the app");
  assert.equal(await installation().open(again), "expired");
  assert.ok((await app.client.auth.getSession()).data.session, "the running session is not touched");
});

test("a foreign return address is not accepted by the auth server", async () => {
  const email = `native-${randomUUID()}@example.test`;
  await installation().client.auth.signUp({ email, password: PASSWORD, options: { emailRedirectTo: "evil.app://auth/callback" } });
  assert.doesNotMatch(await appAddress(await mailLink(email)), /^evil/);
});

test("forgotten password: link opens the reset form, old password ends, new one works", async () => {
  const { email } = await account(), app = installation(), seen = new Set();
  assert.ifError((await app.client.auth.resetPasswordForEmail(email, { redirectTo: CALLBACK })).error);
  assert.equal(await app.open(await appAddress(await mailLink(email, seen))), "signed-in");
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  assert.ok(app.events.includes("PASSWORD_RECOVERY"), "the app shows the form for a new password on this event");
  assert.ifError((await app.client.auth.updateUser({ password: NEW_PASSWORD })).error);
  assert.ok((await installation().client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  await signIn(installation(), email, NEW_PASSWORD);
});

test("restart, refresh, sign-out and a session ended on the server", async () => {
  const { email } = await account(), store = new Map();
  const before = await signIn(installation({ store }), email);
  const saved = JSON.parse(store.get("mylvl.auth"));
  store.set("mylvl.auth", JSON.stringify({ ...saved, expires_at: 1 }));
  const restarted = installation({ store });
  const after = (await restarted.client.auth.getSession()).data.session;
  assert.equal(claims(after.access_token).session_id, claims(before.access_token).session_id, "same sign-in, new token");
  assert.notEqual(after.refresh_token, before.refresh_token);
  assert.deepEqual(claims(after.access_token).amr, claims(before.access_token).amr, "a refresh is not a new sign-in");
  assert.ifError((await restarted.client.auth.signOut()).error);
  assert.equal([...store.keys()].some((key) => key === "mylvl.auth"), false);
  store.set("mylvl.auth", JSON.stringify({ ...JSON.parse(JSON.stringify(after)), expires_at: 1 }));
  assert.equal((await installation({ store }).client.auth.getSession()).data.session, null, "a stored copy cannot revive the session");
});

test("Google: leaves for Google with PKCE and state; cancelled and forged returns are refused", async () => {
  const app = installation();
  const { data } = await app.client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: CALLBACK, skipBrowserRedirect: true } });
  assert.match(data.url, /code_challenge=/);
  const google = new URL(await appAddress(data.url)); // the redirect is read, Google is not opened
  assert.equal(google.hostname, "accounts.google.com");
  const state = google.searchParams.get("state");
  assert.ok(state);
  const back = (query) => appAddress(`${url}/auth/v1/callback?${new URLSearchParams(query)}`);
  assert.equal(await app.open(await back({ error: "access_denied", state })), "cancelled");
  for (const forged of [{ error: "access_denied", state: "forged" }, { code: "synthetic-code", state: `${state.slice(0, -4)}AAAA` }, { code: "synthetic-code" }]) {
    const address = await back(forged);
    assert.ok(address === null || !(await app.open(address) === "signed-in"), "no session without the server's own state");
  }
  assert.equal((await app.client.auth.getSession()).data.session, null);
});

test("Personal Preview: the server refuses every write of this session, the web app keeps working", async () => {
  const { email, id } = await account();
  const web = installation(), preview = installation({ preview: true, callback: PREVIEW_CALLBACK });
  await signIn(web, email);
  const session = await signIn(preview, email);
  const read = await preview.client.from("activities").select("id");
  assert.ifError(read.error);
  assert.equal(read.data.length, 2);
  assert.ifError((await preview.client.rpc("get_my_progression_stats")).error);
  assert.ok((await preview.client.from("profiles").update({ username: "x" }).eq("id", id)).error, "refused in the app");

  // Without the app: the same token used directly, as a manipulated app would.
  const raw = (method, path, body, bearer = session.access_token) => fetch(`${url}${path}`, { method, headers: { apikey: anon, Authorization: `Bearer ${bearer}`, "content-type": "application/json", Prefer: "return=representation" }, body: body && JSON.stringify(body) });
  const refused = async (what, answer) => { const body = await answer.json(); assert.ok(answer.status === 403 && body.code === "preview_read_only", `${what}: ${answer.status} ${JSON.stringify(body)}`); };
  const state = { schemaVersion: 1, plan: null, history: [] };
  await refused("profile", await raw("PATCH", `/rest/v1/profiles?id=eq.${id}`, { username: "x" }));
  await refused("delete activities", await raw("DELETE", `/rest/v1/activities?user_id=eq.${id}`));
  await refused("season archive (security definer)", await raw("POST", "/rest/v1/rpc/archive_my_ended_seasons", {}));
  const plan = await raw("POST", "/rest/v1/rpc/peki_save_coach_state", { p_state: state, p_expected_state: state });
  assert.ok(plan.status >= 400, "plan");
  const lockAgain = await (await raw("POST", "/rest/v1/rpc/native_preview_lock", {})).json();
  assert.deepEqual(lockAgain, { locked: true, readOnly: true });
  // A refreshed token belongs to the same session and stays locked.
  const renewed = (await preview.client.auth.refreshSession()).data.session;
  await refused("after a refresh", await raw("PATCH", `/rest/v1/profiles?id=eq.${id}`, { username: "x" }, renewed.access_token));
  await refused("signed out, old token", await (async () => { await preview.client.auth.signOut({ scope: "local" }); return raw("PATCH", `/rest/v1/profiles?id=eq.${id}`, { username: "x" }, renewed.access_token); })());
  const deletion = await fetch(deleteUrl, { method: "POST", headers: { Authorization: `Bearer ${renewed.access_token}` }, body: JSON.stringify({ action: "delete", confirmUserId: id }) });
  assert.deepEqual([deletion.status, (await deletion.json()).code], [403, "preview_read_only"], "Edge Function");

  assert.equal((await web.client.from("activities").select("id")).data.length, 2);
  const changed = await web.client.from("profiles").update({ username: "Web" }).eq("id", id).select("username");
  assert.deepEqual([changed.error, changed.data], [null, [{ username: "Web" }]]);
  assert.ok((await web.client.from("native_preview_sessions").select("*")).error, "the lock table is not readable");
  assert.ok((await createClient(url, anon).rpc("native_preview_lock")).error, "only for signed-in users");
});

test("account deletion: wrong password, then everything of this account and nothing of another", async () => {
  const mine = await account(), other = await account();
  const app = installation(), second = installation(), cleared = [];
  const session = await signIn(app, mine.email);
  await signIn(second, mine.email);
  const deletion = createAccountDeletion({ app: app.client, fresh: () => createClient(url, anon, { global: { fetch: app.direct }, auth: { persistSession: false, autoRefreshToken: false } }), clearDevice: async (id) => { cleared.push(id); } });
  assert.deepEqual(await deletion.account(access(app.client)), { userId: mine.id, email: mine.email, needsPassword: true, recent: true });
  assert.equal(await deletion.remove(access(app.client), mine.id, "Wrong-Pass-1"), "wrong_password");
  assert.equal(await deletion.remove(access(app.client), other.id, PASSWORD), "changed");
  assert.equal((await app.client.from("activities").select("id")).data.length, 2);
  assert.equal(await deletion.remove(access(app.client), mine.id, PASSWORD), "deleted");
  assert.deepEqual([cleared, [...app.store.keys()].includes("mylvl.auth")], [[mine.id], false]);
  assert.equal((await admin.auth.admin.getUserById(mine.id)).data.user, null);
  assert.equal((await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${session.access_token}` } })).status, 403, "the app recognises a deleted account by this answer");
  assert.ok((await second.client.auth.refreshSession()).error, "other devices are signed out");
  assert.ok((await installation().client.auth.signInWithPassword({ email: mine.email, password: PASSWORD })).error);
  const count = (id) => Number(psql("-At", "-c", `select (select count(*) from auth.users where id='${id}') + (select count(*) from auth.sessions where user_id='${id}') + (select count(*) from public.activities where user_id='${id}') + (select count(*) from public.garmin_activity_imports where user_id='${id}') + (select count(*) from public.peki_coach_state where user_id='${id}')`));
  assert.deepEqual([count(mine.id), count(other.id)], [0, 5]);
  await signIn(installation(), other.email);
});
