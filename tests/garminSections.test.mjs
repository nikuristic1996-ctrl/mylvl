// Recognition of fast sections out of FIT files: the 20 binding scenarios, limits, damaged files, privacy, server handler.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import * as sdk from "@garmin/fitsdk";
import { FIT_LIMITS, FitFileError, readFitFile, readLimited, unzipFit } from "../supabase/functions/_shared/fitFile.ts";
import { garminFileRequest, handleGarminSections } from "../supabase/functions/garmin-sections/handler.ts";
import { detectSections } from "../shared/domain/activitySections/detect.ts";
import { belongsTo, compareWithPlan, readStored, sectionsByActivity, toPekiSections, toStored } from "../shared/domain/activitySections/handover.ts";
import { dist, fitRun, part, START, zip } from "./support/fitRun.mjs";
import { fileOf, reps, SCENARIOS, times } from "./support/fitScenarios.mjs";

const read = (bytes) => readFitFile(bytes, sdk), detect = async (list, options) => detectSections(await read(fitRun(list, options)));
const scenario = async (id) => { const s = SCENARIOS.find((x) => x.id === id), d = detectSections(await read(fileOf(s))); return { d, c: s.plan && compareWithPlan(s.plan, d, s.answer) }; };
const near = (a, b, share = 0.02) => assert.ok(Math.abs(a - b) <= Math.max(2, b * share), `${a} is not close to ${b}`);
/** [status, source, reliability, pattern, repetitions, fast seconds, fast metres] */
const EXPECTED = {
  1: ["detected", "workout", "high", "distance_intervals", 5, 480, 2000], 2: ["detected", "workout", "medium", "distance_intervals", 8, 768, 3200],
  3: ["detected", "lap_key", "medium", "distance_intervals", 5, 725, 3000], 4: ["detected", "lap_key", "medium", "time_intervals", 6, 1080, 4408],
  5: ["detected", "workout", "high", "distance_intervals", 3, 588, 2400], 6: ["detected", "workout", "high", "distance_intervals", 5, 445, 2000],
  7: ["detected", "workout", "high", "distance_intervals", 5, 480, 2000], 8: ["detected", "lap_key", "medium", "distance_intervals", 5, 480, 2000],
  9: ["none", "none", "none", "none", 0, 0, undefined], 10: ["detected", "lap_key", "medium", "distance_intervals", 4, 788, 3200],
  11: ["detected", "workout", "high", "time_intervals", 4, 1200, 4511], 12: ["detected", "lap_key", "medium", "mixed", 7, 960, 3840],
  13: ["suspected", "speed", "low", "continuous", 1, 1500, 5597], 14: ["detected", "workout", "medium", "time_intervals", 2, 2400, 8276],
  15: ["detected", "workout", "high", "distance_intervals", 5, 480, 2000], 16: ["unclear", "none", "none", "none", 0, 0, undefined],
  17: ["detected", "workout", "low", "distance_intervals", 3, 288, 1200], 18: ["detected", "workout", "high", "distance_intervals", 5, 480, 2000],
  19: ["detected", "workout", "low", "distance_intervals", 4, 784, 3200], 20: ["detected", "workout", "high", "distance_intervals", 5, 480, 2000],
};
for (const s of SCENARIOS) test(`scenario ${s.id}: ${s.title}`, async () => {
  const { d } = await scenario(s.id), [status, source, reliability, pattern, n, seconds, meters] = EXPECTED[s.id];
  assert.deepEqual([d.status, d.source, d.reliability, d.pattern, d.summary.reps], [status, source, reliability, pattern, n]);
  near(d.summary.workSeconds, seconds); if (meters === undefined) assert.equal(d.summary.workMeters, undefined); else near(d.summary.workMeters, meters);
  assert.equal(d.sections.filter((x) => x.kind === "work").length, n);
  if (d.sections.length && s.id !== 17) near(d.sections.reduce((k, x) => k + x.seconds, 0), d.total.seconds);
  assert.equal(toPekiSections(toStored(d)) !== undefined, d.status === "detected" && ["high", "medium"].includes(d.reliability));
});

test("planned against recorded: facts of the scenarios", async () => {
  const c = async (id) => (await scenario(id)).c;
  assert.deepEqual((await c(2)).reps, { planned: 5, done: 8, cut: 0 });
  assert.equal((await c(3)).length, "longer"); assert.deepEqual((await c(4)).reps, { planned: 3, done: 6, cut: 0 });
  assert.equal((await c(5)).aborted, true); assert.equal((await c(1)).aborted, false);
  assert.equal((await c(6)).pace, "faster"); assert.equal((await c(1)).pace, "planned");
  assert.equal((await c(7)).extraEasySeconds, 900); near((await c(7)).workSeconds, 480);
  for (const id of [16, 17, 19]) assert.deepEqual([(await c(id)).usable, (await c(id)).reps], [false, undefined], `scenario ${id} proves nothing`);
  assert.deepEqual((await c(20)).conflicts, ["reps"]);
  const longer = compareWithPlan(SCENARIOS[0].plan, await detect(reps(times(5, () => dist(400, 240, "interval")), { rest: 180 })));
  assert.equal(longer.rest, "longer");
});

test("an answer and a recording that differ never prove more than planned (review of PR 101: 3 planned, 5 answered, 8 recorded)", async () => {
  const plan = { reps: 3, seconds: 180, restSeconds: 90, pace: { min: 240, max: 250 } }, eight = await detect(reps(times(8, () => part(180, 245, "interval"))));
  const both = compareWithPlan(plan, eight, { done: "different", reps: 5, pace: "planned" });
  assert.deepEqual([both.reps.done, both.conflicts, both.proof], [8, ["reps"], { reps: 5, above: false }]);
  const other = compareWithPlan(plan, await detect(reps(times(5, () => part(180, 245, "interval")))), { done: "different", reps: 8 });
  assert.deepEqual([other.conflicts, other.proof], [["reps"], { reps: 5, above: false }]);
  assert.deepEqual(compareWithPlan(plan, eight, { done: "planned" }).proof, { reps: 3, above: false }); assert.deepEqual(compareWithPlan(plan, eight, { done: "none" }).proof, { reps: 0, above: false });
  assert.deepEqual(compareWithPlan(plan, eight, { done: "different", reps: 8 }).proof, { reps: 8, above: true }, "both agree"); assert.deepEqual(compareWithPlan(plan, eight).proof, { reps: 8, above: true }, "no answer");
  assert.deepEqual(compareWithPlan(plan, eight, { done: "different", reps: 8, each: 120 }).conflicts, ["length"]); assert.equal(compareWithPlan(plan, eight, { done: "different", reps: 8, pace: "slower" }).proof.above, false);
});

test("ladders and mixed fast parts are recognised, but not turned into equal repetitions", async () => {
  const ladder = await detect(reps([60, 120, 180, 120, 60].map((s) => part(s, 250, "interval"))));
  assert.deepEqual([ladder.pattern, ladder.summary.reps, ladder.summary.eachSeconds], ["mixed", 5, undefined]);
  const c = compareWithPlan({ reps: 3, seconds: 180 }, ladder); assert.deepEqual([c.length, c.proof.above], ["unequal", false]);
});

test("recognition details: cut repetition, standing recoveries, strides, two kinds of fast parts, easy steps", async () => {
  const cut = await detect(reps([...times(3, () => dist(800, 245, "interval")), part(80, 245, "interval", { goal: { meters: 800 } })]));
  assert.deepEqual([cut.summary.reps, cut.summary.cutReps, cut.sections.filter((x) => x.cut).length], [3, 1, 1]);
  const lapCut = await detect(reps([...times(3, () => dist(800, 245)), dist(300, 245)]), { laps: "key" });
  assert.deepEqual([lapCut.summary.reps, lapCut.summary.cutReps], [3, 1]);
  const standing = await detect([part(900, 345), ...times(5, () => [dist(400, 240), part(90, 20_000)]).flat(), part(600, 345)], { laps: "key" });
  assert.deepEqual([standing.status, standing.summary.reps, standing.summary.recoverySeconds], ["detected", 5, 90]);
  const strides = await detect([part(2400, 345, "warmup"), ...times(6, () => [part(20, 200, "active"), part(70, 400, "recovery")]).flat(), part(300, 345, "cooldown")]);
  assert.deepEqual([strides.pattern, strides.summary.reps, strides.summary.eachSeconds], ["strides", 6, 20]);
  const two = await detect(reps([part(1200, 270, "active"), ...times(4, () => part(20, 200, "active"))]));
  assert.deepEqual([two.summary.reps, two.pattern], [5, "mixed"]);
  const marathon = await detect([part(3000, 350, "active"), part(2400, 290, "active"), part(900, 350, "active")], { autoToo: true });
  assert.deepEqual([marathon.status, marathon.pattern, marathon.summary.reps, marathon.reliability], ["detected", "continuous", 1, "medium"]);
  near(marathon.summary.workSeconds, 2400);
  const press = await detect([part(900, 345), part(1500, 268), part(720, 345)], { laps: "key", autoToo: true });
  assert.deepEqual([press.pattern, press.summary.reps, press.reliability], ["continuous", 1, "medium"]);
});

test("nothing is invented where nobody can tell", async () => {
  const easyStep = await detect([part(2700, 345, "active")], { autoToo: true });
  assert.deepEqual([easyStep.status, easyStep.summary.reps], ["none", 0]);
  const landmarks = await detect([part(700, 345), part(500, 340), part(900, 350), part(600, 338)], { laps: "key" });
  assert.deepEqual([landmarks.status, landmarks.reasons], ["unclear", ["NO_PACE_CONTRAST"]]);
  const progression = await detect(times(9, (_, i) => part(360, 360 - i * 8)), { laps: "auto" });
  assert.notEqual(progression.status, "detected");
  const autoIntervals = await detect(reps(times(5, () => dist(400, 240))), { laps: "auto" });
  assert.deepEqual([autoIntervals.status, autoIntervals.summary.reps], ["unclear", 0]);
  const evenOut = await detect(reps(times(5, () => dist(400, 344, "interval")), { warm: 900 }));
  assert.deepEqual([evenOut.status, evenOut.reasons], ["unclear", ["NO_PACE_CONTRAST"]]);
  const fastFirst = await detect([dist(1000, 240), part(90, 400), dist(1000, 240)], { laps: "key" });
  assert.equal(fastFirst.status, "unclear");
  assert.deepEqual((await detect([part(1800, 150)], { laps: "auto", sport: "cycling" })).reasons, ["NOT_A_RUN"]);
  const gap = await detect(reps(times(3, () => dist(800, 245, "interval"))), { gap: [950, 1050] });
  assert.deepEqual([gap.reliability, gap.reasons], ["low", ["RECORDING_GAP"]]);
  const lapsOnly = await detect(reps(times(5, () => dist(400, 240, "interval"))), { records: false });
  assert.deepEqual([lapsOnly.status, lapsOnly.summary.reps], ["detected", 5]);
});

test("damaged and hostile files end in a fixed code or in low reliability, never in a crash", async () => {
  const good = fitRun(reps(times(5, () => dist(400, 240, "interval")))), code = async (p) => { try { await p; return "ok"; } catch (e) { assert.ok(e instanceof FitFileError, String(e)); assert.equal(e.message, e.code); return e.code; } };
  assert.equal(await code(read(new Uint8Array(0))), "not_a_fit_file");
  assert.equal(await code(read(new TextEncoder().encode("<html>sign in</html>".repeat(20)))), "not_a_fit_file");
  assert.equal(await code(read(new Uint8Array(FIT_LIMITS.bytes + 1))), "file_too_large");
  const wrongSum = good.slice(); wrongSum[wrongSum.length - 1] ^= 0xff;
  const bad = detectSections(await read(wrongSum)); assert.deepEqual([bad.reliability, bad.reasons.includes("FILE_DAMAGED"), toPekiSections(toStored(bad))], ["low", true, undefined]);
  // 150 deterministic variants: flipped bytes and cuts.
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const small = fitRun([part(60, 345, "warmup"), part(40, 240, "interval"), part(60, 345, "cooldown")]);
  for (let i = 0; i < 150; i += 1) {
    const b = i % 3 ? small.slice() : small.slice(0, rnd(small.length)); for (let k = 0; i % 3 && k < 1 + i % 5; k += 1) b[rnd(b.length)] = rnd(256);
    const result = await code(read(b).then((r) => { const d = detectSections(r); assert.ok(readStored(toStored(d)), "always a valid document"); if (!r.complete) assert.equal(toPekiSections(toStored(d)), undefined); }));
    assert.ok(["ok", "not_a_fit_file", "file_unreadable", "file_too_complex"].includes(result), result);
  }
  let now = 0; assert.equal(await code(readFitFile(good, sdk, () => (now += 6_000))), "file_too_complex", "time limit");
  // A field of size 0 in the first definition.
  const zero = good.slice(); zero[14 + 7] = 0; assert.equal(await code(read(zero)), "file_too_complex");
});

test("ZIP: only one FIT file, with limits against bombs and broken directories", async () => {
  const fit = fitRun([part(600, 345)], { laps: "auto" }), code = async (b) => { try { await unzipFit(b); return "ok"; } catch (e) { assert.ok(e instanceof FitFileError, String(e)); return e.code; } };
  assert.deepEqual(await unzipFit(zip([["1_ACTIVITY.fit", fit]])), fit); assert.deepEqual(await unzipFit(zip([["1.FIT", fit]], { store: true })), fit);
  assert.equal((await read(zip([["1.fit", fit], ["readme.txt", new Uint8Array(3)]]))).seconds, 600);
  assert.equal(await code(zip([["a.fit", fit], ["b.fit", fit]])), "zip_unsupported"); assert.equal(await code(zip([["a.gpx", fit]])), "zip_unsupported");
  assert.equal(await code(zip(times(11, (_, i) => [`${i}.txt`, new Uint8Array(1)]))), "zip_unsupported");
  const bomb = new Uint8Array(FIT_LIMITS.bytes * 4);
  assert.equal(await code(zip([["a.fit", bomb]])), "file_too_large"); assert.equal(await code(zip([["a.fit", bomb]], { lie: 1000 })), "file_too_large", "the size in the directory is not believed");
  const z = zip([["a.fit", fit]]); assert.equal(await code(z.slice(0, z.length - 30)), "zip_damaged"); assert.equal(await code(z.slice(200)), "zip_damaged");
  for (let i = 0; i < z.length; i += 97) { const b = z.slice(); b[i] ^= 0x5a; await code(b); }
  await assert.rejects(readLimited(new Blob([new Uint8Array(50)]).stream(), 49), { code: "file_too_large" });
});

test("position, heart rate, names, serial numbers and times of day never reach the stored document", async () => {
  const rec = await read(fitRun(reps(times(5, () => dist(400, 240, "interval"))), { position: true }));
  assert.doesNotMatch(JSON.stringify(rec), /position|private name|987654321|56500\d{4}|serial/i);
  const stored = toStored(detectSections(rec)), text = JSON.stringify(stored);
  assert.doesNotMatch(text, /heart|position|2026|startedAt|name/i); assert.ok(text.length < 3000);
  assert.deepEqual(readStored(JSON.parse(text)), stored);
  for (const change of [(o) => { o.sections[0].lat = 1; }, (o) => { o.sections[0].s = -1; }, (o) => { o.sections[0].k = "x"; }, (o) => { o.status = "sure"; }, (o) => { o.reasons = ["free text"]; }]) { const o = JSON.parse(text); change(o); assert.equal(readStored(o), null); }
  for (const v of [null, 5, "x", [], {}]) assert.equal(readStored(v), null);
});

test("duplicates and wrong links", async () => {
  const one = await scenario(18), again = await scenario(18), eight = await scenario(2), row = (id, d, linked) => ({ providerActivityId: id, linkedActivityId: linked, startedAt: new Date(START).toISOString(), sections: toStored(d) });
  assert.deepEqual(toStored(one.d), toStored(again.d), "reading a file twice gives the same document");
  const twice = sectionsByActivity([row("1", one.d, "run"), row("2", again.d, "run")]);
  assert.equal(twice.get("run").filter((x) => x.intensity === "active").length, 5, "imported twice, counted once");
  const clash = sectionsByActivity([row("1", one.d, "run"), row("2", eight.d, "run")]);
  assert.equal(clash.has("run"), false, "two different recordings of one activity prove nothing"); assert.equal(clash.has("garmin-import:1"), true);
  const total = one.d.total, own = { startedAt: total.startedAt, durationSeconds: total.seconds, distanceMeters: total.meters };
  assert.equal(belongsTo(total, own), true); assert.equal(belongsTo(total, { ...own, durationSeconds: null, distanceMeters: null }), true);
  assert.equal(belongsTo(total, { ...own, startedAt: new Date(START + 864e5).toISOString() }), false); assert.equal(belongsTo(total, { ...own, distanceMeters: total.meters * 1.2 }), false);
  assert.equal(belongsTo(total, { ...own, durationSeconds: total.seconds * 0.8 }), false); assert.equal(belongsTo({ seconds: 1 }, own), false); assert.equal(belongsTo(total, { ...own, startedAt: "x" }), false);
});

// ---- Server handler ----
const OWNER = "00000000-0000-4000-8000-000000000001", ID = "123456789", JWT = `h.${Buffer.from(JSON.stringify({ exp: 4102444800 })).toString("base64url")}.s`;
function server({ env = {}, user = OWNER, row, garmin, saveError } = {}) {
  const calls = { fetch: [], rpc: [], reads: 0, keys: [] }, values = { SUPABASE_URL: "https://project.invalid", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", GARMIN_OWNER_USER_ID: OWNER, GARMIN_PERSONAL_API_KEY: "key-secret", ...env };
  const query = { select: () => query, eq: () => query, maybeSingle: async () => { calls.reads += 1; return { data: row ?? null, error: null }; } };
  return { calls, call: (path, init = {}) => handleGarminSections(new Request("https://edge.invalid/garmin-sections" + path, { method: "POST", ...init, headers: { Authorization: "Bearer session", ...(init.headers ?? {}) } }), {
    env: (k) => values[k], sdk,
    createClient: (_u, key) => { calls.keys.push(key); return { from: () => query, rpc: async (name, args) => { calls.rpc.push([name, args]); return { data: true, error: saveError ?? null }; }, auth: { getUser: async () => ({ data: { user: user ? { id: user } : null }, error: null }) } }; },
    fetch: async (url, init2) => { calls.fetch.push([url, init2]); return garmin ? garmin(url) : new Response("no", { status: 500 }); },
  }) };
}
const file = () => fitRun(reps(times(5, () => dist(400, 240, "interval")))), importRow = (over = {}) => ({ started_at: new Date(START).toISOString(), duration_seconds: 2340, distance_meters: 7245, ...over });
const answer = async (r) => ({ status: r.status, ...(await r.json()) });

test("handler: only the owner, and a file is analysed without any Garmin request or storage", async () => {
  const s = server(), ok = await answer(await s.call("?action=file", { body: file() }));
  assert.deepEqual([ok.status, ok.sections.status, ok.summary.reps, ok.stored], [200, "detected", 5, false]);
  assert.deepEqual([s.calls.fetch.length, s.calls.rpc.length, s.calls.keys], [0, 0, ["anon"]]);
  assert.equal((await server({ user: "00000000-0000-4000-8000-000000000002" }).call("?action=file", { body: file() })).status, 403);
  assert.equal((await server({ user: null }).call("?action=file", { body: file() })).status, 401);
  assert.equal((await server().call("?action=file", { body: file(), headers: { Authorization: "" } })).status, 401);
  assert.equal((await server().call("?action=file", { body: file(), headers: { Origin: "https://evil.example" } })).status, 403);
  assert.equal((await server().call("?action=file", { method: "GET" })).status, 405);
  for (const q of ["", "?action=x", "?action=activity", "?action=file&id=1%27or", "?action=activity&id=../token"]) assert.equal((await server().call(q, { body: file() })).status, 400, q);
  assert.deepEqual(await answer(await server().call("?action=file", { body: new Uint8Array(FIT_LIMITS.bytes + 1) })), { status: 413, code: "file_too_large" });
  assert.deepEqual(await answer(await server().call("?action=file", { body: "text" })), { status: 422, code: "not_a_fit_file" });
});

test("handler: the Garmin download is locked by default and asks nobody", async () => {
  for (const value of [undefined, "false", "1", "TRUE"]) { const s = server({ env: { GARMIN_FIT_DOWNLOAD_ENABLED: value }, row: importRow() }); assert.deepEqual(await answer(await s.call(`?action=activity&id=${ID}`)), { status: 409, code: "garmin_download_locked" }); assert.deepEqual([s.calls.fetch.length, s.calls.reads], [0, 0]); }
});

test("handler: unlocked download uses the official route, checks the activity and stores only sections", async () => {
  const env = { GARMIN_FIT_DOWNLOAD_ENABLED: "true" }, garmin = (url) => url.endsWith("/token") ? new Response(JWT) : new Response(zip([["1.fit", file()]]));
  const s = server({ env, row: importRow(), garmin }), ok = await answer(await s.call(`?action=activity&id=${ID}`));
  assert.deepEqual([ok.status, ok.summary.reps, ok.stored, s.calls.rpc.length], [200, 5, false, 0]);
  assert.equal(s.calls.fetch[1][0], `https://personal.connectapi.garmin.com/download-service/files/activity/${ID}`); assert.ok(s.calls.fetch.every(([, i]) => i.redirect === "error" && i.signal));
  const saving = server({ env: { ...env, GARMIN_SECTIONS_STORAGE_ENABLED: "true" }, row: importRow(), garmin }); assert.equal((await answer(await saving.call(`?action=activity&id=${ID}`))).stored, true);
  const [name, args] = saving.calls.rpc[0]; assert.equal(name, "store_garmin_activity_sections"); assert.deepEqual([args.p_user_id, args.p_provider_activity_id], [OWNER, ID]); assert.ok(readStored(args.p_sections));
  const unknown = server({ env, garmin }); assert.equal((await unknown.call(`?action=activity&id=${ID}`)).status, 404); assert.equal(unknown.calls.fetch.length, 0);
  assert.deepEqual(await answer(await server({ row: importRow({ distance_meters: 12000 }) }).call(`?action=file&id=${ID}`, { body: file() })), { status: 409, code: "file_does_not_belong_to_activity" });
  for (const [status, code] of [[401, "garmin_auth_failed"], [403, "garmin_auth_failed"], [404, "garmin_file_missing"], [429, "garmin_rate_limited"], [500, "garmin_unavailable"]]) {
    const text = await (await server({ env, row: importRow(), garmin: (url) => url.endsWith("/token") ? new Response(JWT) : new Response("private detail", { status }) }).call(`?action=activity&id=${ID}`)).text();
    assert.deepEqual(JSON.parse(text), { code });
  }
  const broken = await (await server({ env, row: importRow(), garmin: () => { throw new Error("key-secret"); } }).call(`?action=activity&id=${ID}`)).text(); assert.deepEqual(JSON.parse(broken), { code: "garmin_network_error" });
  assert.throws(() => garminFileRequest("1/../2", "t")); assert.throws(() => garminFileRequest("1", " "));
});

test("prepared only: not deployed, not called by the app, EXP and plans untouched, SDK not copied", () => {
  const src = readFileSync("supabase/functions/garmin-sections/handler.ts", "utf8"), entry = readFileSync("supabase/functions/garmin-sections/index.ts", "utf8"), pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.match(entry, /PREPARED, NOT DEPLOYED/); assert.match(readFileSync("supabase/config.toml", "utf8"), /\[functions\.garmin-sections\]\nverify_jwt = true/);
  for (const w of ["garmin-edge-deploy.yml", "peki-edge-deploy.yml"]) assert.ok(!readFileSync(`.github/workflows/${w}`, "utf8").includes("deploy garmin-sections"));
  assert.doesNotMatch(src, /finalize_activity_award|reserve_garmin|experience_transactions|peki_coach_state|\.(insert|update|upsert|delete)\(/);
  assert.equal(pkg.devDependencies["@garmin/fitsdk"], "21.225.0"); assert.equal(pkg.dependencies["@garmin/fitsdk"], undefined); assert.ok(entry.includes("npm:@garmin/fitsdk@21.225.0"));
});
