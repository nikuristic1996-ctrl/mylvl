import assert from "node:assert/strict";
import test from "node:test";
import { fuseHeaderReports, parseActivityScreenshotDetailed } from "../src/features/import/screenshotOcr.ts";
import { estimateRunningSteps } from "../shared/domain/activity/stepEstimation.ts";
import { parseLocalizedNumber } from "../src/features/import/screenshotOcr.ts";

// Neutral, invented values laid out like an Apple Fitness workout summary.
// The first line imitates the back button covering the title's first letter.
const appleSummary = ({ title, distance, date = "12. März 2026, 07:05-07:55", training, elapsed, pace, hr = "145", cadence = "170" }) => [
  title,
  `${distance} KM`,
  date,
  "Apple Watch",
  "Trainingsdetails >",
  "Trainingszeit Verstrichene Zeit",
  `${training} ${elapsed}`,
  "Strecke",
  `${distance} KM`,
  "Aktivitätskilokalorien",
  "610 KCAL",
  "Gesamtkilokalorien Höhenmeter",
  "700KCAL 40M",
  "Ø-Leistung Ø-Kadenz",
  `210w ${cadence} SPM`,
  "Ø-Pace Ø-Herzfrequenz",
  `${pace}/KM ${hr} BPM`,
].join("\n");

const run8 = { distance: "8.40", training: "0:50:12", elapsed: "0:50:30", pace: "5'59\"" };
const run12 = { distance: "12.30", training: "1:11:45", elapsed: "1:12:02", pace: "5'50\"" };

test("Apple Fitness: a running title with a hidden first letter is recognized as Running (under 10 km)", () => {
  const report = parseActivityScreenshotDetailed(appleSummary({ title: "<)aufen outdoor m ©", ...run8 }));
  assert.equal(report.draft.sourceApp, "Apple Fitness / Health");
  assert.equal(report.draft.type, "Running");
  assert.equal(report.draft.uncertain.includes("type"), false);
  assert.match(report.fieldSources.type, /partly hidden title/);
  assert.equal(report.draft.distance, "8.4");
});

test("Apple Fitness: the same hidden running title over 10 km is still Running", () => {
  const report = parseActivityScreenshotDetailed(appleSummary({ title: "<)aufen outdoor", ...run12 }));
  assert.equal(report.draft.type, "Running");
  assert.equal(report.draft.uncertain.includes("type"), false);
  assert.equal(report.draft.distance, "12.3");
});

test("typical OCR misreads of the first letter of Laufen are tolerated", () => {
  for (const title of ["Iaufen outdoor", "|aufen outdoor", "1aufen indoor", "(aufen im Freien"]) {
    const report = parseActivityScreenshotDetailed(appleSummary({ title, ...run8 }));
    assert.equal(report.draft.type, "Running", title);
  }
});

test("complete German and English running titles stay Running with full confidence", () => {
  for (const title of ["Laufen outdoor", "Laufen indoor", "Outdoor Run", "utdoor Run", "Running"]) {
    const report = parseActivityScreenshotDetailed(appleSummary({ title, ...run12 }));
    assert.equal(report.draft.type, "Running", title);
    assert.equal(report.fieldConfidence.type, 90, title);
    assert.equal(report.draft.uncertain.includes("type"), false, title);
  }
});

test("walking, hiking and cycling titles are not turned into Running", () => {
  const walk = { distance: "10.50", training: "2:00:45", elapsed: "2:01:10", pace: "11'30\"", cadence: "112" };
  assert.equal(parseActivityScreenshotDetailed(appleSummary({ title: "Gehen outdoor", ...walk })).draft.type, "Walking");
  assert.equal(parseActivityScreenshotDetailed(appleSummary({ title: "Wandern", ...walk })).draft.type, "Walking");
  assert.equal(parseActivityScreenshotDetailed(appleSummary({ title: "Outdoor Walk", ...walk })).draft.type, "Walking");
  const hiddenWalk = parseActivityScreenshotDetailed(appleSummary({ title: "<)ehen outdoor", ...walk }));
  assert.equal(hiddenWalk.draft.type, "Walking");
  assert.equal(hiddenWalk.draft.uncertain.includes("type"), false);
  const hiddenRide = parseActivityScreenshotDetailed(appleSummary({ title: "<)adfahren outdoor", ...run12 }));
  assert.equal(hiddenRide.draft.type, "Cycling");
  // Cycling cannot be backed by pace or cadence: the user must confirm it.
  assert.equal(hiddenRide.draft.uncertain.includes("type"), true);
  assert.equal(parseActivityScreenshotDetailed(appleSummary({ title: "Radfahren outdoor", ...run12 })).draft.type, "Cycling");
});

test("running-like distance and pace alone never classify an activity as Running", () => {
  for (const title of ["<)  outdoor", "Training", ""]) {
    const report = parseActivityScreenshotDetailed(appleSummary({ title, ...run12 }));
    assert.equal(report.draft.type, "Other", JSON.stringify(title));
    assert.equal(report.draft.uncertain.includes("type"), true);
  }
});

test("a hidden running title contradicted by walking pace and cadence stays under review", () => {
  const report = parseActivityScreenshotDetailed(appleSummary({
    title: "<)aufen outdoor", distance: "4.00", training: "0:48:00", elapsed: "0:48:20", pace: "12'00\"", cadence: "105",
  }));
  assert.equal(report.draft.type, "Running");
  assert.equal(report.draft.uncertain.includes("type"), true);
  assert.ok(report.warnings.some((warning) => /partly hidden title/.test(warning)));
});

test("a hidden running title without a readable pace stays under review", () => {
  const text = appleSummary({ title: "<)aufen outdoor", ...run8 }).split("\n").filter((line) => !/Pace|KM 145 BPM/.test(line)).join("\n");
  const report = parseActivityScreenshotDetailed(text);
  assert.equal(report.draft.type, "Running");
  assert.equal(report.draft.uncertain.includes("type"), true);
});

test("fusion keeps a doubted recovered type under review and accepts a backed one", () => {
  const backed = parseActivityScreenshotDetailed(appleSummary({ title: "<)aufen outdoor", ...run8 }));
  const missing = parseActivityScreenshotDetailed(appleSummary({ title: "", ...run8 }));
  const fusedBacked = fuseHeaderReports([backed, missing]);
  assert.equal(fusedBacked.draft.type, "Running");
  assert.equal(fusedBacked.uncertain.has("type"), false);
  const doubted = parseActivityScreenshotDetailed(appleSummary({
    title: "<)aufen outdoor", distance: "4.00", training: "0:48:00", elapsed: "0:48:20", pace: "12'00\"", cadence: "105",
  }));
  assert.equal(fuseHeaderReports([doubted, missing]).uncertain.has("type"), true);
  // Two reads that disagree (Running vs Walking) are never resolved silently.
  const walking = parseActivityScreenshotDetailed(appleSummary({ title: "Gehen outdoor", ...run8 }));
  const conflict = fuseHeaderReports([backed, walking]);
  assert.equal(conflict.uncertain.has("type"), true);
});

test("steps are estimated once the hidden running title is recognized as Running", () => {
  const { draft } = parseActivityScreenshotDetailed(appleSummary({ title: "<)aufen outdoor", ...run12 }));
  const input = (type) => estimateRunningSteps({
    type, distanceKm: parseLocalizedNumber(draft.distance), pace: draft.pace,
    cadence: parseLocalizedNumber(draft.cadence ?? ""), cadenceUnit: draft.cadenceUnit,
    movingDurationMinutes: parseLocalizedNumber(draft.movingDurationMinutes ?? ""),
  });
  const estimate = input(draft.type);
  assert.equal(estimate.source, "estimated");
  assert.ok(estimate.steps > 10000 && estimate.steps < 15000, String(estimate.steps));
  assert.equal(input("Other").steps, null);
});
