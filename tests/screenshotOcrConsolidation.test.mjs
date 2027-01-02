import assert from "node:assert/strict";
import test from "node:test";
import { extractLayoutMetrics } from "../src/features/import/screenshotOcrLayout.ts";
import { buildScreenshotReport, fuseHeaderReports, parseActivityScreenshotDetailed, EXP_RELEVANT_REVIEW_FIELDS } from "../src/features/import/screenshotOcr.ts";

// Phase 6.12 consolidation: behaviours from the later Codex OCR commits
// re-expressed against the geometry-first layout engine. Synthetic boxes only.
const w = (text, x0, y0, x1, y1, confidence = 95) => ({ text, confidence, bbox: { x0, y0, x1, y1 } });
const build = (...reads) => buildScreenshotReport(reads.map((words) => ({ words, confidence: 90 }))).report;

// A date without a year is the last time that day occurred, never a day still ahead.
const yearOf = (month, day) => { const now = new Date(); return now.getFullYear() - Number(new Date(now.getFullYear(), month - 1, day) > now); };

test("an over-wide calorie label box never captures the neighbouring elevation column (Codex 64dc808/7731994)", () => {
  const words = [
    w("Aktivitätskilokalorien", 10, 20, 350, 30), w("512", 12, 10, 38, 20), w("kcal", 40, 10, 64, 20),
    w("Gesamtkilokalorien", 10, 100, 350, 110), w("603", 12, 70, 38, 80), w("kcal", 40, 70, 64, 80),
    w("Höhenmeter", 230, 100, 300, 110), w("47", 232, 70, 250, 80), w("m", 252, 70, 260, 80),
  ];
  const report = build(words, words);
  assert.equal(report.draft.activeCalories, "512");
  assert.equal(report.draft.totalCalories, "603");
  assert.equal(report.draft.elevation, "47");
  assert.equal(report.draft.caloriesBasis, undefined);
});

test("both explicit calorie labels visible with only one readable value leave the basis unset (Codex 4ce4e58)", () => {
  const words = [
    w("Aktivitätskalorien", 10, 30, 190, 42), w("612", 12, 8, 50, 26), w("kcal", 54, 12, 80, 26),
    w("Gesamtkalorien", 240, 30, 400, 42),
  ];
  const report = build(words, words);
  assert.equal(report.draft.activeCalories, "612");
  assert.equal(report.draft.totalCalories, "");
  assert.equal(report.draft.caloriesBasis, undefined);
});

test("a generic calorie value is 'unspecified' only when no explicit basis label is visible (Codex bd966c5/0949462)", () => {
  const generic = [w("Kalorien", 10, 30, 100, 42), w("733", 12, 8, 50, 26)];
  assert.equal(build(generic, generic).draft.caloriesBasis, "unspecified");
  const withTotalLabel = [...generic, w("Gesamtkalorien", 240, 130, 400, 142)];
  const report = build(withTotalLabel, withTotalLabel);
  assert.equal(report.draft.calories, "733");
  assert.equal(report.draft.caloriesBasis, undefined);
});

test("a single explicit active calorie value keeps its basis", () => {
  const words = [w("Active Calories", 10, 30, 160, 42), w("455", 12, 8, 50, 26), w("kcal", 54, 12, 80, 26)];
  const report = build(words, words);
  assert.equal(report.draft.activeCalories, "455");
  assert.equal(report.draft.caloriesBasis, "active");
});

// Header fusion across the colour and ink-map reads (Phase 6.12 review item).
const fuseText = (...texts) => fuseHeaderReports(texts.map((text) => parseActivityScreenshotDetailed(text)));

test("agreeing header reads are taken without doubt", () => {
  const fused = fuseText("Garmin\nLaufen\n5. Okt. 2026 @ 07:05", "Garmin\nLaufen\n5. Okt. 2026 @ 07:05");
  assert.equal(fused.draft.type, "Running");
  assert.equal(fused.draft.date, "2026-10-05");
  assert.equal(fused.draft.time, "07:05");
  assert.deepEqual([...fused.uncertain], []);
  assert.match(fused.fieldSources.date, /agreed in 2 reads/);
});

test("contradicting activity types are flagged, never adopted silently", () => {
  const fused = fuseText("Garmin\nLaufen\n5. Okt. 2026 @ 07:05", "Garmin\nRadfahren\n5. Okt. 2026 @ 07:05");
  assert.ok(fused.uncertain.has("type"));
  assert.ok(fused.warnings.some((warning) => /disagreed on the activity type/.test(warning)));
  assert.ok(fused.fieldConfidence.type <= 50);
  assert.ok(EXP_RELEVANT_REVIEW_FIELDS.includes("type"), "type conflict must trigger the save-time review confirmation");
});

test("contradicting dates and start times are flagged for review", () => {
  const fused = fuseText("Laufen\n5. Okt. 2026 @ 07:05", "Laufen\n6. Okt. 2026 @ 07:50");
  assert.ok(fused.uncertain.has("date"));
  assert.ok(fused.uncertain.has("time"));
  assert.ok(fused.warnings.some((warning) => /disagreed on the activity date/.test(warning)));
  assert.ok(fused.warnings.some((warning) => /disagreed on the start time/.test(warning)));
});

test("a header value present in only one read fills the blank but keeps that read's doubts", () => {
  const fused = fuseText("Laufen\nDistanz 5,00 km", "Laufen\n5. Okt. @ 07:05");
  assert.equal(fused.draft.date, yearOf(10, 5) + "-10-05");
  assert.ok(fused.uncertain.has("date"), "inferred year stays uncertain");
  assert.ok(fused.warnings.some((warning) => /no year/i.test(warning)));
});

test("an explicit year in one read settles an inferred year in the other when day and month agree", () => {
  const fused = fuseText("Laufen\n5. Okt. @ 07:05", "Laufen\n5. Okt. 2025 @ 07:05");
  assert.equal(fused.draft.date, "2025-10-05");
  assert.ok(!fused.uncertain.has("date"));
  assert.ok(!fused.warnings.some((warning) => /no year|disagreed/i.test(warning)));
});

test("no header value in any read is never invented", () => {
  const fused = fuseText("Distanz 5,00 km", "Distanz 5,00 km");
  assert.equal(fused.draft.type, "Other");
  assert.equal(fused.draft.date, "");
  assert.equal(fused.draft.time, "");
  for (const field of ["type", "date", "time"]) assert.ok(fused.uncertain.has(field));
});

test("buildScreenshotReport surfaces a header conflict between two geometric reads", () => {
  const header = (activity, clock) => [
    w(activity, 10, 10, 120, 30), w("5.", 10, 40, 26, 56), w("Okt.", 30, 40, 70, 56), w("2026", 74, 40, 120, 56), w("@", 124, 40, 136, 56), w(clock, 140, 40, 190, 56),
  ];
  const report = build(header("Laufen", "07:05"), header("Laufen", "09:05"));
  assert.equal(report.draft.type, "Running");
  assert.equal(report.draft.date, "2026-10-05");
  assert.ok(report.draft.uncertain.includes("time"));
  assert.ok(report.warnings.some((warning) => /disagreed on the start time/.test(warning)));
});

// Elevation units (Phase 6.12 review item): metres are never assumed.
const elevationCard = (value, unit) => [w("Höhenmeter", 10, 40, 120, 52), w(value, 12, 10, 50, 30), ...(unit ? [w(unit, 54, 14, 72, 30)] : [])];

test("elevation without a unit is left blank and flagged, not assumed to be metres", () => {
  const report = build(elevationCard("312"), elevationCard("312"));
  assert.equal(report.draft.elevation, "");
  assert.ok(report.draft.uncertain.includes("elevation"));
  assert.ok(report.warnings.some((warning) => /elevation unit was not readable/.test(warning)));
});

test("elevation in metres and in feet is converted to metres", () => {
  assert.equal(build(elevationCard("312", "m"), elevationCard("312", "m")).draft.elevation, "312");
  assert.equal(build(elevationCard("1024", "ft"), elevationCard("1024", "ft")).draft.elevation, String(Math.round(1024 * 0.3048)));
  assert.equal(build(elevationCard("312", "meters"), elevationCard("312", "meters")).draft.elevation, "312");
});

test("a partly misread elevation unit keeps its guess but is flagged for review", () => {
  const report = build(elevationCard("312", "«m"), elevationCard("312", "«m"));
  assert.equal(report.draft.elevation, "312");
  assert.ok(report.draft.uncertain.includes("elevation"));
});

test("an elevation with a foreign unit (e.g. km) is rejected", () => {
  const report = build(elevationCard("312", "km"), elevationCard("312", "km"));
  assert.equal(report.draft.elevation, "");
});

test("text parser: elevation without unit is not read as metres", () => {
  assert.equal(parseActivityScreenshotDetailed("Laufen\nHöhenmeter\n312").draft.elevation, "");
  assert.equal(parseActivityScreenshotDetailed("Running\nElevation Gain\n820 ft").draft.elevation, String(Math.round(820 * 0.3048)));
});
