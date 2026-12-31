// Native foundation (docs/MOBILE_NATIVE.md): configuration, sign-in links, session storage, network rules, demo backend
// and the contracts of the native projects. Mocks only; what runs on a device or emulator is tested in native/smoke.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { createDemoBackend, DEMO_EMAIL, DEMO_PASSWORD, DEMO_URL } from "../native/demo/demoBackend.ts";
import { bundleProblems } from "../native/tools/check-bundle.mjs";
import { APP_ID, AUTH_CALLBACK_URL, nativeConfig } from "../src/native/config.ts";
import { createAuthLinkHandler, parseDeepLink } from "../src/native/deepLinks.ts";
import { createNativeFetch, createReadOnlyFetch, readOnlyDecision } from "../src/native/networkFetch.ts";
import { createAuthStorage } from "../src/native/secureStorage.ts";
import { backAction, classifyLink, listenForAuthLinks } from "../src/native/shell.ts";
import * as web from "../src/platform/web.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const jwt = (payload) => `${Buffer.from('{"alg":"HS256"}').toString("base64url")}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.c2lnbmF0dXJlLXRlc3Q`;
const memory = (values = new Map()) => ({ values, getItem: async (key) => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value); }, removeItem: async (key) => { values.delete(key); }, clear: async () => { values.clear(); } });
const marker = (installed = true) => { const values = new Map(installed ? [["mylvl.native.installed", "1"]] : []); return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); } }; };

test("platform detection: the web keeps its behaviour and loads no native module", () => {
  assert.equal(web.isNativeApp, false);
  assert.deepEqual(web.supabaseSettings("https://x.test", "key"), { url: "https://x.test", key: "key" });
  assert.equal(web.supabaseSettings("", "key"), null);
  assert.deepEqual([web.PlatformOverlay, web.PlatformSettings, web.PlatformSignInHint, web.cameraDeniedMessage()], [null, null, null, null]);
  assert.equal(JSON.parse(read("package.json")).imports["#platform"], "./src/platform/web.ts");
  assert.doesNotMatch(read("src/platform/web.ts"), /capacitor|native\//i);
});

test("the platform layer does not import the Supabase client that is created from it (the app would not start)", () => {
  const seen = new Set();
  const visit = (url) => {
    const file = ["", ".ts", ".tsx"].map((extension) => `${url.pathname}${extension}`).find((path) => existsSync(path) && !path.endsWith("/") && /\.tsx?$/.test(path));
    if (!file || seen.has(file)) return;
    seen.add(file);
    for (const [, path] of readFileSync(file, "utf8").matchAll(/^import (?!type )[^;]*?"(\.[^"]+)"/gm)) visit(new URL(path, `file://${file}`));
  };
  visit(new URL("../src/native/index.tsx", import.meta.url));
  assert.ok(seen.size > 8);
  assert.deepEqual([...seen].filter((file) => /services\/|state\/|pages\//.test(file)), []);
});

test("native build: needs an explicit profile and refuses secret keys", () => {
  assert.throws(() => nativeConfig({}), /VITE_NATIVE_PROFILE/);
  assert.throws(() => nativeConfig({ VITE_NATIVE_PROFILE: "prod" }), /VITE_NATIVE_PROFILE/);
  assert.deepEqual(nativeConfig({ VITE_NATIVE_PROFILE: "demo", VITE_SUPABASE_URL: "https://real.test", VITE_SUPABASE_ANON_KEY: "x" }),
    { profile: "demo", url: null, key: null, healthPreview: false, appleSignIn: false, accountDeletion: true });
  const live = (key, url = "https://real.test") => nativeConfig({ VITE_NATIVE_PROFILE: "live", VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key });
  assert.throws(() => live(["sb", "secret", "x"].join("_")), /never/);
  assert.throws(() => live(jwt({ role: "service" + "_role" })), /public anon/);
  assert.throws(() => live("sb_publishable_x", "http://real.test"), /HTTPS/);
  assert.throws(() => live(""), /needs/);
  assert.equal(live(jwt({ role: "anon" })).profile, "live");
});

test("bundle check finds secrets and names no value", () => {
  assert.deepEqual(bundleProblems("const a = 1; demo@mylvl.test", "demo"), []);
  for (const [text, profile] of [[["sb", "secret", "abc"].join("_"), "live"], [jwt({ role: "service" + "_role" }), "live"], [jwt({ role: "anon" }), "demo"],
    ["-----BEGIN " + "PRIVATE KEY-----", "demo"], ["https://abcdefghijklmnopqrst.supabase.co", "demo"], ["demo@mylvl.test", "live"]]) {
    const found = bundleProblems(text, profile);
    assert.equal(found.length, 1, text.slice(0, 12));
    assert.equal(found[0].includes(text), false);
  }
  assert.deepEqual(bundleProblems(jwt({ role: "anon" }), "live"), []);
});

test("deep links: only the exact callback with one code is accepted", () => {
  assert.deepEqual(parseDeepLink(`${AUTH_CALLBACK_URL}?code=abcdef12-3456`), { kind: "auth-code", code: "abcdef12-3456" });
  assert.deepEqual(parseDeepLink(`${AUTH_CALLBACK_URL}/?code=abcdef12-3456`), { kind: "auth-code", code: "abcdef12-3456" });
  for (const bad of ["", "not a url", null, `${APP_ID}://auth/other?code=abcdef12-3456`, `${APP_ID}://evil/callback?code=abcdef12-3456`, `https://auth/callback?code=abcdef12-3456`,
    `${APP_ID}://user@auth/callback?code=abcdef12-3456`, AUTH_CALLBACK_URL, `${AUTH_CALLBACK_URL}?code=short`, `${AUTH_CALLBACK_URL}?code=abcdef12-3456&code=other-code-1`,
    `${AUTH_CALLBACK_URL}?code=abcdef12%3Cscript%3E`, `${AUTH_CALLBACK_URL}?code=abcdef12-3456#x=1`, `${AUTH_CALLBACK_URL}#access` + "_token=forged&refresh" + "_token=forged",
    `${AUTH_CALLBACK_URL}?code=${"a".repeat(5000)}`]) assert.deepEqual(parseDeepLink(bad), { kind: "rejected" }, String(bad).slice(0, 60));
});

test("invalid OAuth callbacks: provider errors become fixed reasons without the provider's text", () => {
  assert.deepEqual(parseDeepLink(`${AUTH_CALLBACK_URL}?error=access_denied&error_description=%3Cb%3Ehello`), { kind: "auth-error", reason: "cancelled" });
  assert.deepEqual(parseDeepLink(`${AUTH_CALLBACK_URL}?error=access_denied&error_code=otp_expired`), { kind: "auth-error", reason: "expired" });
  assert.deepEqual(parseDeepLink(`${AUTH_CALLBACK_URL}#error=server_error`), { kind: "auth-error", reason: "failed" });
  assert.deepEqual(parseDeepLink(`${AUTH_CALLBACK_URL}?error=x&code=abcdef12-3456`), { kind: "auth-error", reason: "failed" });
});

test("sign-in links: a code is exchanged once; warm start, launch link and reload do not repeat it", async () => {
  const codes = [], reports = [];
  const handle = createAuthLinkHandler(async (code) => { codes.push(code); return { error: code.startsWith("bad") ? new Error("no verifier") : null }; });
  const link = `${AUTH_CALLBACK_URL}?code=abcdef12-3456`;
  let open;
  const once = new Map();
  const storage = { getItem: (key) => once.get(key) ?? null, setItem: (key, value) => { once.set(key, value); } };
  const plugins = { app: { addListener: async (event, listener) => { if (event === "appUrlOpen") open = listener; return { remove: async () => {} }; }, getLaunchUrl: async () => ({ url: link }), minimizeApp: async () => {} },
    browser: { open: async () => {}, close: async () => { throw new Error("not implemented on Android"); } } };
  await listenForAuthLinks(plugins, handle, (result) => reports.push(result), storage);
  open({ url: link });
  await listenForAuthLinks(plugins, handle, (result) => reports.push(result), storage);
  assert.deepEqual([codes, reports], [["abcdef12-3456"], ["signed-in"]]);
  assert.equal(await handle(`${AUTH_CALLBACK_URL}?code=bad-code-123`), "failed");
  assert.equal(await createAuthLinkHandler(async () => { throw new Error("offline"); })(link), "failed");
});

test("session storage: ordered, cleared once for a new installation, unreadable means signed out", async () => {
  const log = [];
  const slow = { getItem: async () => { throw new Error("key lost"); }, clear: async () => { log.push("clear"); },
    setItem: async (key) => { await new Promise((resolve) => { setTimeout(resolve, 10); }); log.push(`set ${key}`); }, removeItem: async (key) => { log.push(`remove ${key}`); } };
  const mark = marker(false);
  const storage = createAuthStorage(slow, mark);
  await Promise.all([storage.setItem("a", "1"), storage.removeItem("a")]);
  assert.deepEqual(log, ["clear", "set a", "remove a"], "a late refresh cannot restore a removed session");
  assert.equal(await storage.getItem("a"), null);
  createAuthStorage(slow, mark);
  await new Promise((resolve) => { setTimeout(resolve, 5); });
  assert.equal(log.filter((entry) => entry === "clear").length, 1);
  await assert.rejects(createAuthStorage({ ...slow, setItem: async () => { throw new Error("full"); } }, mark).setItem("a", "1"), /full/);
});

function demoClient(store, backend) {
  return createClient(DEMO_URL, "demo", { global: { fetch: backend }, auth: { flowType: "pkce", detectSessionInUrl: false, persistSession: true, autoRefreshToken: false,
    storage: createAuthStorage(store, marker()), storageKey: "mylvl.auth" } });
}
test("login, restart, expired session and logout with the real Supabase client against the demo backend", async () => {
  const store = memory();
  const first = demoClient(store, createDemoBackend());
  assert.ok((await first.auth.signInWithPassword({ email: DEMO_EMAIL, password: "wrong" })).error);
  assert.equal((await first.auth.signInWithPassword({ email: DEMO_EMAIL, password: DEMO_PASSWORD })).error, null);
  // App restart: new client, new backend memory, same protected storage.
  const second = demoClient(store, createDemoBackend());
  const restored = (await second.auth.getSession()).data.session;
  assert.equal(restored.user.email, DEMO_EMAIL);
  const progress = await second.from("user_progress").select("total_exp").maybeSingle();
  assert.ok(progress.data.total_exp > 0);
  // Expired access: refreshed from storage on the next start.
  const saved = JSON.parse(store.values.get("mylvl.auth"));
  store.values.set("mylvl.auth", JSON.stringify({ ...saved, expires_at: 1 }));
  const third = demoClient(store, createDemoBackend());
  assert.ok((await third.auth.getSession()).data.session.expires_at > Date.now() / 1000);
  // A refresh the server refuses ends the session instead of keeping a dead one.
  store.values.set("mylvl.auth", JSON.stringify({ ...saved, expires_at: 1, ["refresh" + "_token"]: "revoked" }));
  assert.equal((await demoClient(store, createDemoBackend()).auth.getSession()).data.session, null);
  assert.equal((await second.auth.signOut()).error, null);
  assert.equal((await demoClient(store, createDemoBackend()).auth.getSession()).data.session, null);
});

test("demo backend: idempotent award through the shared rule, no other server", async () => {
  const backend = createDemoBackend();
  const client = demoClient(memory(), backend);
  await client.auth.signInWithPassword({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
  const body = { requestKey: "11111111-1111-4111-8111-111111111111", activity: { type: "Running", date: new Date(Date.now() - 3_600_000).toISOString(), duration: 30, distance: 5, calories: 300, source: "screenshot", screenshotConfirmed: true } };
  const one = await client.functions.invoke("award-activity", { body }), two = await client.functions.invoke("award-activity", { body });
  assert.equal(one.error, null);
  assert.deepEqual([one.data.duplicate, two.data.duplicate, one.data.activity_id === two.data.activity_id], [false, true, true]);
  assert.equal((await client.from("activities").select("*").eq("id", one.data.activity_id)).data.length, 1);
  const stats = (await client.rpc("get_my_progression_stats")).data;
  assert.deepEqual([stats.totalActivities, stats.weeklyTrend.length, stats.monthlyTrend.length, stats.runningDistanceKm > 5], [4, 7, 6, true]);
  assert.equal(stats.weeklyTrend.reduce((sum, day) => sum + day.xp, 0), (await client.from("user_progress").select("total_exp").maybeSingle()).data.total_exp);
  await assert.rejects(backend("https://example.test/rest/v1/profiles"), TypeError);
  assert.ok((await client.from("unknown_table").select("*")).error);
});

test("native requests: Edge Functions go through the native client without Origin, everything else stays", async () => {
  const sent = [], passed = [];
  const run = createNativeFetch({ request: async (options) => { sent.push(options); return { status: 200, headers: { "Content-Type": "application/json" }, data: '{"ok":true}' }; } },
    async (input) => { passed.push(String(input)); return new Response("{}"); });
  const answer = await run("https://p.test/functions/v1/award-activity", { method: "POST", headers: { Authorization: "Bearer x" }, body: '{"a":1}' });
  assert.deepEqual(await answer.json(), { ok: true });
  assert.deepEqual([sent[0].data, sent[0].headers.authorization, "origin" in sent[0].headers, sent[0].disableRedirects], [{ a: 1 }, "Bearer x", false, true]);
  await run("https://p.test/rest/v1/activities");
  assert.equal(passed.length, 1);
});

test("network loss and abort: one attempt, a normal fetch error, no silent repetition", async () => {
  let calls = 0;
  const run = createNativeFetch({ request: async () => { calls += 1; throw new Error("java.net.UnknownHostException p.test"); } }, fetch);
  await assert.rejects(run("https://p.test/functions/v1/award-activity", { method: "POST", body: "{}" }), (error) => error instanceof TypeError && !/java/.test(error.message));
  assert.equal(calls, 1);
  const hanging = createNativeFetch({ request: () => new Promise(() => {}) }, fetch);
  const control = new AbortController();
  const pending = hanging("https://p.test/functions/v1/x", { method: "POST", body: "{}", signal: control.signal });
  setTimeout(() => control.abort(), 5);
  await assert.rejects(pending, { name: "AbortError" });
});

test("read-only test build: every write is refused by default", async () => {
  const decide = (method, path, body = "") => readOnlyDecision(method, `https://p.test${path}`, body);
  assert.deepEqual([decide("POST", "/auth/v1/token?grant_type=password"), decide("POST", "/auth/v1/logout"), decide("GET", "/rest/v1/activities"), decide("POST", "/functions/v1/garmin-personal", '{"action":"status"}')], ["allow", "allow", "allow", "allow"]);
  for (const [method, path, body] of [["POST", "/auth/v1/signup"], ["POST", "/auth/v1/recover"], ["POST", "/auth/v1/otp"], ["PUT", "/auth/v1/user"], ["POST", "/rest/v1/activities"], ["PATCH", "/rest/v1/profiles"],
    ["DELETE", "/rest/v1/activities"], ["POST", "/rest/v1/rpc/peki_save_coach_state"], ["POST", "/rest/v1/rpc/unknown"], ["POST", "/functions/v1/award-activity", "{}"], ["POST", "/functions/v1/garmin-personal", '{"action":"sync"}'],
    ["POST", "/functions/v1/peki-adaptive", "not json"], ["POST", "/storage/v1/object/x"]]) assert.equal(decide(method, path, body), "refuse", `${method} ${path}`);
  assert.equal(decide("POST", "/rest/v1/rpc/archive_my_ended_seasons"), "skip");
  let reached = 0;
  const guarded = createReadOnlyFetch(async () => { reached += 1; return new Response("{}"); });
  assert.equal((await guarded("https://p.test/functions/v1/award-activity", { method: "POST", body: "{}" })).status, 403);
  assert.equal(reached, 0);
});

test("links and Android back", () => {
  const origin = "https://localhost";
  assert.deepEqual(["/import", "https://localhost/x", "https://example.test/", "mailto:a@b.test", "http://example.test", "javascript:alert(1)", "intent://x", "https://localhost.evil.test/"].map((href) => classifyLink(href, origin)),
    ["internal", "internal", "browser", "system", "blocked", "blocked", "blocked", "browser"]);
  assert.equal(classifyLink("capacitor://localhost/x", "capacitor://localhost"), "internal");
  assert.equal(backAction({ dialogOpen: true, path: "/", canGoBack: false }), "close-dialog");
  assert.equal(backAction({ dialogOpen: false, path: "/", canGoBack: true }), "minimize");
  assert.equal(backAction({ dialogOpen: false, path: "/import", canGoBack: true }), "back");
  assert.equal(backAction({ dialogOpen: false, path: "/import", canGoBack: false }), "home");
});

test("native projects: same identifiers, minimal permissions, no backup, health only in the preview", () => {
  const config = JSON.parse(read("capacitor.config.json"));
  assert.equal(config.appId, APP_ID);
  assert.equal(config.loggingBehavior, "none", "native logs would contain sign-in links");
  const permissions = (xml) => [...xml.matchAll(/<uses-permission android:name="([^"]+)"/g)].map((match) => match[1]);
  const main = read("android/app/src/main/AndroidManifest.xml");
  assert.match(main, /EmojiCompatInitializer" tools:node="remove"/, "no dependency on the font service of Google Play services");
  assert.deepEqual(permissions(main), ["android.permission.INTERNET", "android.permission.CAMERA"]);
  assert.match(main, /android:allowBackup="false"/);
  assert.match(main, /android:usesCleartextTraffic="false"/);
  assert.match(main, /android:host="auth" android:path="\/callback"/);
  assert.match(main, /android:scheme="\$\{applicationId\}"/);
  assert.match(read("android/app/build.gradle"), new RegExp(`applicationId "${APP_ID}"`));
  assert.deepEqual(permissions(read("android/app/src/health/AndroidManifest.xml")), ["READ_EXERCISE", "READ_DISTANCE", "READ_ACTIVE_CALORIES_BURNED", "READ_HEART_RATE"].map((name) => `android.permission.health.${name}`));
  const info = read("ios/App/App/Info.plist"), health = read("ios/App/App/Info-Health.plist");
  assert.match(info, /<key>CFBundleURLSchemes<\/key>\s*<array>\s*<string>\$\(PRODUCT_BUNDLE_IDENTIFIER\)<\/string>/);
  const project = read("ios/App/App.xcodeproj/project.pbxproj");
  assert.equal(project.split(`"${APP_ID}$(MYLVL_BUNDLE_SUFFIX)"`).length, 3);
  assert.equal(project.split('MYLVL_BUNDLE_SUFFIX = "";').length, 3);
  assert.doesNotMatch(read("ios/App/App/Health.entitlements"), /background/);
  assert.match(read("ios/App/App/HealthBackground.swift"), /^#if MYLVL_HEALTH && MYLVL_HEALTH_BACKGROUND/);
  assert.doesNotMatch(health, /UIBackgroundModes|BGTaskScheduler/);
  assert.match(info, /NSCameraUsageDescription/);
  assert.doesNotMatch(info, /NSHealth/);
  assert.equal(health.replace(/\t<key>NSHealthShareUsageDescription<\/key>\n\t<string>[^<]*<\/string>\n/, ""), info, "the two files differ only in the health text");
  assert.doesNotMatch(health, /NSHealthUpdateUsageDescription/, "read-only");
  assert.match(read("ios/App/App/HealthKitPlugin.swift"), /^#if MYLVL_HEALTH/);
  assert.equal((read("ios/App/App.xcodeproj/project.pbxproj").match(/MYLVL_SWIFT_FLAGS = ""/g) ?? []).length, 2, "health is off by default");
});

test("mobile workflows: test builds use no secrets, the release stays manual", () => {
  for (const name of ["mobile-android", "mobile-ios"]) {
    const text = read(`.github/workflows/${name}.yml`);
    assert.doesNotMatch(text, /secrets\.|vars\.|pull_request_target/);
    assert.deepEqual([...text.matchAll(/SUPABASE_\w+: (.*)/g)].map((match) => match[1]).filter((value) => !["https://preview.invalid", "sb_publishable_compile_check_only"].includes(value)), []);
    assert.match(text, /VITE_NATIVE_PROFILE: demo/);
  }
  const release = read(".github/workflows/mobile-release.yml");
  assert.doesNotMatch(release, /pull_request|push:/);
  assert.equal((release.match(/environment: mobile-release/g) ?? []).length, 3);
});
