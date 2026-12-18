// Phase 9.5d.2: simulated browser tests (Supabase test double, no network) for the scientific engine in the
// authorised local test context: the update button (preview → confirm → RPC peki_upgrade_plan), preservation of
// completed and linked history, a concurrent change (MP409), the plan check of a scientific plan and the safety
// overlay. Without the device flag the new engine stays invisible (production default).
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { callsTo, localDay, skipReason, startApp } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const upgradeCalls = () => callsTo(app.double, "/rest/v1/rpc/peki_upgrade_plan");
const saveCalls = () => callsTo(app.double, "/rest/v1/rpc/peki_save_coach_state");
const allWorkouts = (state) => state.plan.weeks.flatMap((week) => week.workouts);

/** A synthetic legacy 1.1.0 plan that started eight days ago, with one completed workout carrying feedback. */
function legacyState() {
  const plan = generatePekiPlan({ eventName: "E2E HM", eventDate: localDay(84), distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14,
    experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8) });
  const done = allWorkouts({ plan }).find((w) => w.date < localDay(0));
  Object.assign(done, { status: "completed", feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: new Date().toISOString() } });
  return { schemaVersion: 1, plan, history: [] };
}
/** Synthetic runs of the last four weeks (5 runs per block, 40–80 min) so the base is observed. */
function syntheticRuns() {
  const rows = [];
  for (let day = 2; day <= 28; day += 2) {
    const long = day % 6 === 0;
    rows.push({ id: `e2e-sci-run-${day}`, activity_type: "running", activity_date: localDay(-day) + "T07:00:00.000Z", duration: long ? 80 : 45, duration_minutes: long ? 80 : 45,
      distance_km: long ? 13 : 7.5, source: "screenshot", source_key: `e2e-sci-run-${day}`, validation_status: "user_confirmed", metadata: {} });
  }
  return rows;
}

const openContexts = [];
afterEach(async () => { await Promise.all(openContexts.splice(0).map((context) => context.close())); });
async function pekiPage(email, { state, activities = [], path = "/peki?view=plan", flag = true }) {
  const user = app.double.addUser({ email });
  if (state) app.double.setCoachState(user, state);
  for (const row of activities) app.double.db.activities.push({ user_id: user.id, ...row });
  const context = await app.newContext({ user });
  openContexts.push(context);
  if (flag) await context.addInitScript(() => localStorage.setItem("mylvl.pekiScientificTest", "1"));
  const page = await context.newPage();
  await page.goto(path);
  return { user, context, page };
}

test("without the device flag the scientific update stays hidden (production default)", { skip: skipReason }, async () => {
  const { page } = await pekiPage("e2e-sci-off@example.test", { state: legacyState(), flag: false });
  await page.getByTestId("peki-plan-view").waitFor();
  await page.getByText("Plan weeks").first().waitFor();
  assert.equal(await page.getByTestId("peki-plan-upgrade").count(), 0);
});

test("the update button previews, confirms through peki_upgrade_plan and keeps history", { skip: skipReason }, async () => {
  const state = legacyState();
  const { user, page } = await pekiPage("e2e-sci-upgrade@example.test", { state, activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.waitFor();
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  const [upgradesBefore, savesBefore] = [upgradeCalls().length, saveCalls().length];
  assert.equal(upgradesBefore + savesBefore, 0, "nothing is stored before the confirmation");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-plan-upgrade-preview").waitFor();
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  assert.equal(upgradeCalls().length, 1, "the update uses the RPC");
  assert.equal(saveCalls().length, 0, "never the generic save path");
  const [call] = upgradeCalls();
  assert.ok(call.body.p_request_id, "a request id makes the call idempotent");
  const stored = app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state;
  assert.equal(stored.plan.engineVersion, "2.0.0");
  assert.equal(stored.plan.planId, state.plan.planId);
  const completed = allWorkouts(JSON.parse(JSON.stringify(state))).filter((w) => w.status === "completed");
  assert.ok(completed.length > 0);
  for (const w of completed) assert.deepEqual(allWorkouts(stored).find((x) => x.id === w.id), w, "completed workouts are byte-identical");
  assert.ok(stored.plan.adjustments.at(-1).id.startsWith("peki-upgrade:"));
  // The new plan shows structured, time-based sessions.
  await page.getByTestId("peki-workout-steps").first().waitFor({ state: "attached" });
});

test("a concurrent change between preview and confirmation is rejected with MP409 and nothing is overwritten", { skip: skipReason }, async () => {
  const state = legacyState();
  const { user, page } = await pekiPage("e2e-sci-conflict@example.test", { state, activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-plan-upgrade-preview").waitFor();
  // Another device changes the plan in the meantime.
  const other = structuredClone(state);
  other.plan.profile = { ...other.plan.profile, eventName: "Changed elsewhere" };
  app.double.setCoachState(user, other);
  await card.getByTestId("peki-upgrade-confirm").click();
  await page.getByText("The plan changed in the meantime. Reload it and review the update again.").waitFor();
  const stored = app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state;
  assert.equal(stored.plan.profile.eventName, "Changed elsewhere");
  assert.equal(stored.plan.engineVersion, state.plan.engineVersion);
});

test("warning signs in the check-in show the stop overlay and change nothing", { skip: skipReason }, async () => {
  const state = legacyState();
  const { user, page } = await pekiPage("e2e-sci-stop@example.test", { state, activities: syntheticRuns() });
  const before = upgradeCalls().length;
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-checkin-warning").check();
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-message").waitFor();
  assert.equal(await card.getByTestId("peki-plan-upgrade-preview").count(), 0, "no plan is proposed under a stop");
  assert.equal(upgradeCalls().length, before);
  assert.deepEqual(app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state, state);
});

test("the plan check of a scientific plan reviews the next days and replays a request id without a second change", { skip: skipReason }, async () => {
  const { previewScientificUpgrade } = await import("../../shared/domain/peki/scientific/revision.ts");
  const { TEST_ONLY_CONTEXT } = await import("../../shared/domain/peki/scientific/config.ts");
  const runs = syntheticRuns();
  const activities = runs.map((row) => ({ id: row.id, type: "running", date: row.activity_date, duration: row.duration_minutes, distance: row.distance_km, source: "screenshot", validationStatus: "user_confirmed" }));
  const now = new Date().toISOString();
  const upgraded = previewScientificUpgrade({ state: legacyState(), activities, now, context: TEST_ONLY_CONTEXT, requestId: "e2e-seed",
    readiness: { reportedAt: now, recovery: "fresh", complaints: "none" } });
  assert.ok(upgraded.ok, "seed plan");
  const { page } = await pekiPage("e2e-sci-check@example.test", { state: upgraded.next, activities: runs });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByText("Plan check").first().waitFor();
  await card.getByTestId("peki-checkin-recovery").selectOption("very_tired");
  await card.getByTestId("peki-upgrade-open").click();
  // Very tired → "reduced": demanding sessions of the next days are replaced by easy ones (preview) or nothing changes.
  await page.waitForFunction(() => document.querySelector('[data-testid="peki-plan-upgrade-preview"], [data-testid="peki-upgrade-message"]'));
  assert.equal(await card.getByTestId("peki-plan-upgrade-preview").count(), 1, "very tired reduces the next demanding session");
  {
    assert.ok(await card.getByTestId("peki-review-proposals").count(), "each change is listed with its reason");
    const before = upgradeCalls().length;
    await card.getByTestId("peki-upgrade-confirm").click();
    await card.getByTestId("peki-upgrade-done").waitFor();
    assert.equal(upgradeCalls().length, before + 1);
    // Replaying the same request id is a no-op (idempotency of the RPC contract).
    const last = upgradeCalls().at(-1);
    const replay = await page.evaluate(async ({ body }) => {
      const token = JSON.parse(Object.entries(localStorage).find(([key]) => key.includes("auth-token"))?.[1] ?? "{}").access_token;
      const response = await fetch("/rest/v1/rpc/peki_upgrade_plan", { method: "POST", headers: { "content-type": "application/json", apikey: "e2e-dummy-publishable-key", authorization: "Bearer " + token }, body: JSON.stringify(body) });
      return { status: response.status, json: await response.json() };
    }, { body: last.body });
    assert.equal(replay.status, 200);
    assert.equal(replay.json.replayed, true);
  }
});
