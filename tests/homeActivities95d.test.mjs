// Phase 9.5d: source-level guards for Home and activities (no browser).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deCH } from "../src/i18n/catalog.de-CH.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Home week card: no separate today or remaining-days line; goal n/5; CTA opens the workout in the plan", () => {
  const home = read("src/pages/Dashboard.tsx");
  for (const gone of ["cp-week-today", "\"{count} days to your goal\"", "t(\"Goal complete\")", "activities logged\""]) assert.equal(home.includes(gone), false, gone);
  assert.match(home, /`\$\{formatLocaleNumber\(activeDays\)\}\/\$\{formatLocaleNumber\(WEEKLY_GOAL_DAYS\)\}`/);
  assert.match(home, /to=\{`\/peki\?view=plan&workout=\$\{encodeURIComponent\(next\.id\)\}`\}/);
  assert.match(read("src/features/peki/homePlanSummary.ts"), /id: next\.id,/);
  const peki = read("src/features/peki/PekiPage.tsx");
  assert.match(peki, /searchParams\.get\("workout"\)/);
  assert.match(peki, /setSearchParams\(\{ view: "plan" \}, \{ replace: true \}\)/);
  assert.match(peki, /id=\{`peki-workout-\$\{workout\.id\}`\}/);
});

test("Activities: filters folded behind one toggle, week before the filters, filter logic untouched", () => {
  const page = read("src/pages/ActivitiesPage.tsx");
  assert.match(page, /aria-expanded=\{filtersOpen\}/);
  assert.match(page, /aria-controls=\{filterPanelId\}/);
  assert.ok(page.indexOf('className="cp-card cp-activity-week"') < page.indexOf("cp-filter-bar"), "week first");
  assert.match(page, /filterActivities\(weekItems, filter\)/);
  assert.match(page, /<ActivityTypeFilter value=\{types\} options=\{typeOptions\} onChange=\{setTypes\} \/>/);
});

test("Detail note behind an info element; capture dialog without a duplicate type select; «Nasenzähler»", () => {
  const detail = read("src/components/ActivityDetailSheet.tsx");
  assert.match(detail, /<details className="cp-detail-more cp-detail-footnote"/);
  assert.match(detail, /formatDurationClock\(item\.duration\)/, "duration stays HH:MM:SS");
  const modal = read("src/components/ActivityModal.tsx");
  assert.equal(/<select/.test(modal), false, "no select in the capture dialog");
  assert.match(modal, /type="radio" name="activity-type"/);
  assert.match(modal, /type="date"/);
  assert.equal(deCH["Nose counter"], "Nasenzähler");
  assert.equal(deCH["Push-ups · Nose counter (no camera)"], "Liegestütze · Nasenzähler (ohne Kamera)");
  for (const [key, value] of Object.entries(deCH)) assert.doesNotMatch(value, /Nose[ -]Counter/, key);
  assert.doesNotMatch(read("src/features/knowledge/knowledgeContent.ts").replace(/"[^"]*Nose Counter[^"]*"\)/g, ""), /l\("[^"]*Nose/, "German knowledge texts");
});
