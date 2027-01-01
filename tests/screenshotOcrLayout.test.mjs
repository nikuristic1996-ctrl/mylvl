import assert from "node:assert/strict";
import test from "node:test";
import { cleanNumericWord, extractLayoutMetrics } from "../src/features/import/screenshotOcrLayout.ts";
import { buildScreenshotReport, calculateOcrPassDimensions } from "../src/features/import/screenshotOcr.ts";

// Synthetic word boxes only. Values intentionally differ from any private
// fixture so the geometry rules, not memorized numbers, are exercised.
const w = (text, x0, y0, x1, y1, confidence = 95, symbols) => ({ text, confidence, bbox: { x0, y0, x1, y1 }, ...(symbols ? { symbols } : {}) });
const sym = (text, x0, y0, x1, y1, confidence = 99) => ({ text, confidence, bbox: { x0, y0, x1, y1 } });
const scaleWords = (words, f) => words.map((word) => ({ ...word, bbox: { x0: word.bbox.x0 * f, y0: word.bbox.y0 * f, x1: word.bbox.x1 * f, y1: word.bbox.y1 * f },
  ...(word.symbols ? { symbols: word.symbols.map((s) => ({ ...s, bbox: { x0: s.bbox.x0 * f, y0: s.bbox.y0 * f, x1: s.bbox.x1 * f, y1: s.bbox.y1 * f } })) } : {}) }));
const values = (words) => Object.fromEntries(extractLayoutMetrics(words).values.map((v) => [v.field + (v.field === "calories" || v.field === "duration" ? ":" + v.variant : ""), v.value]));
const report = (...reads) => buildScreenshotReport(reads.map((words) => ({ words, confidence: 90 }))).report;

// Card layout with the value ABOVE its label (two columns), German labels.
const valueAboveLabel = () => [
  w("Laufen", 160, 150, 290, 190), w("8.", 100, 380, 120, 400), w("Okt.", 130, 380, 180, 400), w("@", 190, 380, 210, 400), w("07:05", 220, 380, 290, 400),
  w("9", 40, 700, 70, 760, 96, [sym("9", 40, 700, 70, 760)]),
  w("8,47", 88, 700, 230, 774, 96, [sym("8", 88, 700, 128, 760), sym(",", 133, 750, 147, 774), sym("4", 152, 700, 192, 760), sym("7", 200, 700, 230, 760)]),
  w("km", 255, 734, 300, 760),
  w("Distanz", 40, 790, 135, 812),
  w("149", 40, 880, 118, 916), w("bpm", 132, 884, 190, 916), w("@", 220, 880, 255, 920),
  w("5:40", 480, 880, 570, 916), w("/km", 586, 888, 643, 916),
  w("@", 40, 934, 57, 956), w("Herzfrequenz", 70, 932, 244, 962), w("@", 480, 934, 497, 956), w("Pace", 510, 934, 571, 956),
  w("1:43:31", 40, 1024, 200, 1060), w("1.105", 480, 1024, 590, 1060),
  w("Gesamtzeit", 40, 1074, 186, 1108), w("Gesamtkalorien", 480, 1076, 683, 1098),
];

test("value-above-label cards pair each metric with its own label and rejoin a split hero number", () => {
  const v = values(valueAboveLabel());
  assert.equal(v.distance, 98.47);
  assert.equal(v.heartRate, 149);
  assert.equal(v.pace, 340);
  assert.equal(v["duration:total"], 6211);
  assert.equal(v["calories:total"], 1105);
});

test("layout pairing is resolution independent", () => {
  for (const factor of [0.5, 0.78, 1.4, 2.2]) {
    const v = values(scaleWords(valueAboveLabel(), factor));
    assert.equal(v.distance, 98.47, "distance at scale " + factor);
    assert.equal(v.heartRate, 149, "heart rate at scale " + factor);
    assert.equal(v["duration:total"], 6211, "duration at scale " + factor);
  }
});

// Label ABOVE value, three columns, uppercase labels, unitless values.
const threeColumns = () => [
  w("STRECKE", 89, 1322, 216, 1342), w("ZEIT", 431, 1322, 490, 1342), w("DURCHSCHN.", 622, 1322, 807, 1342), w("TEMPO", 818, 1322, 914, 1342),
  w("21,10", 32, 1369, 182, 1420), w("km", 199, 1369, 274, 1411), w("1:58:02", 362, 1369, 560, 1411), w("5:36", 647, 1369, 767, 1412), w("/km", 781, 1366, 886, 1417),
  w("HOHENGEWINN", 48, 1470, 260, 1490), w("DURCHSCHN.HF", 345, 1470, 575, 1490), w("SCHRITTFREQUENZ", 630, 1470, 903, 1491),
  w("412m", 75, 1516, 235, 1559, 67, [sym("4", 75, 1533, 96, 1546, 95), sym("1", 112, 1517, 140, 1559), sym("2", 144, 1516, 175, 1559), sym("m", 192, 1528, 235, 1559)]),
  w("171", 414, 1517, 507, 1560), w("178", 718, 1517, 817, 1560),
  w("KALORIEN", 84, 1617, 223, 1637), w("1.640", 104, 1664, 235, 1707),
];

test("three-column labels above values stay in their columns, including unitless HF and cadence", () => {
  const v = values(threeColumns());
  assert.equal(v.distance, 21.1);
  assert.equal(v["duration:unknown"], 7082);
  assert.equal(v.pace, 336);
  assert.equal(v.heartRate, 171);
  assert.equal(v.cadence, 178);
  assert.equal(v["calories:unspecified"], 1640);
});

test("a small icon glyph read as a digit is removed instead of becoming part of the value", () => {
  assert.equal(values(threeColumns()).elevation, 12);
  const cleaned = cleanNumericWord(threeColumns().find((word) => word.text === "412m"));
  assert.equal(cleaned.text, "12m");
});

test("a hallucinated glyph overlapping both neighbours is dropped, but legitimate digits are kept", () => {
  const word = w("21,170", 46, 723, 232, 796, 74, [sym("2", 46, 723, 76, 783), sym("1", 90, 723, 129, 784), sym(",", 136, 773, 148, 796),
    sym("1", 156, 723, 197, 783), sym("7", 193, 723, 210, 796, 96), sym("0", 207, 724, 232, 783, 98)]);
  assert.equal(cleanNumericWord(word).text, "21,10");
  const normal = w("21,17", 0, 0, 150, 70, 95, [sym("2", 0, 0, 25, 60), sym("1", 28, 0, 50, 60), sym(",", 52, 50, 60, 70), sym("1", 64, 0, 90, 60), sym("7", 94, 0, 120, 60)]);
  assert.equal(cleanNumericWord(normal).text, "21,17");
});

test("numeric fragments are joined only on one baseline and at one font size", () => {
  const superscript = [
    w("Distance", 10, 90, 100, 110),
    w("2", 10, 30, 22, 45, 95, [sym("2", 10, 30, 22, 45)]),
    w("5.04", 30, 30, 140, 80, 95, [sym("5", 30, 30, 60, 80), sym(".", 64, 72, 70, 80), sym("0", 74, 30, 104, 80), sym("4", 108, 30, 140, 80)]),
    w("km", 150, 55, 185, 80),
  ];
  assert.equal(values(superscript).distance, 5.04);
});

test("timestamp rows never supply metric values, even below a pace-like label", () => {
  const words = [
    w("Tempo", 108, 894, 198, 921), w("-10,02km", 363, 892, 505, 922),
    w("4.", 119, 996, 144, 1021), w("März", 156, 996, 219, 1021), w("2026", 230, 995, 307, 1021), w("um", 317, 1002, 360, 1021), w("06:41", 370, 995, 453, 1021),
  ];
  assert.equal(values(words).pace, undefined);
});

test("maximum, best and record labels are decoys that consume their values", () => {
  const words = [
    w("Avg", 10, 10, 50, 30), w("Heart", 56, 10, 110, 30), w("Rate", 116, 10, 160, 30), w("Max", 300, 10, 345, 30), w("Heart", 351, 10, 405, 30), w("Rate", 411, 10, 455, 30),
    w("143", 10, 40, 70, 80), w("bpm", 76, 50, 120, 80), w("181", 300, 40, 360, 80), w("bpm", 366, 50, 410, 80),
    w("Best", 10, 120, 60, 140), w("Pace", 66, 120, 120, 140), w("Avg", 300, 120, 340, 140), w("Pace", 346, 120, 400, 140),
    w("4:12", 10, 150, 80, 190), w("/km", 86, 160, 130, 190), w("5:21", 300, 150, 370, 190), w("/km", 376, 160, 420, 190),
  ];
  const v = values(words);
  assert.equal(v.heartRate, 143);
  assert.equal(v.pace, 321);
});

test("English labels with moving time, elevation gain and active/total calories", () => {
  const words = [
    w("Distance", 10, 10, 100, 30), w("Moving", 300, 10, 380, 30), w("Time", 386, 10, 440, 30),
    w("7.36", 10, 40, 90, 80), w("mi", 96, 50, 120, 80), w("58:20", 300, 40, 400, 80),
    w("Elevation", 10, 110, 110, 130), w("Gain", 116, 110, 160, 130), w("Active", 300, 110, 370, 130), w("Calories", 376, 110, 470, 130),
    w("312", 10, 140, 70, 180), w("ft", 76, 150, 100, 180), w("655", 300, 140, 360, 180), w("kcal", 366, 150, 420, 180),
    w("Total", 300, 210, 360, 230), w("Calories", 366, 210, 460, 230), w("741", 300, 240, 360, 280), w("kcal", 366, 250, 420, 280),
  ];
  const v = values(words);
  assert.equal(v.distance, 7.36);
  assert.equal(v["duration:moving"], 3500);
  assert.equal(v.elevation, 95);
  assert.equal(v["calories:active"], 655);
  assert.equal(v["calories:total"], 741);
  const r = report(words);
  assert.equal(r.draft.distance, String(Math.round(7.36 * 1.609344 * 1000) / 1000));
  assert.equal(r.draft.calories, "655");
  assert.equal(r.draft.caloriesBasis, undefined);
  assert.equal(r.draft.movingDurationMinutes, "58");
});

test("inline list rows pair a label with the value to its right without skipping another label", () => {
  const words = [
    w("Distanz", 10, 10, 90, 30), w("12,05", 300, 10, 360, 30), w("km", 366, 10, 390, 30),
    w("Kalorien", 10, 50, 100, 70), w("Herzfrequenz", 200, 50, 330, 70), w("151", 360, 50, 400, 70),
  ];
  const v = values(words);
  assert.equal(v.distance, 12.05);
  assert.equal(v.heartRate, 151);
  assert.equal(v["calories:unspecified"], undefined);
});

test("a label without a readable value stays blank and produces a review warning", () => {
  const words = [w("Laufen", 10, 0, 80, 20), w("Distanz", 10, 40, 90, 60), w("Kalorien", 300, 40, 390, 60), w("612", 300, 70, 360, 110)];
  const r = report(words);
  assert.equal(r.draft.distance, "");
  assert.ok(r.draft.uncertain.includes("distance"));
  assert.equal(r.draft.calories, "612");
  assert.ok(r.warnings.some((warning) => /label was found but its value could not be read/i.test(warning)));
});

test("labels and values far apart are not paired", () => {
  const words = [w("Distanz", 10, 10, 90, 30), w("9,99", 10, 400, 90, 440), w("km", 96, 410, 120, 440)];
  assert.equal(values(words).distance, undefined);
});

test("an ambiguous wide label with two equally plausible values is left blank", () => {
  const words = [w("Distance", 40, 30, 210, 40), w("12.34", 60, 10, 90, 20), w("km", 92, 10, 104, 20), w("8.42", 145, 10, 175, 20), w("km", 177, 10, 189, 20)];
  assert.equal(values(words).distance, undefined);
});

test("a wide label below two values never takes the value of the other column", () => {
  const words = [w("157", 70, 10, 96, 20), w("bpm", 99, 10, 118, 20), w("158", 165, 10, 191, 20), w("bpm", 194, 10, 210, 20), w("Herzfrequenz", 80, 30, 215, 40)];
  assert.notEqual(values(words).heartRate, 157);
});

test("adjacent labels on one row stay separate", () => {
  const words = [
    w("12.34", 8, 10, 44, 20), w("km", 46, 10, 60, 20), w("158", 100, 10, 124, 20), w("bpm", 126, 10, 149, 20),
    w("Distance", 5, 30, 45, 40), w("Heart", 49, 30, 70, 40), w("Rate", 73, 30, 92, 40),
  ];
  const v = values(words);
  assert.equal(v.distance, 12.34);
  assert.equal(v.heartRate, 158);
});

test("phrase-level OCR boxes are split before geometric matching", () => {
  const words = [w("Distance Duration Average Pace", 0, 40, 320, 50), w("12.34 km", 5, 10, 88, 20), w("1:16:08", 110, 10, 165, 20), w("6:10 /km", 235, 10, 300, 20)];
  const v = values(words);
  assert.equal(v.distance, 12.34);
  assert.equal(v["duration:unknown"], 4568);
  assert.equal(v.pace, 370);
});

test("heart-rate values never become calories or elevation", () => {
  const words = [w("Kalorien", 10, 10, 100, 30), w("Höhenmeter", 300, 10, 420, 30), w("158", 10, 40, 60, 80), w("bpm", 66, 50, 110, 80), w("71", 300, 40, 340, 80), w("bpm", 346, 50, 390, 80)];
  const v = values(words);
  assert.equal(v["calories:unspecified"], undefined);
  assert.equal(v.elevation, undefined);
});

test("agreeing reads give a confident value; disagreeing reads are flagged for review", () => {
  const agree = report(threeColumns(), threeColumns());
  assert.equal(agree.draft.heartRate, "171");
  assert.ok(!agree.draft.uncertain.includes("heartRate"));
  const other = threeColumns().map((word) => word.text === "171" ? { ...word, text: "177" } : word);
  const conflict = report(threeColumns(), other);
  assert.ok(conflict.draft.uncertain.includes("heartRate"));
  assert.ok(conflict.warnings.some((warning) => /reads of the same label disagreed/i.test(warning)));
});

test("distance/duration/pace arithmetic reconciles a misread distance without inventing digits", () => {
  // Read A misses the leading digit, read B joins it; only 18.30 km fits 1:39:49 at 5:27/km.
  const base = (distanceWords) => [
    ...distanceWords, w("Distance", 10, 90, 100, 110),
    w("1:39:49", 300, 30, 420, 80), w("Total", 300, 90, 350, 110), w("Time", 356, 90, 400, 110),
    w("5:27", 10, 150, 80, 190), w("/km", 86, 160, 130, 190), w("Avg", 10, 200, 50, 220), w("Pace", 56, 200, 100, 220),
  ];
  const readA = base([w("8,30", 40, 30, 140, 80), w("km", 150, 55, 185, 80)]);
  const readB = base([w("18,30", 10, 30, 140, 80), w("km", 150, 55, 185, 80)]);
  const r = report(readA, readB);
  assert.equal(r.draft.distance, "18.3");
  assert.equal(r.draft.durationSeconds, 5989);
  assert.ok(!r.draft.uncertain.includes("distance"));
  const unresolved = report(readA, base([w("19,30", 10, 30, 140, 80), w("km", 150, 55, 185, 80)]));
  assert.ok(unresolved.draft.uncertain.includes("distance"));
});

test("a single read of an EXP-relevant value is marked for review when another read missed it", () => {
  const withSteps = [w("Gehen", 10, 0, 80, 20), w("Schritte", 10, 40, 100, 60), w("9.412", 10, 70, 100, 110)];
  const withoutSteps = [w("Gehen", 10, 0, 80, 20), w("Schritte", 10, 40, 100, 60)];
  const r = report(withSteps, withoutSteps);
  assert.equal(r.draft.steps, "9412");
  assert.ok(r.draft.uncertain.includes("steps"));
});

test("two-part clock durations default to minutes:seconds and switch to hours:minutes only when pace proves it", () => {
  const card = (clock) => [w("Distanz", 10, 10, 90, 30), w("Zeit", 300, 10, 350, 30), w("Pace", 500, 10, 560, 30),
    w("12,0", 10, 40, 70, 80), w("km", 76, 50, 100, 80), w(clock, 300, 40, 380, 80), w("6:00", 500, 40, 560, 80), w("/km", 566, 50, 600, 80)];
  assert.equal(report(card("1:12")).draft.durationSeconds, 4320);
  const short = [w("Zeit", 300, 10, 350, 30), w("25:13", 300, 40, 380, 80)];
  assert.equal(report(short).draft.durationSeconds, 1513);
});

test("exertion words are mapped to the app vocabulary only when consistent with the score", () => {
  const words = (score, word) => [w("Anstrengung", 89, 1532, 323, 1569), w(score, 114, 1596, 140, 1630), w(word, 191, 1589, 372, 1650)];
  assert.equal(report(words("5", "MaBig")).draft.exertionLabel, "Mäßig");
  assert.equal(report(words("3", "Easy")).draft.exertionLabel, "Easy");
  const inconsistent = report(words("9", "Leicht"));
  assert.equal(inconsistent.draft.exertionLabel, "");
  assert.ok(inconsistent.draft.uncertain.includes("exertion"));
  assert.equal(report(words("5", "Xyzzy")).draft.exertionLabel, "");
});

test("no metric is reported without a label and no unexpected fields appear", () => {
  const r = report([w("Laufen", 10, 0, 80, 20), w("12,4", 10, 40, 60, 80), w("km", 66, 50, 90, 80), w("162", 300, 40, 340, 80)]);
  for (const field of ["heartRate", "cadence", "elevation", "steps", "powerWatts", "activeCalories", "totalCalories", "exertionScore"]) assert.equal(r.draft[field] || "", "", field);
  assert.equal(r.draft.caloriesBasis, undefined);
});

test("OCR pass sizing normalizes width and bounds total pixels for mobile memory", () => {
  const phone = calculateOcrPassDimensions(1290, 2796, 1000);
  assert.equal(phone.width, 1000);
  const tiny = calculateOcrPassDimensions(360, 780, 1000);
  assert.ok(tiny.width <= 720 && tiny.scale <= 2);
  const tall = calculateOcrPassDimensions(1080, 12000, 1000);
  assert.ok(tall.width * tall.height <= 4_000_001);
  assert.throws(() => calculateOcrPassDimensions(0, 800, 1000), /invalid image dimensions/i);
});

test("a split table never fills the session values and does not reach the text fallback", () => {
  const row = (y, ...cells) => cells.map((text, i) => w(text, 40 + i * 150, y, 40 + i * 150 + 14 * text.length, y + 24));
  const words = [...row(40, "Laps"), ...row(100, "Lap", "Time", "Distance", "Pace", "HR"), ...row(150, "1", "5:31", "1.00", "5:31", "138"), ...row(200, "2", "5:28", "1.00", "5:28", "145"), ...row(250, "3", "5:25", "1.00", "5:25", "149")];
  assert.deepEqual(extractLayoutMetrics(words).values, []);
  const draft = report(words, words).draft;
  assert.deepEqual([draft.distance, draft.duration, draft.pace, draft.heartRate], ["", "", "", ""]);
});

test("axis numbers of a chart are no heart rate; the labelled average and maximum are", () => {
  const chart = [w("Heart", 40, 40, 110, 64), w("Rate", 120, 40, 180, 64), w("160", 40, 100, 76, 118), w("140", 40, 200, 76, 218), w("120", 40, 300, 76, 318)];
  assert.equal(values(chart).heartRate, undefined);
  const cards = [w("152", 40, 400, 100, 436), w("bpm", 110, 408, 160, 436), w("171", 480, 400, 540, 436), w("bpm", 550, 408, 600, 436),
    w("Avg", 40, 450, 80, 472), w("Heart", 88, 450, 150, 472), w("Rate", 158, 450, 210, 472), w("Max", 480, 450, 520, 472), w("Heart", 528, 450, 590, 472), w("Rate", 598, 450, 650, 472)];
  const draft = report([...chart, ...cards], [...chart, ...cards]).draft;
  assert.deepEqual([draft.heartRate, draft.maxHeartRate], ["152", "171"]);
});

test("the small BPM of Apple Fitness read as 8pm keeps the three digits of the heart rate", () => {
  const card = [w("Herzfrequenz", 40, 100, 220, 124), w("1528pm", 40, 134, 170, 170)];
  assert.equal(values(card).heartRate, 152);
});
