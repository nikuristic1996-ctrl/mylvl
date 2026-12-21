// Phase 9.4c.2: Garmin EXP – historical selection, confirmation, result overview and booking status chips
// (Supabase test double, synthetic data only; nothing calls Garmin or books real EXP).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, test } from "node:test";
import { pinClock, skipReason, startApp, waitFor, zurichNoonAnchor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const openContexts = [];
afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((context) => context.close()));
  if (app) { delete app.double.config.garminPreviewActivities; delete app.double.config.garminAwardOutcomes; delete app.double.config.garminSyncAward; }
});
const SHOTS = process.env.MYLVL_E2E_SCREENSHOTS;
// Award requests of one synthetic user (the double records the token owner of every Garmin write).
const awardCalls = (user) => app.double.garminWrites.filter((write) => write.action === "award_pending" && write.userId === user.id);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const run = (id, date, km, xp) => ({ providerActivityId: id, selectable: true, date, type: "running", distanceKm: km, durationMinutes: km * 6, estimatedXp: xp, reason: "eligible" });
const excluded = (id, date, type, reason) => ({ providerActivityId: id, selectable: false, date, type, distanceKm: 4, durationMinutes: 40, estimatedXp: 0, reason });
const PREVIEW = [
  run("syn-run-1", "2026-11-02T06:30:00Z", 10, 1000),
  run("syn-run-2", "2026-11-05T17:00:00Z", 7.5, 750),
  run("syn-run-3", "2026-11-09T06:45:00Z", 12, 1200),
  excluded("syn-walk", "2026-11-03T12:00:00Z", "walking", "unsupported"),
  excluded("syn-dup", "2026-11-04T07:00:00Z", "running", "duplicate_suppressed"),
  excluded("syn-wait", "2026-11-06T07:00:00Z", "running", "awaiting_data"),
  excluded("syn-old", "2023-05-01T07:00:00Z", "running", "pre_registration"),
];

async function openSettings(email, { locale = "en", width = 390 } = {}) {
  app.double.config.garminConfigured = true;
  app.double.config.garminStatus = "ok";
  const user = app.double.addUser({ email });
  const context = await app.newContext({ user, locale, viewport: { width, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  openContexts.push(context);
  const page = await context.newPage();
  await page.goto("/settings");
  const card = page.locator("section.garmin-card");
  await card.getByTestId("garmin-sync-exp-mode").waitFor();
  return { user, page, card };
}

test("historical selection: single and bulk selection, estimate, reasons, confirmation and result overview", { skip: skipReason }, async () => {
  app.double.config.garminPreviewActivities = PREVIEW;
  app.double.config.garminAwardOutcomes = { "syn-run-3": { outcome: "failed", reason: "storage_error" } };
  const { user, page, card } = await openSettings("e2e-garmin-history@example.test");
  await card.getByRole("button", { name: "Preview eligible activities" }).click();
  const box = card.getByTestId("garmin-history-awards");
  await box.waitFor();
  assert.equal(awardCalls(user).length, 0, "the preview books nothing");
  assert.equal(await card.getByText(/syn-run|syn-walk|syn-dup/).count(), 0, "provider ids are never shown");

  const list = box.getByRole("list", { name: "Eligible activities" });
  assert.equal(await list.getByRole("checkbox").count(), 3, "only eligible activities can be selected");
  assert.equal(await card.getByRole("button", { name: "Book selected activities" }).isDisabled(), true, "nothing selected yet");
  assert.equal(await box.getByTestId("garmin-selection-count").innerText(), "0 selected · estimated 0 EXP");
  await list.getByRole("checkbox").nth(1).check();
  assert.equal(await box.getByTestId("garmin-selection-count").innerText(), "1 selected · estimated 750 EXP");
  await box.getByRole("checkbox", { name: "Select all eligible activities" }).check();
  assert.equal(await box.getByTestId("garmin-selection-count").innerText(), "3 selected · estimated 2,950 EXP");
  assert.match(await list.innerText(), /≈ 1,000 EXP[\s\S]*≈ 750 EXP[\s\S]*≈ 1,200 EXP/);

  // Excluded activities with understandable reasons (collapsed by default).
  const excludedBox = box.locator(".garmin-award-excluded");
  await excludedBox.locator("summary").click();
  const reasons = await excludedBox.locator("[data-reason]").allInnerTexts();
  assert.deepEqual(reasons, ["Activity type earns no Garmin EXP", "Paid via screenshot", "Waiting for data", "Before registration"]);
  await box.getByText(/EXP values are estimates/).waitFor();

  // Cancelling the confirmation sends nothing.
  await card.getByRole("button", { name: "Book selected activities" }).click();
  const dialog = card.getByRole("alertdialog");
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /3 activities · estimated 2,950 EXP/);
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await box.screenshot({ style: ".cp-bottom-nav, .cp-header { visibility: hidden !important; }", path: `${SHOTS}/garmin-history-selection-en.png` }); }
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await dialog.waitFor({ state: "detached" });
  assert.equal(awardCalls(user).length, 0, "cancel books nothing");

  // Confirming sends provider ids only, never EXP values.
  await card.getByRole("button", { name: "Book selected activities" }).click();
  await card.getByRole("alertdialog").getByRole("button", { name: "Confirm booking" }).click();
  const result = card.getByTestId("garmin-award-result");
  await result.waitFor();
  assert.equal(awardCalls(user).length, 1);
  const sent = awardCalls(user)[0].body;
  assert.deepEqual(Object.keys(sent).sort(), ["action", "confirmAward", "providerActivityIds"]);
  assert.deepEqual(sent.providerActivityIds, ["syn-run-1", "syn-run-2", "syn-run-3"]);
  assert.equal(await result.getByTestId("garmin-result-booked").innerText(), "2");
  assert.equal(await result.getByTestId("garmin-result-skipped").innerText(), "0");
  assert.equal(await result.getByTestId("garmin-result-failed").innerText(), "1");
  await result.getByText(/EXP booked: 1,750/).waitFor();
  await result.getByText(/can be booked again safely/).waitFor();
  await result.locator("summary").click();
  await result.getByText("Storage error, try again").waitFor();
  await card.getByText("Booked 2 · skipped 0 · failed 1. EXP booked: 1,750.").waitFor();
  // Booked activities leave the selection; the failed one stays selectable for a safe retry.
  assert.equal(await list.getByRole("checkbox").count(), 1, "only the failed activity is still selectable");
  assert.equal(await box.locator('.garmin-award-excluded [data-reason="already_awarded"]').count(), 2);
  if (SHOTS) await box.screenshot({ style: ".cp-bottom-nav, .cp-header { visibility: hidden !important; }", path: `${SHOTS}/garmin-booking-result-en.png` });
  assert.ok(await overflow(page) <= 1, "no horizontal scrolling");
});

test("historical selection in German and with more than 100 activities (chunks of 100)", { skip: skipReason }, async () => {
  app.double.config.garminPreviewActivities = Array.from({ length: 130 }, (_, index) =>
    run(`syn-bulk-${index}`, new Date(Date.UTC(2026, 6, 1) + index * 86_400_000).toISOString(), 5, 500));
  const { user, card } = await openSettings("e2e-garmin-bulk@example.test", { locale: "de-CH", width: 320 });
  await card.getByRole("button", { name: /^Berechtigte Aktivitäten (anzeigen|vorschauen)$/ }).click();
  await card.getByRole("checkbox", { name: "Alle berechtigten Aktivitäten auswählen" }).check();
  assert.equal(await card.getByTestId("garmin-selection-count").innerText(), "130 ausgewählt · geschätzt 65’000 EXP".replace("’", "'"));
  await card.getByRole("button", { name: "Ausgewählte Aktivitäten buchen" }).click();
  await card.getByRole("alertdialog").getByRole("button", { name: "Buchung bestätigen" }).click();
  await card.getByTestId("garmin-award-result").waitFor();
  assert.deepEqual(awardCalls(user).map((call) => call.body.providerActivityIds.length), [100, 30]);
  assert.equal(await card.getByTestId("garmin-result-booked").innerText(), "130");
  await card.getByText(/Gebuchte EXP: 65.000/).first().waitFor();
});

test("German labels of a mixed result; disabled server awarding offers no booking", { skip: skipReason }, async () => {
  app.double.config.garminPreviewActivities = PREVIEW;
  app.double.config.garminAwardOutcomes = { "syn-run-2": { outcome: "skipped", reason: "already_awarded" } };
  const { page, card } = await openSettings("e2e-garmin-de@example.test", { locale: "de-CH" });
  await card.getByRole("button", { name: /^Berechtigte Aktivitäten (anzeigen|vorschauen)$/ }).click();
  const box = card.getByTestId("garmin-history-awards");
  await box.getByRole("checkbox", { name: "Alle berechtigten Aktivitäten auswählen" }).check();
  await card.getByRole("button", { name: "Ausgewählte Aktivitäten buchen" }).click();
  await card.getByRole("alertdialog").getByRole("button", { name: "Buchung bestätigen" }).click();
  const result = card.getByTestId("garmin-award-result");
  await result.waitFor();
  assert.equal(await result.getByTestId("garmin-result-skipped").innerText(), "1");
  await result.locator("summary").click();
  await result.getByText("Bereits gebucht").waitFor();
  if (SHOTS) await box.screenshot({ style: ".cp-bottom-nav, .cp-header { visibility: hidden !important; }", path: `${SHOTS}/garmin-booking-result-de.png` });
  assert.ok(await overflow(page) <= 1);

});

test("with server awarding disabled the preview works but offers no booking", { skip: skipReason }, async () => {
  app.double.config.garminPreviewActivities = PREVIEW;
  app.double.config.garminExpAwardsEnabled = false;
  try {
    const { user, card } = await openSettings("e2e-garmin-off@example.test");
    await card.getByRole("button", { name: "Preview eligible activities" }).click();
    await card.getByTestId("garmin-history-awards").waitFor();
    await card.getByText("Server-side Garmin EXP awarding is currently disabled. Preview cannot create activities or grant EXP.").waitFor();
    assert.equal(await card.getByRole("button", { name: "Book selected activities" }).count(), 0);
    assert.equal(awardCalls(user).length, 0);
  } finally { delete app.double.config.garminExpAwardsEnabled; }
});

test("sync reports import and automatic booking separately", { skip: skipReason }, async () => {
  const { card } = await openSettings("e2e-garmin-sync@example.test");
  // Phase 9.5g: the connection is shown as a compact status chip.
  await card.getByTestId("garmin-connection").getByText("Connected", { exact: true }).waitFor();
  await card.getByRole("button", { name: "Sync Garmin now" }).click();
  await card.getByText(/Processed 0 Garmin activity summaries\. EXP awarded: 0\. This sync awarded no EXP\./).waitFor();

  app.double.config.garminSyncAward = { status: "partial", awarded: 2, skipped: 1, failed: 1, notAttempted: 0, expAwarded: 1500, retry: "next_sync", results: [] };
  await card.getByRole("button", { name: "Sync Garmin now" }).click();
  await card.getByText("Automatic EXP: booked 2 · skipped 1 · failed 1. Unfinished bookings are retried on the next sync.", { exact: false }).waitFor();

  app.double.config.garminSyncAward = { status: "failed", awarded: 0, skipped: 0, failed: 0, notAttempted: 0, expAwarded: 0, retry: "next_sync" };
  await card.getByRole("button", { name: "Sync Garmin now" }).click();
  await card.getByText("Import succeeded. Automatic EXP booking failed and is retried on the next sync.", { exact: false }).waitFor();
  assert.equal(await card.locator(".garmin-error").count(), 0, "a failed booking is not shown as a failed import");
});

function addGarmin(user, startedAt, extra = {}) {
  app.double.db.garmin_activity_imports.push({ user_id: user.id, provider_activity_id: `syn-${randomUUID()}`, activity_type: "running",
    started_at: startedAt, duration_seconds: 1800, elapsed_duration_seconds: 1830, moving_duration_seconds: 1790, distance_meters: 5000,
    average_heart_rate_bpm: 150, maximum_heart_rate_bpm: 172, calories_kcal: 380, elevation_gain_meters: null, average_cadence_steps_per_minute: null, data_quality: "complete",
    possible_duplicate_activity_id: null, possible_duplicate_activity_ids: [], possible_duplicate_count: 0, linked_activity_id: null,
    exp_award_status: "history_only", exp_award_reason: null, ...extra });
}
function addActivity(user, id, date, km, xp, source) {
  app.double.db.activities.push({ user_id: user.id, id, activity_type: "running", activity_date: date, duration: km * 6, duration_minutes: km * 6, distance_km: km,
    source, source_key: id, validation_status: "user_confirmed", metadata: {}, xp });
  app.double.db.experience_transactions.push({ id: `tx-${id}`, user_id: user.id, activity_id: id, exp_amount: xp, transaction_type: "activity_award", created_at: date, metadata: {} });
}

test("booking status chips in the activity list and detail (DE/EN), never an estimate as booked EXP", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-garmin-chips@example.test" });
  // Phase 9.5c: deterministic test time (12:00 Europe/Zurich of the last noon that has passed), so the six activities
  // are always on the same Zurich day as the page's "today", whenever CI runs.
  const now = zurichNoonAnchor();
  const at = (minutes) => new Date(now - minutes * 60_000).toISOString();
  addActivity(user, "syn-auto", at(20), 3, 300, "garmin");
  addGarmin(user, at(20), { distance_meters: 3000, linked_activity_id: "syn-auto", exp_award_status: "awarded", exp_award_mode: "automatic" });
  addActivity(user, "syn-confirmed", at(40), 4, 400, "garmin");
  addGarmin(user, at(40), { distance_meters: 4000, linked_activity_id: "syn-confirmed", exp_award_status: "awarded", exp_award_mode: "confirmed",
    provider_changed_at: at(5), provider_change_fields: ["distance_meters"] });
  addActivity(user, "syn-shot", at(60), 6, 600, "screenshot");
  addGarmin(user, at(60), { distance_meters: 6000, linked_activity_id: "syn-shot", exp_award_status: "duplicate_suppressed", exp_award_reason: "existing_activity_match" });
  addGarmin(user, at(80), { distance_meters: 7000, exp_award_status: "awaiting_data" });
  addGarmin(user, at(100), { distance_meters: 8000, exp_award_status: "requires_review" });
  addGarmin(user, at(120), { distance_meters: 9000, exp_award_status: "unsupported" });
  const expected = { en: ["Automatically booked", "Confirmed and booked", "Paid via screenshot", "Waiting for data", "Review needed", "No EXP booked"],
    "de-CH": ["Automatisch gebucht", "Manuell bestätigt und gebucht", "Über Screenshot vergütet", "Wartet auf Daten", "Prüfung nötig", "Keine EXP gebucht"] };
  for (const locale of ["en", "de-CH"]) {
    const context = await pinClock(await app.newContext({ user, locale, viewport: { width: 390, height: 900 } }), now);
    openContexts.push(context);
    const page = await context.newPage();
    await page.goto("/activities");
    const rows = page.locator(".activity-row");
    await waitFor(async () => (await rows.count()) === 6, { message: `${locale}: six activities` });
    assert.deepEqual(await page.getByTestId("garmin-status-chip").allInnerTexts(), expected[locale]);
    assert.equal(await page.getByTestId("garmin-changed-chip").count(), 1, "only the changed activity is marked");
    // Waiting/review/no EXP rows never claim booked EXP.
    for (const index of [3, 4, 5]) assert.doesNotMatch(await rows.nth(index).locator(".activity-xp").innerText(), /\+\d/);
    await rows.nth(1).locator(".activity-detail-button").click();
    const booking = page.getByRole("dialog").getByTestId("activity-detail-booking");
    await booking.waitFor();
    await booking.locator("summary").click();
    await booking.getByText(locale === "en" ? /distance/ : /Distanz/).waitFor();
    assert.match(await page.getByRole("dialog").getByTestId("activity-detail-exp").innerText(), /\+400 EXP/, "the original booking is kept");
    assert.ok(await overflow(page) <= 1);
  }
});
