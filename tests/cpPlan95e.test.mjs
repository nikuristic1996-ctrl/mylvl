// Phase 9.5e: wiring of the CP overview day details, the compact plan, the weekly volume bars and the pace tiles.
// Source-level checks (the components are TSX); behaviour is covered by tests/e2e/cp-plan-95e.e2e.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("9.5e: new labels exist in German and English", async () => {
  const { deCH, en } = await import("../src/i18n/catalogs.ts");
  for (const key of ["Done", "Missed", "Open", "Planned", "Free day: no session planned.", "Race date", "Peak week", "Weekly volume in km",
    "Weekly volume in minutes", "Weekly volume per plan week", "Week {week}: {done} of {planned}", "Your pace ranges",
    "{count} earlier plan version kept", "{count} earlier plan versions kept"]) {
    assert.ok(deCH[key] && en[key], key);
  }
  assert.equal(deCH["{count} earlier plan version kept"], "{count} frühere Planversion gespeichert");
  assert.equal(deCH["{count} earlier plan versions kept"], "{count} frühere Planversionen gespeichert");
});

test("9.5e: the plan shows no placeholder goal pace, the race note only in the race week and keeps every action", () => {
  const page = read("src/features/peki/PekiPage.tsx");
  assert.equal(page.includes('t("Not set")'), false, "no «Not set» chip");
  assert.match(page, /\{goalPace \? <div><dt>\{c\.goalPace\}<\/dt><dd>\{goalPace\}<\/dd><\/div> : null\}/);
  assert.match(page, /selected\.startsOn <= saved\.plan\.profile\.eventDate && saved\.plan\.profile\.eventDate <= selected\.endsOn \? <p className="peki-race-day">/);
  for (const action of ["openReflection(workout.id)", "void markMissed(workout)", 'data-testid="peki-undo-missed"', "canMarkMissed(workout, today)", "canUndoMissed(workout)",
    'data-testid="peki-cta-blocked"', "<PekiPlanUpgradeCard", 'data-testid="peki-volume-check"', 'data-testid="peki-match-suggestions"']) {
    assert.ok(page.includes(action), action);
  }
  // Summary rows carry no buttons (actions live in the opened details).
  const summary = page.slice(page.indexOf('<summary className="peki-workout-row">'), page.indexOf("</summary>", page.indexOf('<summary className="peki-workout-row">')));
  assert.equal(/<button/.test(summary), false);
});

test("9.5e: volume bars and pace tiles only use stored plan data and existing ranges", () => {
  const page = read("src/features/peki/PekiPage.tsx");
  assert.match(page, /shownWeekKm\(week\.workouts, week\), done: shownWeekKm\(week\.workouts, week, true\)/);
  assert.match(page, /planned: summary\.plannedMinutes, done: summary\.completedMinutes/);
  const paces = read("src/features/peki/PekiTrainingPaces.tsx");
  const tiles = paces.slice(paces.indexOf("export function paceTiles"), paces.indexOf("function PaceTileList"));
  assert.match(tiles, /result\.status === "estimated"/);
  assert.match(tiles, /observed\?\.status !== "observed"\) return null/);
  assert.equal(/recommendPekiPaces|observePekiPaces|Math\./.test(tiles), false, "no new pace calculation");
});
