// Final validation (UI): the Package 3 and Package 4 cards on a plan state replayed through the real server core
// (tests/e2e/support/scientificReplay.mjs), with the server and page clocks fixed to the replayed Monday. Covered:
// locked by default, the check-in that the server needs before it offers more load or faster paces, preview, confirm
// and reject in DE and EN, the new reason texts, and no horizontal overflow at 320 / 360 / 390 px. Synthetic data only;
// production keeps every Package 3/4 approval locked and Scientific off.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { pinClock, skipReason, startApp } from "./support/harness.mjs";
import { e2eClock } from "./support/supabaseDouble.mjs";
import { activityRows, replayUntil } from "./support/scientificReplay.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const open = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  if (!app) return;
  app.double.scientific.setMode("off");
  Object.assign(app.double.config, { responseDelays: {}, scientificNow: null, package2Context: null, package3Context: null, package4Context: null });
  e2eClock.offsetMs = 0;
});

async function contexts() {
  const { TEST_ONLY_CONTEXT } = await import("../../shared/domain/peki/scientific/config.ts");
  const { P3_ALL_APPROVALS } = await import("../../shared/domain/peki/scientific/package3.ts");
  const { P4_ALL_APPROVALS } = await import("../../shared/domain/peki/scientific/package4.ts");
  const { FOUNDATIONS, P2_APPROVALS } = await import("../../docs/scientific-training/repro-package4/package4-sim.mjs");
  return {
    package2Context: { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS, approvals: new Set(P2_APPROVALS) },
    package3Context: { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_ALL_APPROVALS) },
    package4Context: { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P4_ALL_APPROVALS), foundations: FOUNDATIONS },
  };
}
/** Loads a replayed scenario for a new synthetic user and opens the plan view (`unlock`: synthetic Package 2–4 context). */
async function replayedPage(email, key, monday, { locale = "de-CH", width = 360, unlock = true } = {}) {
  const replay = await replayUntil(key, monday);
  e2eClock.offsetMs = Date.parse(replay.now) - Date.now();
  app.double.config.scientificNow = replay.now;
  if (unlock) Object.assign(app.double.config, await contexts());
  const user = app.double.addUser({ email });
  app.double.setCoachState(user, replay.state);
  for (const row of activityRows(replay.activities)) app.double.db.activities.push({ user_id: user.id, ...row });
  for (const link of replay.links) app.double.db.peki_activity_links.push({ user_id: user.id, ...link });
  app.double.scientific.setMode("pilot"); app.double.scientific.setGrant(user.id, true); app.double.scientific.optIn(user.id);
  const context = await app.newContext({ user, locale: locale === "en" ? "en" : "de-CH", viewport: { width, height: 900 } });
  open.push(context);
  await pinClock(context, Date.parse(replay.now));
  const page = await context.newPage();
  await page.goto("/peki?view=plan");
  return { user, page };
}
const stored = (user) => app.double.db.peki_coach_state.find((row) => row.user_id === user.id)?.state;
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
async function freshCheckIn(card) {
  await card.getByTestId("peki-checkin").waitFor();
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
}

test("final validation: Package 3/4 cards stay hidden without approvals, also on a replayed scientific plan", { skip: skipReason }, async () => {
  const { page } = await replayedPage("e2e-final-locked@example.test", "10K-improved", "2027-02-08", { unlock: false });
  await page.getByTestId("peki-plan-upgrade").waitFor().catch(() => {});
  await page.waitForTimeout(500);
  for (const id of ["peki-progression", "peki-pacing", "peki-package2"]) assert.equal(await page.getByTestId(id).count(), 0, id);
});

test("final validation: P3 asks for a check-in, then previews and confirms a volume step (DE, 320/360/390 px)", { skip: skipReason }, async () => {
  const { page, user } = await replayedPage("e2e-final-p3@example.test", "10K-improved", "2027-02-08", { width: 320 });
  const card = page.getByTestId("peki-progression");
  await card.waitFor();
  // Without a current check-in the server does not offer more training: the card asks for one.
  await card.getByTestId("peki-progression-checkin-note").waitFor();
  assert.equal(await card.getByTestId("peki-progression-open").count(), 0);
  await freshCheckIn(card);
  await card.getByTestId("peki-progression-open").waitFor();
  assert.match(await card.getByTestId("peki-progression-recommendation").innerText(), /umfang/i);
  for (const width of [320, 360, 390]) { await page.setViewportSize({ width, height: 900 }); assert.ok(await noOverflow(page), `overflow at ${width} px`); }
  const before = structuredClone(stored(user));
  await card.getByTestId("peki-progression-open").click();
  await card.getByTestId("peki-progression-preview").waitFor();
  assert.deepEqual(stored(user), before, "a preview stores nothing");
  await page.setViewportSize({ width: 320, height: 900 });
  assert.ok(await noOverflow(page), "preview fits 320 px");
  await card.getByTestId("peki-progression-confirm").click();
  await card.getByTestId("peki-progression-message").waitFor();
  const plan = stored(user).plan;
  assert.equal(plan.scientific.package3.step.decision, "develop_volume");
  assert.equal(plan.scientific.package3.dose.weeklyMinutes, 140);
});

test("final validation: P3 rejection keeps the dose and is recorded (EN, 390 px)", { skip: skipReason }, async () => {
  const { page, user } = await replayedPage("e2e-final-p3r@example.test", "10K-improved", "2027-02-08", { locale: "en", width: 390 });
  const card = page.getByTestId("peki-progression");
  await card.waitFor();
  await freshCheckIn(card);
  await card.getByTestId("peki-progression-reject-open").click();
  await card.getByTestId("peki-progression-preview").waitFor();
  assert.match(await card.getByTestId("peki-progression-preview").innerText(), /reject|keep|declin/i);
  const weeksBefore = JSON.stringify(stored(user).plan.weeks);
  await card.getByTestId("peki-progression-confirm").click();
  await card.getByTestId("peki-progression-message").waitFor();
  const state = stored(user);
  assert.equal(JSON.stringify(state.plan.weeks), weeksBefore, "a rejection changes no workout");
  assert.ok(state.plan.adjustments.some((a) => a.id.includes("p3") || /reject/i.test(a.reason)), "the rejection is documented");
  assert.ok(await noOverflow(page));
});

test("final validation: P4 race-specific step rejected (EN 320 px) – the reason is shown, the progression card judges on its own", { skip: skipReason }, async () => {
  const { page, user } = await replayedPage("e2e-final-p4r@example.test", "HM-sub2", "2027-01-11", { locale: "en", width: 320 });
  const card = page.getByTestId("peki-pacing");
  await card.waitFor();
  await freshCheckIn(card);
  await card.getByTestId("peki-pacing-reject-open").waitFor();
  assert.ok(await noOverflow(page), "pace card with check-in fits 320 px");
  await card.getByTestId("peki-pacing-reject-open").click();
  await card.getByTestId("peki-pacing-preview").waitFor();
  await card.getByTestId("peki-pacing-confirm").click();
  await page.waitForFunction(() => !document.querySelector("[data-testid=peki-pacing-preview]"));
  const p4 = stored(user).plan.scientific.package4;
  assert.ok(stored(user).plan.adjustments.some((a) => a.change?.includes?.("race_specific") || /reject|declin/i.test(a.reason)), "rejection documented");
  assert.equal(p4?.raceSpecific ?? false, false, "no race-specific sessions after the rejection");
  // The pace card names the user's decision (check-in kept on the card). The progression is not held back by it:
  // its volume step (190 → 195 min) would change no regular week of the plan (stage 1), so the card offers none and says why.
  await freshCheckIn(card).catch(() => {});
  await card.getByTestId("peki-pacing-reasons").waitFor();
  assert.match(await card.getByTestId("peki-pacing-reasons").innerText(), /You declined (a suggestion this week|this step)/);
  const progression = page.getByTestId("peki-progression");
  await freshCheckIn(progression);
  const reasons = progression.getByTestId("peki-progression-reasons");
  await reasons.filter({ hasText: "No further step fits your current limits." }).waitFor();
  assert.doesNotMatch(await reasons.innerText(), /You declined/);
  assert.equal(await progression.getByTestId("peki-progression-open").count(), 0, "no step that does not reach the plan");
  for (const width of [320, 360, 390]) { await page.setViewportSize({ width, height: 900 }); assert.ok(await noOverflow(page), `overflow at ${width} px`); }
});

test("final validation: P4 card in DE at 360 px shows the data basis and pace ranges with the race-specific preview", { skip: skipReason }, async () => {
  const { page, user } = await replayedPage("e2e-final-p4@example.test", "HM-sub2", "2027-01-11", { width: 360 });
  const card = page.getByTestId("peki-pacing");
  await card.waitFor();
  await card.getByTestId("peki-pacing-basis").waitFor();
  await freshCheckIn(card);
  await card.getByTestId("peki-pacing-open").click();
  await card.getByTestId("peki-pacing-preview").waitFor();
  assert.equal(await card.getByTestId("peki-pacing-effect").count(), 1);
  assert.ok(await noOverflow(page));
  await card.getByTestId("peki-pacing-confirm").click();
  await page.waitForFunction(() => !document.querySelector("[data-testid=peki-pacing-preview]"));
  assert.equal(stored(user).plan.scientific.package4.raceSpecific, true);
});

test("final validation: P3 and P4 – a changed check-in drops the preview, also when the answer arrives late", { skip: skipReason }, async () => {
  for (const [name, key, monday] of [["progression", "10K-improved", "2027-02-08"], ["pacing", "HM-sub2", "2027-01-11"]]) {
    const { page, user } = await replayedPage(`e2e-final-stale-${name}@example.test`, key, monday);
    const card = page.getByTestId("peki-" + name), preview = card.getByTestId(`peki-${name}-preview`);
    await card.waitFor();
    const before = structuredClone(stored(user));
    await freshCheckIn(card);
    await card.getByTestId(`peki-${name}-open`).click();
    await preview.waitFor();
    await card.getByTestId("peki-checkin-complaints").selectOption("affects_running");
    assert.equal(await preview.count(), 0, name + ": dropped at once");
    // Late answer to a request with the earlier check-in.
    await card.getByTestId("peki-checkin-complaints").selectOption("none");
    await card.getByTestId(`peki-${name}-open`).waitFor();
    app.double.config.responseDelays = { "/functions/v1/peki-scientific:preview": [1500] };
    const late = page.waitForResponse((r) => r.url().includes("peki-scientific") && r.request().postDataJSON()?.action === "preview");
    await card.getByTestId(`peki-${name}-open`).click();
    await card.getByTestId("peki-checkin-complaints").selectOption("affects_running");
    assert.equal((await (await late).json()).status, "preview");
    await page.waitForTimeout(300);
    assert.equal(await preview.count(), 0, name + ": not restored by the late answer");
    assert.deepEqual(stored(user), before, "nothing was stored");
    app.double.config.responseDelays = {};
  }
});

for (const [name, key, monday] of [["progression", "10K-improved", "2027-02-08"], ["pacing", "HM-sub2", "2027-01-11"]]) {
  test(`final validation: ${name} card – the check-in is locked while a confirmation is running, then usable again`, { skip: skipReason }, async () => {
    const { page, user } = await replayedPage(`e2e-final-lock-${name}@example.test`, key, monday);
    const card = page.getByTestId("peki-" + name), checkIn = card.getByTestId("peki-checkin");
    const fields = [checkIn.getByTestId("peki-checkin-recovery"), checkIn.getByTestId("peki-checkin-complaints"), ...["first", "last"].map((at) => checkIn.locator('input[type="checkbox"]')[at]())];
    const confirms = () => app.double.requests.filter((c) => c.path === "/functions/v1/peki-scientific" && c.userId === user.id && c.body?.action === "confirm");
    await card.waitFor();
    const before = structuredClone(stored(user));
    await freshCheckIn(card);
    await card.getByTestId(`peki-${name}-open`).click();
    await card.getByTestId(`peki-${name}-preview`).waitFor();
    for (const field of fields) assert.equal(await field.isDisabled(), false, "editable before the confirmation");
    app.double.config.responseDelays = { "/functions/v1/peki-scientific:confirm": [1500] };
    await card.getByTestId(`peki-${name}-confirm`).click();
    for (const field of fields) assert.equal(await field.isDisabled(), true, "locked while the confirmation is running");
    assert.equal(await card.getByTestId(`peki-${name}-confirm`).isDisabled(), true, "no second confirmation");
    await card.getByTestId(`peki-${name}-message`).waitFor();
    assert.equal(await card.getByTestId(`peki-${name}-preview`).count(), 0, "the confirmed preview is closed");
    for (const field of fields) assert.equal(await field.isDisabled(), false, "editable again");
    assert.equal(await fields[0].inputValue(), "fresh");
    await fields[1].selectOption("affects_running");
    assert.equal(await fields[1].inputValue(), "affects_running", "complaints can be reported afterwards");
    assert.equal(confirms().length, 1);
    assert.equal(stored(user).plan.adjustments.length, before.plan.adjustments.length + 1, "exactly the confirmed step was stored");
  });
}
