// Training view in the browser: structure graphic, sections, instructions, week overview and plan changes for saved plans
// of both engines, on small phones and on the desktop, in German and English. Synthetic data, no network.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { generateScientificPlan } from "../../shared/domain/peki/scientific/planner.ts";
import { TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { callsTo, localDay, skipReason, startApp } from "./support/harness.mjs";
import { unit } from "../support/trainingViewFixtures.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const contexts = [];
afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); });
const shots = process.env.E2E_SHOTS;
const PHONES = { small: { viewport: { width: 320, height: 640 } }, phone: { viewport: { width: 390, height: 844 } }, desktop: { viewport: { width: 1280, height: 900 } } };

async function open(email, state, { size = "phone", locale = "de-CH", activities = [], path = "/peki?view=plan", setup } = {}) {
  const user = app.double.addUser({ email });
  app.double.setCoachState(user, state);
  for (const row of activities) app.double.db.activities.push({ user_id: user.id, ...row });
  setup?.(user);
  const context = await app.newContext({ user, locale, ...PHONES[size], ...(size === "desktop" ? {} : { isMobile: true, hasTouch: true }) });
  contexts.push(context);
  const page = await context.newPage(), errors = [];
  if (shots) { // sharp pictures for a person: double density, no sticky bars over the content
    await (await context.newCDPSession(page)).send("Emulation.setDeviceMetricsOverride", { ...PHONES[size].viewport, deviceScaleFactor: 2, mobile: size !== "desktop" });
    await page.addInitScript(() => addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = "header,nav[aria-label],.cp-header,.cp-bottom-nav{visibility:hidden!important}"; document.head.append(s); }));
  }
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(path);
  return { user, page, errors };
}
const noOverflow = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no horizontal overflow`);
  const cut = await page.locator(".peki-structure, .peki-week-overview, .peki-change-details").evaluateAll((list) => list.filter((e) => e.offsetWidth && e.scrollWidth > e.clientWidth + 1).length);
  assert.equal(cut, 0, `${name}: nothing is cut off`);
};
const shoot = async (locator, name) => { if (shots) await locator.screenshot({ path: `${shots}/${name}.png` }); };
const runRow = (id, day, minutes, km) => ({ id, activity_type: "running", activity_date: day + "T07:00:00.000Z", duration: minutes, duration_minutes: minutes, distance_km: km, source: "screenshot", source_key: id, validation_status: "user_confirmed", metadata: {} });
const feedback = { rpe: 4, recovery: "normal", pain: "none", savedAt: new Date().toISOString() };

/** A development plan (locked stage, only stored here) whose current week holds the given sessions. */
function developmentState(keys, { done = true, performance = true } = {}) {
  const history = Array.from({ length: 14 }, (_, i) => ({ id: "h" + i, type: "running", date: localDay(-2 - i * 2) + "T07:00:00.000Z", duration: i % 3 ? 45 : 80, distance: i % 3 ? 7.5 : 13, source: "screenshot", validationStatus: "user_confirmed" }));
  const profile = { eventName: "E2E Marathon", eventDate: localDay(112), distanceKm: 42.195, experience: "experienced", trainingDays: [0, 2, 3, 5], longRunDay: 0, currentWeeklyKm: 40, recentLongestKm: 18, trainingYears: 5, raceExperience: "hm",
    performanceResults: performance ? [{ distanceKm: 21.0975, timeMinutes: 122, date: localDay(-20), kind: "race_best", source: "self_reported" }] : [] };
  const result = generateScientificPlan({ profile, activities: history, now: new Date().toISOString(), context: TEST_ONLY_CONTEXT, planId: "00000000-0000-4000-8000-0000000000f1", development: { history } });
  assert.equal(result.status, "planCandidate");
  const plan = result.plan, week = plan.weeks[1], start = Date.parse(week.startsOn + "T00:00:00Z");
  week.workouts = keys.map(([id, key], i) => unit(id, key, { id: `view-${i}`, week: week.number, date: new Date(start + i * 864e5).toISOString().slice(0, 10) }));
  if (done) { Object.assign(week.workouts[0], { status: "completed", linkedActivityId: "view-run", feedback }); Object.assign(week.workouts[1], { status: "missed" }); }
  return { schemaVersion: 1, plan, history: [] };
}
const legacyState = () => ({ schemaVersion: 1, history: [], plan: generatePekiPlan({ eventName: "E2E HM", eventDate: localDay(84), distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced", trainingDays: [1, 3, 5, 6], recentConsistencyWeeks: 12, recoveryBaseline: "normal", footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8) }) });
const MIXED = [["W05", "40"], ["W25", "w12_8x400m108F.200m90_c10"], ["W28", "w12_2x720sT.180_c10"], ["W27", "w10_L60-120-180-120-60G.90_c10"], ["W29", "w12_U25_c10"], ["W06", "20"], ["W32", "e40_2x900sK.300_e20"]];
const openAll = async (page) => { for (const row of await page.locator("#peki-week-view .peki-workout-row").all()) await row.click(); };

for (const [size, locale] of [["small", "de-CH"], ["phone", "de-CH"], ["desktop", "en"]]) {
  test(`development plan: structure, instructions and week overview (${size}, ${locale})`, { skip: skipReason }, async () => {
    const state = developmentState(MIXED), de = locale === "de-CH", stored = JSON.stringify(state.plan);
    const { user, page, errors } = await open(`e2e-view-${size}@example.test`, state, { size, locale, activities: [runRow("view-run", state.plan.weeks[1].workouts[0].date, 43, 7.1)] });
    const view = page.locator("#peki-week-view");
    await view.waitFor();
    const heading = view.locator("#peki-week-title");
    if (!/2/.test(await heading.innerText())) await page.getByRole("button", { name: de ? "Nächste Woche" : "Next week" }).click();
    const overview = view.getByTestId("peki-week-overview");
    const figures = await overview.innerText();
    assert.match(figures, de ? /Geplant\s+7 Einheiten · [\s\S]*Geschätzt\s+≈ [\s\S]*Erledigt\s+1 von 7 · 1 verpasst[\s\S]*Gelaufen\s+43 min · 7.1 km[\s\S]*Langer Lauf/ : /Planned\s+7 sessions · [\s\S]*Estimated\s+≈ [\s\S]*Done\s+1 of 7 · 1 missed[\s\S]*Run\s+43 min · 7.1 km[\s\S]*Long run/);
    await openAll(page);
    const charts = view.getByTestId("peki-structure-chart");
    assert.equal(await charts.count(), 7);
    // The drawn widths follow the seconds of each block.
    const ratio = await charts.nth(1).locator(".peki-structure-block").evaluateAll((list) => list[0].getBoundingClientRect().width / list[1].getBoundingClientRect().width);
    assert.ok(Math.abs(ratio / (720 / 108) - 1) < 0.25, `warm-up and 400 m in proportion (${ratio})`);
    const steps = (await view.getByTestId("peki-workout-steps").allInnerTexts()).join("\n");
    assert.match(steps, de ? /8 × 400 m[\s\S]*Pause: 7 × 200 m[\s\S]*2 × 12 min Schwelle[\s\S]*5 Abschnitte[\s\S]*2 × 15 min Wettkampftempo/ : /8 × 400 m[\s\S]*Recovery: 7 × 200 m[\s\S]*2 × 12 min threshold[\s\S]*5 sections[\s\S]*2 × 15 min race pace/);
    assert.match(steps, /\d:\d\d[–\d:]* min\/km/);
    assert.match(await view.getByTestId("peki-actual-run").innerText(), /43 min · 7.1 km/);
    if (!de) assert.doesNotMatch(await view.innerText(), /Einlaufen|Vorgabe|Schätzung|Geplant/);
    await noOverflow(page, size);
    await shoot(overview, `week-${size}`);
    for (const [i, name] of ["easy", "8x400", "threshold", "fartlek", "tempo", "recovery", "long-marathon"].entries()) await shoot(view.locator(".peki-day-workout").nth(i), `${name}-${size}`);
    if (size === "desktop") await shoot(view, "week-full-desktop");
    // Showing a plan writes nothing.
    assert.equal(callsTo(app.double, "/rest/v1/rpc/peki_save_coach_state").filter((c) => c.userId === user.id).length, 0);
    assert.equal(JSON.stringify(app.double.db.peki_coach_state.find((r) => r.user_id === user.id).state.plan), stored);
    assert.deepEqual(errors, []);
  });
}

test("no reliable pace: effort instead of an invented pace", { skip: skipReason }, async () => {
  const state = developmentState([["W13", "3x3"], ["W05", "40"]], { done: false });
  delete state.plan.scientific.development; // a scientific plan without any pace basis
  delete state.plan.scientific.package4;
  const { page } = await open("e2e-view-nopace@example.test", state, { size: "small" });
  const view = page.locator("#peki-week-view");
  await view.waitFor();
  if (!/2/.test(await view.locator("#peki-week-title").innerText())) await page.getByRole("button", { name: "Nächste Woche" }).click();
  await openAll(page);
  const text = await view.getByTestId("peki-structure").first().innerText();
  assert.match(text, /3 × 3 min Schwelle[\s\S]*RPE 6–7[\s\S]*Noch nicht schätzbar[\s\S]*Eine verlässliche Pace gibt es noch nicht/);
  assert.doesNotMatch(text, /min\/km/);
  await noOverflow(page, "no pace");
  await shoot(view.locator(".peki-day-workout").first(), "no-pace-small");
});

test("plan of the earlier engine: described intervals, whole runs, recovery week, taper and race day", { skip: skipReason }, async () => {
  const state = legacyState();
  const { page, errors } = await open("e2e-view-legacy@example.test", state, { size: "small" });
  const view = page.locator("#peki-week-view");
  await view.waitFor();
  await openAll(page);
  assert.match((await view.getByTestId("peki-workout-steps").allInnerTexts()).join("\n"), /3 × 5 min kontrolliert zügig[\s\S]*Pause: 2 × 3 min/);
  assert.match(await view.getByTestId("peki-week-overview").innerText(), /Geplant\s+4 Einheiten · [\d.]+ km[\s\S]*Gelaufen\s+Noch kein verknüpfter Lauf/);
  await noOverflow(page, "earlier engine");
  await shoot(view.locator('.peki-day-workout:has([data-type="controlled"])').first(), "legacy-quality-small");
  const seen = [];
  for (;;) { seen.push(await view.locator(".peki-week-overview").innerText().catch(() => "")); const next = page.getByRole("button", { name: "Nächste Woche" }); if (await next.isDisabled()) break; await next.click(); }
  assert.match(seen.join("\n"), /Regenerationswoche[\s\S]*Tapering[\s\S]*Wettkampf am/);
  await openAll(page);
  await shoot(view, "legacy-race-week-small");
  assert.deepEqual(errors, []);
});

test("latest adjustment names the session with its values before and after", { skip: skipReason }, async () => {
  const state = legacyState(), w = state.plan.weeks.flatMap((x) => x.workouts).find((x) => x.kind === "quality" && x.date > localDay(0));
  const { page } = await open("e2e-view-change@example.test", state, { path: "/peki", setup: (user) => app.double.db.peki_adaptation_events.push({ id: "e2e-view-event", user_id: user.id, action: "reduce_effort",
    reason_key: "Repeated high effort or very tired recovery was reported.", applied_at: new Date().toISOString(), before_snapshot: { date: w.date, distanceKm: 8, effort: w.effort }, after_snapshot: { date: w.date, distanceKm: 6.8, effort: "Easy conversational effort; defer quality work." },
    data_basis_keys: [], heuristic_keys: [], evidence_claim_ids: [], reverted_at: null }) });
  const card = page.getByTestId("cp-last-change");
  await card.waitFor();
  assert.match(await card.innerText(), /Grund: [\s\S]*Kontrollierte Tempoeinheit[\s\S]*Distanz\s+Bisher 8 km\s*→\s*Neu 7 km[\s\S]*Anstrengung/);
  await noOverflow(page, "plan change");
  await shoot(card, "plan-change-phone");
});

for (const [size, locale] of [["small", "de-CH"], ["desktop", "en"]]) {
  test(`eased tempo session: week row, next session, day, detail, graphic and change show the same current target (${size}, ${locale})`, { skip: skipReason }, async () => {
    const de = locale === "de-CH", state = legacyState(), pace = { min: 290, max: 305 }, OLD = /4:50|5:05/;
    // The next session was a tempo session with a stored pace; an adjustment eased it and carried the pace along.
    const week = state.plan.weeks.find((x) => x.startsOn <= localDay(0) && localDay(0) <= x.endsOn), all = state.plan.weeks.flatMap((x) => x.workouts);
    const next = all.find((x) => x.date >= localDay(0)), quality = all.find((x) => x.kind === "quality"), later = all.find((x) => x.kind === "quality" && x.date > next.date);
    Object.assign(next, { kind: "quality", title: quality.title, purpose: quality.purpose, structure: quality.structure, effort: "Easy conversational effort; defer quality work.", distanceKm: 6.8, paceSecondsPerKm: pace });
    delete next.selfReportedEasyPaceSecondsPerKm;
    later.paceSecondsPerKm = pace; // unchanged tempo session: its pace stays
    const change = { before: { date: next.date, distanceKm: 8, effort: quality.effort, paceSecondsPerKm: pace }, after: { date: next.date, distanceKm: 6.8, effort: next.effort, paceSecondsPerKm: pace } };
    state.plan.adjustments.push({ id: `peki-adapt:6.11.0:reduce_effort:${next.id}:x`, createdAt: new Date().toISOString(), reason: "Repeated high effort or very tired recovery was reported.", change: JSON.stringify(change) });
    const stored = JSON.stringify(state.plan), { user, page, errors } = await open(`e2e-view-eased-${size}@example.test`, state, { size, locale, path: "/peki", setup: (u) => app.double.db.peki_adaptation_events.push({ id: `e2e-eased-${size}`, user_id: u.id, action: "reduce_effort",
      reason_key: "Repeated high effort or very tired recovery was reported.", applied_at: new Date().toISOString(), before_snapshot: change.before, after_snapshot: change.after, data_basis_keys: [], heuristic_keys: [], evidence_claim_ids: [], reverted_at: null }) });
    const effort = de ? /Lockeres Gesprächstempo/ : /Easy conversational effort/;
    const card = page.getByTestId("cp-next-session");
    await card.waitFor();
    assert.match(await card.innerText(), effort); assert.doesNotMatch(await card.innerText(), OLD);
    await shoot(card, `eased-next-${size}`);
    // The old pace is named once: as the value before the change.
    const last = page.getByTestId("cp-last-change");
    await last.waitFor();
    assert.match(await last.innerText(), de ? /Tempobereich\s+Bisher 4:50–5:05 min\/km\s*→\s*Neu —/ : /Pace range\s+Before 4:50–5:05 min\/km\s*→\s*Now —/);
    if (week.workouts.includes(next)) {
      await page.locator(".cp-week-dot-button").nth((new Date(next.date + "T00:00:00Z").getUTCDay() + 6) % 7).click();
      const day = page.getByTestId("cp-day-detail").locator(".cp-day-session").first();
      assert.match(await day.innerText(), effort); assert.doesNotMatch(await day.innerText(), OLD);
    }
    await card.getByRole("button").click();
    const session = page.getByTestId("peki-focused-workout");
    await session.waitFor();
    assert.match(await session.getByTestId("peki-row-guide").innerText(), effort);
    const text = await session.innerText();
    assert.doesNotMatch(text, OLD); assert.doesNotMatch(text, /\d:\d\d–\d:\d\d/);
    assert.match(text, de ? /Diese Einheit wurde angepasst[\s\S]*Eine verlässliche Pace gibt es noch nicht/ : /This session was adjusted[\s\S]*There is no reliable pace yet/);
    assert.equal(await session.getByTestId("peki-structure").getAttribute("data-type"), "easy");
    assert.equal(await session.locator('.peki-structure-block[data-role="work"]').count(), 0);
    assert.equal(await session.getByTestId("peki-workout-pace").count(), 0);
    await noOverflow(page, `eased ${size}`);
    await shoot(session, `eased-session-${size}`);
    // The unchanged tempo session keeps its pace in the row, the detail and the instruction.
    const own = page.locator(`#peki-workout-${later.id}`);
    for (let i = 0; i < 12 && !(await own.count()); i += 1) await page.getByRole("button", { name: de ? "Nächste Woche" : "Next week" }).click();
    assert.match(await own.getByTestId("peki-row-guide").innerText(), /4:50–5:05/);
    await own.locator(".peki-workout-row").click();
    assert.match(await own.getByTestId("peki-workout-pace").innerText(), /4:50–5:05/);
    assert.match(await own.getByTestId("peki-instruction").innerText(), de ? /Der Tempobereich gilt/ : /Each pace range applies/);
    assert.equal(JSON.stringify(app.double.db.peki_coach_state.find((r) => r.user_id === user.id).state.plan), stored);
    assert.deepEqual(errors, []);
  });
}
