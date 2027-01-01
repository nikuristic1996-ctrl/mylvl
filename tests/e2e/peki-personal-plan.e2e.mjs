// Stage A, the personal development plan (docs/scientific-training/CP_SCIENTIFIC_STAGE_A.md): simulated browser tests against the
// real server core and the database double. Synthetic data; the approvals exist only in the double.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { mkdirSync } from "node:fs";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { STAGE_A_APPROVALS, STAGE_A_BASE_CONDITIONS } from "../../shared/domain/peki/scientific/development.ts";
import { callsTo, localDay, skipReason, startApp } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const contexts = [];
afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); app?.double.scientific.setMode("off"); if (app) app.double.config.developmentContext = null; });
const SHOTS = process.env.E2E_SHOTS; // local review only, never stored
const shot = async (page, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.getByTestId("peki-personal-plan").screenshot({ path: `${SHOTS}/${name}.png` }); } };
const units = (plan) => plan.weeks.flatMap((w) => w.workouts), stored = (user) => JSON.parse(JSON.stringify(app.double.db.peki_coach_state.find((r) => r.user_id === user.id).state));
const previews = () => callsTo(app.double, "/functions/v1/peki-scientific").filter((c) => c.body?.action === "preview" || c.body?.action === "confirm");
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const row = (day, minutes, o = {}) => ({ id: `e2e-a-${day}`, activity_type: "running", activity_date: localDay(day) + "T07:00:00.000Z", duration: minutes, duration_minutes: minutes, distance_km: Math.round(minutes / 0.6) / 10, source: "screenshot", source_key: `e2e-a-${day}`, validation_status: "user_confirmed", metadata: {}, ...o });
const runs = (shift = 0) => Array.from({ length: 20 }, (_, i) => row(shift - 2 - 2 * i, i % 3 === 2 ? 75 : 45));
function legacy() {
  const plan = generatePekiPlan({ eventName: "E2E Lauf", eventDate: localDay(110), distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 12, experience: "experienced", trainingDays: [1, 3, 5, 0], performanceResults: [], today: localDay(-15) });
  Object.assign(units(plan).find((w) => w.date < localDay(0)), { status: "completed", feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: new Date().toISOString() } });
  return JSON.parse(JSON.stringify({ schemaVersion: 1, plan, history: [] }));
}
async function open(email, { access = true, personal = true, approved = true, locale = "de", activities = runs(), path = "/peki?view=plan", viewport = { width: 390, height: 844 }, previewOnly = false, state = legacy() } = {}) {
  const user = app.double.addUser({ email }); app.double.setCoachState(user, state); app.double.db.activities.push(...activities.map((r) => ({ user_id: user.id, ...r, id: r.id + email, source_key: r.id + email })));
  if (access) { const s = app.double.scientific; s.setMode("pilot"); s.setGrant(user.id, true); s.optIn(user.id); if (personal) s.setPersonalPlan(user.id, true); }
  if (previewOnly) app.double.scientific.setPreviewOnly(user, true);
  if (approved) app.double.config.developmentContext = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(STAGE_A_APPROVALS), base: new Set(STAGE_A_BASE_CONDITIONS) };
  const context = await app.newContext({ user, locale, viewport }); contexts.push(context); const page = await context.newPage(); await page.goto(path);
  return { user, page, card: page.getByTestId("peki-personal-plan") };
}

test("ordinary account: nothing new is shown, the plan of the previous engine works as before", { skip: skipReason }, async () => {
  const { user, page, card } = await open("a-none@example.test", { access: false, approved: false }), before = structuredClone(stored(user));
  await page.locator(".peki-week-view").waitFor(); await page.waitForTimeout(300); assert.equal(await card.count(), 0); assert.equal(await page.getByTestId("peki-week-reassessment").count(), 0); assert.deepEqual(stored(user), before);
});

test("locked as in production: missing approvals are listed, there is no way to switch and no update in place", { skip: skipReason }, async () => {
  for (const [email, o] of [["a-lock@example.test", { approved: false }], ["a-look@example.test", { approved: false, access: false, previewOnly: true }], ["a-nogrant@example.test", { personal: false }]]) {
    const { page, card } = await open(email, o); await card.waitFor();
    assert.equal(await card.getByTestId("peki-engine-mode").getAttribute("data-mode"), "previous"); const text = await card.getByTestId("peki-personal-missing").innerText();
    if (o.personal === false) assert.match(text, /noch nicht freigeschaltet/); else { assert.match(text, /48/); await card.locator("summary").click(); assert.match(await card.innerText(), /SW-S4-1 · .*MED-19/s); await shot(page, "locked"); }
    assert.equal(await page.getByTestId("peki-personal-open").count(), 0); assert.equal(await page.getByTestId("peki-return-open").count(), 0); assert.ok(await overflow(page) <= 1);
  }
});

test("switch, link, missed week, calculate again and the way back: every step previewed, confirmed and archived", { skip: skipReason }, async () => {
  const { user, page, card } = await open("a-flow@example.test", { activities: [...runs(), row(-4, 50, { id: "e2e-a-other", activity_type: "other" })] }), first = structuredClone(stored(user));
  assert.equal(await page.getByTestId("peki-plan-upgrade").count(), 0, "the update in place is gone");
  await card.getByTestId("peki-personal-open").click(); const preview = card.getByTestId("peki-personal-preview"); await preview.waitFor();
  assert.match(await preview.innerText(), /Neuer Plan, erste Einheit am/); assert.match(await card.getByTestId("peki-personal-data").innerText(), /Letzte 28 Tage[\s\S]*«Andere»/); assert.deepEqual(stored(user), first, "a preview saves nothing"); assert.ok(await overflow(page) <= 1); await shot(page, "switch");
  await card.getByTestId("peki-personal-confirm").dblclick(); await page.locator('[data-testid="peki-engine-mode"][data-mode="personal"]').waitFor();
  const switched = structuredClone(stored(user)); assert.deepEqual(switched.history, [first.plan]); assert.ok(units(switched.plan).every((w) => w.date > localDay(0))); assert.equal(previews().filter((c) => c.body.action === "confirm").length, 1);
  await shot(page, "active");
  // Two weeks later (server and browser move the plan instead of the clock): one week run, the last one missed.
  const moved = structuredClone(switched), shift = (d) => new Date(Date.parse(d) - 14 * 864e5).toISOString().slice(0, 10), s = moved.plan.scientific;
  for (const w of moved.plan.weeks) { for (const k of ["startsOn", "endsOn", "planStartsOn", "planEndsOn"]) if (w[k]) w[k] = shift(w[k]); for (const u of w.workouts) u.date = shift(u.date); }
  s.today = shift(s.today); s.development.planStart = shift(s.development.planStart); s.development.weeks.forEach((w) => { w.monday = shift(w.monday); }); s.development.decision.on = shift(s.development.decision.on); moved.plan.profile.eventDate = shift(moved.plan.profile.eventDate);
  app.double.db.peki_coach_state.find((r) => r.user_id === user.id).state = moved; app.double.db.activities = app.double.db.activities.filter((r) => r.user_id !== user.id);
  app.double.db.activities.push(...runs(-10).map((r) => ({ user_id: user.id, ...r, id: "m" + r.id, source_key: "m" + r.id })), { user_id: user.id, ...row(-9, 40, { id: "m-a" }) });
  await page.goto("/"); await page.getByTestId("home-reassessment").waitFor(); assert.equal(await page.getByRole("link", { name: /Los geht/ }).count(), 0);
  await page.goto("/peki"); await page.getByTestId("peki-cta-blocked").waitFor(); assert.match(await page.getByTestId("cp-next-session").innerText(), /neu berechnen/);
  await page.getByTestId("cp-next-session").getByRole("button").click(); await card.getByTestId("peki-reassessment").waitFor(); await page.getByTestId("peki-week-reassessment").waitFor(); assert.match(await card.innerText(), /Letzte Woche/); await shot(page, "reassessment");
  const waiting = structuredClone(stored(user)); await card.getByTestId("peki-personal-open").click(); await preview.waitFor(); assert.deepEqual(stored(user), waiting, "nothing is adjusted by itself");
  await card.getByTestId("peki-personal-confirm").click(); await card.getByTestId("peki-reassessment").waitFor({ state: "detached" });
  const again = structuredClone(stored(user)); assert.deepEqual(again.history, [first.plan, waiting.plan]);
  // The way back, also after the pilot was switched off.
  app.double.scientific.setMode("off"); await page.reload(); await card.getByTestId("peki-return-open").click(); await card.getByTestId("peki-return-preview").waitFor(); assert.deepEqual(stored(user), again); await shot(page, "return"); assert.ok(await overflow(page) <= 1);
  await card.getByTestId("peki-return-confirm").click(); await card.waitFor({ state: "detached" });
  const back = stored(user); assert.deepEqual(back.history, [first.plan, waiting.plan, again.plan]); assert.equal(back.plan.scientific, undefined); assert.ok(units(back.plan).every((w) => w.date >= localDay(0) && w.status === "planned"));
});

test("a break of two weeks: no plan is calculated, the reason is explained", { skip: skipReason }, async () => {
  const { user, page, card } = await open("a-break@example.test", { locale: "en", activities: runs(-20), viewport: { width: 1280, height: 900 } }), before = structuredClone(stored(user));
  await card.getByTestId("peki-personal-open").click(); await card.getByTestId("peki-personal-message").waitFor();
  assert.match(await card.getByTestId("peki-personal-message").innerText(), /own medical approval/); assert.match(await card.getByTestId("peki-personal-data").innerText(), /22 days ago/); assert.equal(await page.getByTestId("peki-personal-confirm").count(), 0); assert.deepEqual(stored(user), before);
});

test("new account: without a run the builder says what is missing, with enough runs it leads to the personal plan", { skip: skipReason }, async () => {
  const build = async (email, o) => {
    const x = await open(email, { locale: "en", path: "/peki", state: null, ...o }), { page } = x;
    await page.getByLabel("Event name").fill("E2E first plan"); await page.getByLabel("Race date").fill(localDay(110)); await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Current running per week (km)").fill("30"); await page.getByRole("button", { name: "Continue" }).click();
    const days = page.locator("fieldset", { hasText: "Available running days" }).locator('input[type="checkbox"]'); for (const i of [1, 3, 5]) await days.nth(i).check();
    await page.getByRole("button", { name: "Preview my plan" }).click(); return x;
  };
  const empty = await build("a-new-empty@example.test", { activities: [] });
  await empty.page.getByRole("alert").filter({ hasText: "Recorded runs are missing" }).last().waitFor(); assert.equal(await empty.page.getByText("Could not build a plan").count(), 0);
  assert.equal(previews().filter((c) => c.userId === empty.user.id && c.body.action === "confirm").length, 0);
  const ready = await build("a-new-runs@example.test", {}); await ready.page.locator(".peki-preview").waitFor(); assert.equal(app.double.db.peki_coach_state.find((r) => r.user_id === ready.user.id)?.state ?? null, null, "a preview saves nothing");
  await ready.page.locator(".peki-preview").getByRole("button", { name: /save|confirm|use|accept/i }).first().click(); await ready.page.locator(".peki-preview").waitFor({ state: "detached" });
  assert.ok(stored(ready.user).plan.scientific.development, "the personal development plan is stored");
  assert.equal(await ready.page.getByText("Could not build a plan").count(), 0); assert.equal(await ready.page.getByText("Recorded runs are missing").count(), 0);
});
