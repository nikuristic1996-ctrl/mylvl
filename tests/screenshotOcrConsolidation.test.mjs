import assert from "node:assert/strict";
import test from "node:test";
import { extractLayoutMetrics } from "../src/screenshotOcrLayout.ts";
import { buildScreenshotReport } from "../src/screenshotOcr.ts";

// Phase 6.12 consolidation: behaviours from the later Codex OCR commits
// re-expressed against the geometry-first layout engine. Synthetic boxes only.
const w = (text, x0, y0, x1, y1, confidence = 95) => ({ text, confidence, bbox: { x0, y0, x1, y1 } });
const build = (...reads) => buildScreenshotReport(reads.map((words) => ({ words, confidence: 90 }))).report;

test("an over-wide calorie label box never captures the neighbouring elevation column (Codex 64dc808/7731994)", () => {
  const words = [
    w("Aktivitätskilokalorien", 10, 20, 350, 30), w("498", 12, 10, 38, 20), w("kcal", 40, 10, 64, 20),
    w("Gesamtkilokalorien", 10, 100, 350, 110), w("569", 12, 70, 38, 80), w("kcal", 40, 70, 64, 80),
    w("Höhenmeter", 230, 100, 300, 110), w("59", 232, 70, 250, 80), w("m", 252, 70, 260, 80),
  ];
  const report = build(words, words);
  assert.equal(report.draft.activeCalories, "498");
  assert.equal(report.draft.totalCalories, "569");
  assert.equal(report.draft.elevation, "59");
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
