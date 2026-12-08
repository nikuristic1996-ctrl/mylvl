import assert from "node:assert/strict";
import test from "node:test";
import { calculateOcrTileLayout, calculatePreprocessDimensions, findPossibleScreenshotDuplicate, groupOcrWordsIntoLines, groupOcrWordsIntoMetricLines, labelTargetedMetricText, mergeSpatialParse, parseActivityScreenshot, parseActivityScreenshotDetailed, parseLocalizedNumber, resolveTesseractApi, screenshotFileError } from "../src/screenshotOcr.ts";

test("resolves Tesseract createWorker from CommonJS interop default export", () => {
  const createWorker = async () => ({ recognize() {}, setParameters() {}, terminate() {} });
  assert.equal(resolveTesseractApi({ default: { createWorker } }).createWorker, createWorker);
});

test("resolves a direct Tesseract ESM named export", () => {
  const createWorker = async () => ({ recognize() {}, setParameters() {}, terminate() {} });
  assert.equal(resolveTesseractApi({ createWorker }).createWorker, createWorker);
});

test("resolves the Tesseract global export used by the documented browser build", () => {
  const createWorker = async () => ({ recognize() {}, setParameters() {}, terminate() {} });
  assert.equal(resolveTesseractApi({ createWorker }).createWorker, createWorker);
});

test("reports a clear error for an incompatible Tesseract module", () => {
  assert.throws(() => resolveTesseractApi({ default: {} }), /without a usable createWorker export/);
});

test("parses German activity labels and decimal comma without inventing missing values", () => {
  const parsed = parseActivityScreenshot("Strava · Laufen · Distanz 6,3 km · Dauer 01:03:00 · 13.11.2026 · Durchschnittstempo 6:00/km");
  assert.equal(parsed.type, "Running");
  assert.equal(parsed.distance, "6.3");
  assert.equal(parsed.duration, "63");
  assert.equal(parsed.date, "2026-11-13");
  assert.equal(parsed.sourceApp, "Strava");
  assert.equal(parsed.time, "");
  assert.equal(parsed.heartRate, "");
  assert.equal(parsed.calories, "");
  assert.ok(parsed.uncertain.includes("duration") === false);
});

test("parses English values with decimal point, 12-hour start time and common stats", () => {
  const parsed = parseActivityScreenshot("Garmin Running Distance 6.3 km Start 7:15 AM Duration 1:03:00 Avg Pace 6:00 /km Average Heart Rate 145 bpm Calories 430 kcal");
  assert.equal(parsed.type, "Running");
  assert.equal(parsed.distance, "6.3");
  assert.equal(parsed.time, "07:15");
  assert.equal(parsed.duration, "63");
  assert.equal(parsed.heartRate, "145");
  assert.equal(parsed.calories, "430");
  assert.equal(parsed.pace, "6:00 min/km");
});

test("flags unknown or missing fields rather than supplying demo values", () => {
  const parsed = parseActivityScreenshot("Your workout is complete");
  assert.equal(parsed.type, "Other");
  assert.equal(parsed.date, "");
  assert.equal(parsed.time, "");
  assert.equal(parsed.duration, "");
  assert.equal(parsed.distance, "");
  assert.equal(parsed.calories, "");
  assert.equal(parseLocalizedNumber(""), undefined);
  assert.deepEqual(parsed.uncertain, ["type", "date", "time", "duration", "distance", "sourceApp"]);
});

test("start time is not mistaken for activity duration", () => {
  const parsed = parseActivityScreenshot("Run · Start 7:15 AM · 6,3 km");
  assert.equal(parsed.time, "07:15");
  assert.equal(parsed.duration, "");
});

test("duration labels support hours and minutes as well as minute totals", () => {
  assert.equal(parseActivityScreenshot("Running · Duration 1:03").duration, "63");
  assert.equal(parseActivityScreenshot("Running · Elapsed Time 1:03").duration, "63");
  assert.equal(parseActivityScreenshot("Running · Moving Time 43:20").duration, "43");
  assert.equal(parseActivityScreenshot("Running · Duration 63 min").duration, "63");
});

test("normalizes common thousands and decimal separator combinations", () => {
  assert.equal(parseActivityScreenshot("Running Distance 6,3 km Calories 1.234 kcal Duration 60 min").calories, "1234");
  assert.equal(parseActivityScreenshot("Running Distance 6.3 km Calories 1,234 kcal Duration 60 min").calories, "1234");
});

test("upload validation accepts supported images and rejects unsupported files or oversized screenshots", () => {
  assert.equal(screenshotFileError({ type: "image/png", size: 1024 }), null);
  assert.equal(screenshotFileError({ type: "image/jpeg", size: 1024 }), null);
  assert.equal(screenshotFileError({ type: "image/webp", size: 1024 }), null);
  assert.match(screenshotFileError({ type: "image/heic", size: 1024 }), /PNG, JPG, JPEG or WEBP/);
  assert.match(screenshotFileError({ type: "image/png", size: 15 * 1024 * 1024 + 1 }), /15 MB/);
});

test("manual corrections accept comma and dot decimals", () => {
  assert.equal(parseLocalizedNumber("6,3"), 6.3);
  assert.equal(parseLocalizedNumber("6.3"), 6.3);
  assert.equal(parseLocalizedNumber("1.234,5"), 1234.5);
  assert.equal(parseLocalizedNumber("1,234.5"), 1234.5);
});

test("Garmin German screen separates elapsed and moving time, average and max heart rate", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Garmin", "Laufen", "Distanz", "6,30 km", "Verstrichene Zeit", "1:03:27",
    "Bewegungszeit", "1:02:10", "Durchschnittspace", "5:35 min/km", "Bestes Tempo", "4:08 min/km",
    "Durchschnittliche Herzfrequenz", "146 bpm", "Höchste Herzfrequenz", "181 bpm",
    "Höhenmeter", "120 m", "Kalorien", "1’234 kcal", "Aktivitätsdatum 13.11.2026", "Startzeit 07:10",
  ].join("\n"));
  assert.equal(parsed.languageEstimate, "German");
  assert.equal(parsed.draft.type, "Running");
  assert.equal(parsed.draft.distance, "6.3");
  assert.equal(parsed.draft.duration, "63");
  assert.equal(parsed.draft.pace, "5:35 min/km");
  assert.equal(parsed.draft.heartRate, "146");
  assert.equal(parsed.draft.elevation, "120");
  assert.equal(parsed.draft.calories, "1234");
  assert.equal(parsed.draft.date, "2026-11-13");
  assert.equal(parsed.draft.time, "07:10");
  assert.ok(parsed.warnings.some((warning) => warning.includes("Moving time and elapsed time")));
});

test("Strava English chooses labeled total distance and elapsed duration over goal and moving values", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Strava Run", "Activity date 2026-11-13", "Start time 6:42 AM", "Distance 10.03 km",
    "Goal 10.00 km", "Moving Time 50:15", "Elapsed Time 52:40", "Average Pace 5:01 /km",
    "Best Pace 3:45 /km", "Average Heart Rate 151 bpm", "Max Heart Rate 182 bpm",
    "Elevation Gain 72 m", "Calories 602 kcal",
  ].join("\n"));
  assert.equal(parsed.languageEstimate, "English");
  assert.equal(parsed.draft.distance, "10.03");
  assert.equal(parsed.draft.duration, "53");
  assert.equal(parsed.draft.pace, "5:01 min/km");
  assert.equal(parsed.draft.heartRate, "151");
  assert.equal(parsed.draft.elevation, "72");
  assert.equal(parsed.draft.date, "2026-11-13");
  assert.equal(parsed.draft.time, "06:42");
});

test("Runna mixed German and English converts miles but retains min-per-mile pace", () => {
  const parsed = parseActivityScreenshotDetailed("Runna · Running · Distanz 3.9 mi · Zeit 36:20 · Average Pace 9:19 min/mi · Avg HR 155 bpm · Calories 380 kcal · Elevation Gain 125 ft");
  assert.equal(parsed.languageEstimate, "Mixed German and English");
  assert.equal(parsed.draft.distance, "6.276");
  assert.equal(parsed.draft.duration, "36");
  assert.equal(parsed.draft.pace, "9:19 min/mi");
  assert.equal(parsed.draft.heartRate, "155");
  assert.equal(parsed.draft.elevation, "38");
});

test("Garmin German treadmill OCR tolerates metric labels after their values", () => {
  const raw = "15:59 m BN Ree & Laufbandtraining : Übersicht Statistiken Intervalle Diagramme A A] 12. Nov. @ 19:04 a W 1 Do. Tempo - Tempo 2-1-1 (6k # Notizen hinzufügen 6,34 km Distanz 157 bpm @ 7:17 /km @ @ Herzfrequenz @ Pace 45:31 544 Gesamtzeit Gesamtkalorien L&I Foto Teilen Evaluierung Pace (Hoch Aerob) Hauptnutzen Normal Befinden Mäßig Empfundene 3/10 Anstrengung";
  const parsed = parseActivityScreenshotDetailed(raw);
  assert.equal(parsed.draft.type, "Running");
  assert.equal(parsed.draft.distance, "6.34");
  assert.equal(parsed.draft.pace, "7:17 min/km");
  assert.equal(parsed.draft.duration, "46");
  assert.equal(parsed.draft.time, "19:04");
  assert.equal(parsed.draft.heartRate, "157");
  assert.equal(parsed.draft.calories, "544");
  assert.equal(parsed.draft.date, `${new Date().getFullYear()}-11-12`);
  assert.ok(parsed.draft.uncertain.includes("calories"));
});

test("German Garmin mobile text reads decimal-comma distance, grouped steps, and applies the current year", () => {
  const parsed = parseActivityScreenshotDetailed("Garmin Laufbandtraining · 12. Nov. @ 19:04 · 6,34 km Distanz · 8.432 Schritte · 7:17 /km Durchschnittspace · 45:31 Gesamtzeit");
  assert.equal(parsed.draft.type, "Running");
  assert.equal(parsed.draft.distance, "6.34");
  assert.equal(parsed.draft.steps, "8432");
  assert.equal(parsed.draft.date, `${new Date().getFullYear()}-11-12`);
  assert.ok(parsed.draft.uncertain.includes("date"));
  assert.ok(parsed.warnings.some((warning) => warning.includes(`current year (${new Date().getFullYear()}) was applied`)));
});

test("real Garmin German OCR sample preserves distance and pace and applies current year to its date", () => {
  const raw = "15:59 m BN Ree & Laufbandtraining : Übersicht Statistiken Intervalle Diagramme A A] 12. Nov. @ 19:04 a W 1 Do. Tempo - Tempo 2-1-1 (6k # Notizen hinzufügen 6,34 km Distanz 157 bpm @ 7:17 /km @ @ Herzfrequenz @ Pace 45:31 544 Gesamtzeit Gesamtkalorien L&I Foto Teilen Evaluierung Pace (Hoch Aerob) Hauptnutzen Normal Befinden Mäßig Empfundene 3/10 Anstrengung";
  const parsed = parseActivityScreenshotDetailed(raw);
  assert.equal(parsed.draft.type, "Running");
  assert.equal(parsed.draft.distance, "6.34");
  assert.equal(parsed.draft.pace, "7:17 min/km");
  assert.equal(parsed.draft.date, `${new Date().getFullYear()}-11-12`);
  assert.ok(parsed.draft.uncertain.includes("date"));
});

test("labeled German numeric date without a year uses the current year", () => {
  const parsed = parseActivityScreenshotDetailed("Laufen · Datum 12.11 · Distanz 6,3 km");
  assert.equal(parsed.draft.date, `${new Date().getFullYear()}-11-12`);
  assert.ok(parsed.draft.uncertain.includes("date"));
});

test("repairs a missing OCR colon in pace but marks the value for review", () => {
  const parsed = parseActivityScreenshotDetailed("Garmin Laufbandtraining Distanz 6,34 km 157 bpm @ 717 /km Herzfrequenz Pace 45:31 544 Gesamtzeit");
  assert.equal(parsed.draft.distance, "6.34");
  assert.equal(parsed.draft.pace, "7:17 min/km");
  assert.ok(parsed.draft.uncertain.includes("pace"));
  assert.ok(parsed.warnings.some((warning) => warning.includes("punctuation was repaired")));
});

test("high-resolution OCR tiles overlap and stay within mobile memory bounds", () => {
  const tiles = calculateOcrTileLayout(1220, 2712);
  assert.equal(tiles.length, 3);
  assert.ok(tiles[1].top < tiles[0].top + tiles[0].sourceHeight);
  assert.ok(tiles.every(({ width, height }) => width * height <= 3_200_000));
  assert.ok(tiles[0].width > 1220);
  assert.throws(() => calculateOcrTileLayout(0, 2712), /invalid image dimensions/i);
});

test("English Garmin step counts accept comma grouping and labels on the next line", () => {
  const parsed = parseActivityScreenshotDetailed("Garmin Running\nDistance 6.3 km\nSteps\n12,480\nDate 2026-11-12");
  assert.equal(parsed.draft.distance, "6.3");
  assert.equal(parsed.draft.steps, "12480");
  assert.equal(parsed.draft.date, "2026-11-12");
});

test("mobile image sizing bounds large screenshots and gently enlarges tiny text", () => {
  const large = calculatePreprocessDimensions(4000, 3000);
  assert.ok(large.width <= 3200 && large.height <= 3200);
  assert.ok(large.width * large.height <= 4_500_000);
  const small = calculatePreprocessDimensions(480, 800);
  assert.ok(small.width > 480 && small.height > 800);
  assert.ok(small.width * small.height <= 4_500_000);
  assert.throws(() => calculatePreprocessDimensions(0, 800), /invalid image dimensions/i);
});

test("meters are converted to kilometers, while elevation meters are not mistaken for distance", () => {
  assert.equal(parseActivityScreenshot("Walking · Distance 4200 m").distance, "4.2");
  const parsed = parseActivityScreenshotDetailed("Running\nDistance 5 km\nDistance 7 km\nElevation Gain 300 m");
  assert.equal(parsed.draft.distance, "");
  assert.ok(parsed.draft.uncertain.includes("distance"));
  assert.ok(parsed.warnings.some((warning) => warning.includes("distance was left blank")));
  assert.equal(parsed.draft.elevation, "300");
});

test("screenshot capture date is not substituted for the labeled activity date", () => {
  const parsed = parseActivityScreenshotDetailed("Screenshot captured 2026-11-12\nActivity date 2026-11-11\nStart 08:10\nDuration 42 min\nDistance 6 km");
  assert.equal(parsed.draft.date, "2026-11-11");
});

test("unlabeled ambiguous metrics remain blank and impossible values are rejected", () => {
  const ambiguous = parseActivityScreenshotDetailed("Garmin Running 6 km 7 km 1:03:00 150 bpm");
  assert.equal(ambiguous.draft.distance, "");
  assert.equal(ambiguous.draft.duration, "");
  assert.equal(ambiguous.draft.heartRate, "");
  const invalid = parseActivityScreenshot("Garmin Running Distance 0 km Duration 25:00:00 Average Heart Rate 260 bpm");
  assert.equal(invalid.distance, "");
  assert.equal(invalid.duration, "");
  assert.equal(invalid.heartRate, "");
});


test("extracts cadence and moving time with explicit step units for running estimates", () => {
  const parsed = parseActivityScreenshot("Garmin · Laufbandtraining · Distanz 6,34 km · Bewegungszeit 42:00 · Durchschnittspace 7:00 min/km · Schrittfrequenz 160 spm");
  assert.equal(parsed.type, "Running");
  assert.equal(parsed.distance, "6.34");
  assert.equal(parsed.cadence, "160");
  assert.equal(parsed.cadenceUnit, "steps/min");
  assert.equal(parsed.movingDurationMinutes, "42");
});



// OCR-text fixtures encode labels and values read visually from the five
// user-supplied screenshots; they test parsing/normalization, not bitmap OCR.
test("Garmin screenshots with or without a visible brand use the Garmin layout and retain only shown metrics", () => {
  const raw = [
    "Übersicht Statistiken Runden Diagramme", "Laufen", "5. Dez. @ 15:33",
    "Hindelbank Laufen", "13,21 km Distanz", "157 bpm Ø Herzfrequenz",
    "6:10 /km Ø Pace", "1:21:24 Gesamtzeit", "964 Gesamtkalorien",
  ].join("\n");
  const parsed = parseActivityScreenshotDetailed(raw);
  assert.equal(parsed.draft.sourceApp, "Garmin");
  assert.equal(parsed.draft.type, "Running");
  assert.equal(parsed.draft.distance, "13.21");
  assert.equal(parsed.draft.date, String(new Date().getFullYear()) + "-12-05");
  assert.equal(parsed.draft.time, "15:33");
  assert.equal(parsed.draft.duration, "81");
  assert.equal(parsed.draft.durationSeconds, 4884);
  assert.equal(parsed.draft.durationKind, "total");
  assert.equal(parsed.draft.pace, "6:10 min/km");
  assert.equal(parsed.draft.heartRate, "157");
  assert.equal(parsed.draft.calories, "964");
  assert.equal(parsed.draft.caloriesBasis, "total");
  assert.equal(parsed.draft.elevation, "");
  assert.equal(parsed.draft.cadence, "");
});

test("Strava German activity labels keep moving duration distinct and ignore personal-best pace", () => {
  const raw = [
    "Am 5. Dezember 2026 um 15:33 · Hindelbank", "Lauf am Nachmittag",
    "Deine bisher schnellste Zeit: 10 km! 3 min 58 s", "Distanz 13,21 km",
    "Durchschn. Tempo 6:10 /km", "Bewegungszeit 1:21:24",
    "Höhenzunahme 79 m", "Kalorien 964 kcal", "Durchschn. Herzfrequenz 158 bpm",
  ].join("\n");
  const parsed = parseActivityScreenshotDetailed(raw);
  assert.equal(parsed.draft.sourceApp, "Strava");
  assert.equal(parsed.draft.type, "Running");
  assert.equal(parsed.draft.date, "2026-12-05");
  assert.equal(parsed.draft.time, "15:33");
  assert.equal(parsed.draft.distance, "13.21");
  assert.equal(parsed.draft.durationSeconds, 4884);
  assert.equal(parsed.draft.durationKind, "moving");
  assert.equal(parsed.draft.pace, "6:10 min/km");
  assert.equal(parsed.draft.heartRate, "158");
  assert.equal(parsed.draft.elevation, "79");
  assert.equal(parsed.draft.calories, "964");
  assert.equal(parsed.draft.caloriesBasis, "unspecified");
});

test("Runna layout treats Tempo as workout category, not activity type, and keeps cadence separate from steps", () => {
  const raw = [
    "Samstag Nachmittagslauf", "Tempo ▼ · 13,21 km", "5. Dez. 2026 um 15:33",
    "STRECKE 13,21 km ZEIT 1:21:24 DURCHSCHN. TEMPO 6:09 /km",
    "HÖHENGEWINN 79 m DURCHSCHN. HF 157 SCHRITTFREQUENZ 164",
    "KALORIEN 964", "Auf Strava anzeigen",
  ].join("\n");
  const parsed = parseActivityScreenshotDetailed(raw);
  assert.equal(parsed.draft.sourceApp, "Runna");
  assert.equal(parsed.draft.type, "Running");
  assert.equal(parsed.draft.trainingType, "Tempo");
  assert.equal(parsed.draft.durationKind, "unknown");
  assert.equal(parsed.draft.durationSeconds, 4884);
  assert.equal(parsed.draft.pace, "6:09 min/km");
  assert.equal(parsed.draft.elevation, "79");
  assert.equal(parsed.draft.heartRate, "157");
  assert.equal(parsed.draft.cadence, "164");
  assert.equal(parsed.draft.cadenceUnit, "steps/min");
  assert.equal(parsed.draft.steps, "");
  assert.equal(parsed.draft.calories, "964");
});

test("Apple Fitness keeps exercise time, start/end time, active and total calories, power, cadence and exertion distinct", () => {
  const raw = [
    "Laufen outdoor", "24. November 2026, 19:27–20:07", "Trainingsdetails",
    "Trainingszeit 0:39:45", "Strecke 6.51 KM", "Aktivitätskilokalorien 498 KCAL",
    "Gesamtkilokalorien 569 KCAL", "Höhenmeter 59 M", "Ø-Leistung 241 W",
    "Ø-Kadenz 165 SPM", "Ø-Pace 6'06\" / KM", "Ø-Herzfrequenz 152 BPM",
    "Anstrengung ± 6 Mäßig",
  ].join("\n");
  const parsed = parseActivityScreenshotDetailed(raw);
  assert.equal(parsed.draft.sourceApp, "Apple Fitness / Health");
  assert.equal(parsed.draft.type, "Running");
  assert.equal(parsed.draft.date, "2026-11-24");
  assert.equal(parsed.draft.time, "19:27");
  assert.equal(parsed.draft.endTime, "20:07");
  assert.equal(parsed.draft.duration, "40");
  assert.equal(parsed.draft.durationSeconds, 2385);
  assert.equal(parsed.draft.durationKind, "training");
  assert.equal(parsed.draft.distance, "6.51");
  assert.equal(parsed.draft.calories, "498");
  assert.equal(parsed.draft.caloriesBasis, undefined);
  assert.equal(parsed.draft.activeCalories, "498");
  assert.equal(parsed.draft.totalCalories, "569");
  assert.equal(parsed.draft.elevation, "59");
  assert.equal(parsed.draft.powerWatts, "241");
  assert.equal(parsed.draft.cadence, "165");
  assert.equal(parsed.draft.steps, "");
  assert.equal(parsed.draft.pace, "6:06 min/km");
  assert.equal(parsed.draft.heartRate, "152");
  assert.equal(parsed.draft.exertionScore, "6");
  assert.match(parsed.draft.notes, /not PEKI feedback/);
});

test("Apple calorie basis stays unset when both explicit calorie labels are visible but only one value is associated", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Laufen outdoor", "Trainingsdetails", "Aktivitätskalorien 498 KCAL", "Gesamt", "kilokalorien",
  ].join("\n"));
  assert.equal(parsed.draft.activeCalories, "498");
  assert.equal(parsed.draft.totalCalories, "");
  assert.equal(parsed.draft.caloriesBasis, undefined);
});

test("app classifier uses cautious layout signatures and leaves ambiguous screenshots selectable", async () => {
  const { detectScreenshotApp } = await import("../src/screenshotOcrProfiles.ts");
  assert.equal(detectScreenshotApp("rest inside restaurant").sourceApp, "Unknown");
  assert.equal(detectScreenshotApp("Run · 5 km · 30 min").sourceApp, "Unknown");
  assert.equal(detectScreenshotApp("Auf Strava anzeigen · STRECKE · ZEIT · DURCHSCHN. TEMPO · SCHRITTFREQUENZ").sourceApp, "Runna");
});

test("OCR word boxes reconstruct rows by vertical position and preserve left-to-right metric values", () => {
  const text = groupOcrWordsIntoLines([
    { text: "13.21", bbox: { x0: 180, y0: 10, x1: 225, y1: 24 } },
    { text: "Distanz", bbox: { x0: 10, y0: 11, x1: 62, y1: 25 } },
    { text: "km", bbox: { x0: 228, y0: 10, x1: 246, y1: 24 } },
    { text: "1:21:24", bbox: { x0: 10, y0: 40, x1: 55, y1: 54 } },
    { text: "Gesamtzeit", bbox: { x0: 62, y0: 41, x1: 132, y1: 55 } },
  ]);
  assert.equal(text, "Distanz 13.21 km\n1:21:24 Gesamtzeit");
});


test("screenshot duplicate check retains cross-source deduplication without conflating another same-day run", () => {
  const existing = [
    { id: "linked-garmin-run", type: "Running", date: "2026-12-05T15:33:00", duration: 81, distance: 13.21 },
  ];
  const sameRun = findPossibleScreenshotDuplicate(existing,
    { type: "Running", distance: "13.21", duration: "81" },
    new Date("2026-12-05T15:34:00"));
  assert.equal(sameRun?.id, "linked-garmin-run");

  const distinctRun = findPossibleScreenshotDuplicate(existing,
    { type: "Running", distance: "6.51", duration: "40" },
    new Date("2026-12-05T19:27:00"));
  assert.equal(distinctRun, null);
});

test("inconsistent displayed pace is retained with a review warning rather than overwritten", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Running", "Distance 10 km", "Total time 1:00:00", "Average pace 5:30 min/km",
  ].join("\n"));
  assert.equal(parsed.draft.pace, "5:30 min/km");
  assert.ok(parsed.warnings.some((warning) => /pace does not closely match duration and distance/i.test(warning)));
});


test("duration values on the row before their Garmin labels are retained without borrowing pace or personal-best values", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Garmin Laufbandtraining",
    "45:31 544",
    "Gesamtzeit",
    "Gesamtkalorien",
  ].join("\n"));
  assert.equal(parsed.draft.duration, "46");
  assert.equal(parsed.draft.durationSeconds, 2731);
  assert.equal(parsed.draft.durationKind, "total");
  assert.equal(parsed.draft.calories, "544");

  const wrappedPaceRow = parseActivityScreenshotDetailed(["Pace 45:31 544", "Gesamtzeit"].join("\n"));
  assert.equal(wrappedPaceRow.draft.duration, "46");
  assert.equal(wrappedPaceRow.draft.durationSeconds, 2731);
  assert.ok(wrappedPaceRow.draft.uncertain.includes("duration"));

  const wrappedPaceWithCalories = parseActivityScreenshotDetailed(["Pace 45:31 544", "Gesamtzeit", "Gesamtkalorien"].join("\n"));
  assert.equal(wrappedPaceWithCalories.draft.duration, "46");
  assert.equal(wrappedPaceWithCalories.draft.calories, "544");
  assert.equal(wrappedPaceWithCalories.draft.caloriesBasis, "total");

  const paceOnly = parseActivityScreenshotDetailed(["6:10 /km", "Gesamtzeit"].join("\n"));
  assert.equal(paceOnly.draft.duration, "");
  assert.equal(paceOnly.draft.durationSeconds, undefined);

  const personalBest = parseActivityScreenshotDetailed([
    "Deine bisher schnellste Zeit: 10 km",
    "3 min 58 s",
    "Gesamtzeit",
  ].join("\n"));
  assert.equal(personalBest.draft.duration, "");
});

test("Strava duration ignores a personal-best time and keeps the activity moving duration", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Strava",
    "Deine bisher schnellste Zeit: 10 km!",
    "3 min 58 s",
    "Distanz 8,42 km",
    "Bewegungszeit 42:18",
    "Durchschn. Tempo 5:01 /km",
  ].join("\n"));
  assert.equal(parsed.draft.durationSeconds, 2538);
  assert.equal(parsed.draft.duration, "42");
  assert.equal(parsed.draft.durationKind, "moving");
  assert.equal(parsed.draft.movingDurationMinutes, "42");
});

test("calorie fallback never reuses a nearby heart-rate number", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Strava Running",
    "158 bpm",
    "Durchschnittliche Herzfrequenz",
    "Kalorien",
  ].join("\n"));
  assert.equal(parsed.draft.heartRate, "158");
  assert.equal(parsed.draft.calories, "");
});

test("spatial word-box pairing keeps metrics in their columns and finds labels above or below values", () => {
  const grouped = groupOcrWordsIntoMetricLines([
    { text: "Distanz", bbox: { x0: 12, y0: 10, x1: 55, y1: 20 } },
    { text: "Durchschnittspace", bbox: { x0: 210, y0: 10, x1: 330, y1: 20 } },
    { text: "8,42", bbox: { x0: 14, y0: 31, x1: 45, y1: 42 } },
    { text: "km", bbox: { x0: 48, y0: 31, x1: 64, y1: 42 } },
    { text: "5:48", bbox: { x0: 212, y0: 31, x1: 244, y1: 42 } },
    { text: "/km", bbox: { x0: 248, y0: 31, x1: 270, y1: 42 } },
    { text: "42:18", bbox: { x0: 15, y0: 60, x1: 52, y1: 70 } },
    { text: "Dauer", bbox: { x0: 16, y0: 82, x1: 54, y1: 92 } },
  ]);
  const parsed = parseActivityScreenshotDetailed(grouped);
  assert.equal(parsed.draft.distance, "8.42");
  assert.equal(parsed.draft.pace, "5:48 min/km");
  assert.equal(parsed.draft.duration, "42");
});


test("spatial OCR pairs multi-column values with labels when units are absent but label context is explicit", () => {
  const words = [
    { text: "Distanz", bbox: { x0: 10, y0: 10, x1: 60, y1: 22 } },
    { text: "Durchschn.", bbox: { x0: 210, y0: 10, x1: 280, y1: 22 } },
    { text: "HF", bbox: { x0: 282, y0: 10, x1: 302, y1: 22 } },
    { text: "Schrittfrequenz", bbox: { x0: 10, y0: 92, x1: 110, y1: 104 } },
    { text: "Kalorien", bbox: { x0: 210, y0: 92, x1: 260, y1: 104 } },
    { text: "13,21", bbox: { x0: 12, y0: 34, x1: 58, y1: 56 } },
    { text: "km", bbox: { x0: 60, y0: 40, x1: 82, y1: 52 } },
    { text: "157", bbox: { x0: 212, y0: 34, x1: 250, y1: 56 } },
    { text: "164", bbox: { x0: 12, y0: 116, x1: 50, y1: 138 } },
    { text: "964", bbox: { x0: 212, y0: 116, x1: 250, y1: 138 } },
    { text: "kcal", bbox: { x0: 252, y0: 122, x1: 282, y1: 134 } },
  ];
  const metricText = groupOcrWordsIntoMetricLines(words);
  const parsed = parseActivityScreenshotDetailed(metricText);
  assert.equal(parsed.draft.distance, "13.21");
  assert.equal(parsed.draft.heartRate, "157");
  assert.equal(parsed.draft.cadence, "164");
  assert.equal(parsed.draft.calories, "964");
});

test("spatial metric pairing rejoins split units without crossing adjacent columns", () => {
  const grouped = groupOcrWordsIntoMetricLines([
    { text: "Distanz", bbox: { x0: 10, y0: 10, x1: 58, y1: 20 } },
    { text: "Herzfrequenz", bbox: { x0: 210, y0: 10, x1: 290, y1: 20 } },
    { text: "13,21", bbox: { x0: 12, y0: 32, x1: 48, y1: 42 } },
    { text: "km", bbox: { x0: 80, y0: 32, x1: 96, y1: 42 } },
    { text: "158", bbox: { x0: 212, y0: 32, x1: 240, y1: 42 } },
    { text: "bpm", bbox: { x0: 244, y0: 32, x1: 266, y1: 42 } },
    { text: "Kalorien", bbox: { x0: 10, y0: 72, x1: 58, y1: 82 } },
    { text: "964", bbox: { x0: 12, y0: 94, x1: 42, y1: 104 } },
    { text: "kcal", bbox: { x0: 64, y0: 94, x1: 88, y1: 104 } },
  ]);
  const parsed = parseActivityScreenshotDetailed(grouped);
  assert.equal(parsed.draft.distance, "13.21");
  assert.equal(parsed.draft.heartRate, "158");
  assert.equal(parsed.draft.calories, "964");
});

test("pace and duration resolve conflicting spatial distance reads without fabricating a digit", () => {
  const primary = parseActivityScreenshotDetailed("Running Distance 3.21 km Total time 1:21:24 Average pace 6:10 /km");
  const spatial = parseActivityScreenshotDetailed("Distance 13.21 km");
  const resolved = mergeSpatialParse(primary, spatial);
  assert.equal(resolved.draft.distance, "13.21");
  assert.ok(resolved.draft.uncertain.includes("distance"));
  assert.ok(resolved.warnings.some((warning) => /pace-duration consistency favored/i.test(warning)));
});

test("spatial distance conflict with no pace support remains blank for manual review", () => {
  const primary = parseActivityScreenshotDetailed("Running Distance 3.21 km");
  const spatial = parseActivityScreenshotDetailed("Distance 13.21 km");
  const resolved = mergeSpatialParse(primary, spatial);
  assert.equal(resolved.draft.distance, "");
  assert.ok(resolved.draft.uncertain.includes("distance"));
});


test("metric recovery never borrows an ununitized heart-rate value as calories or elevation", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Running", "158", "Average heart rate", "Calories", "Elevation gain",
  ].join("\n"));
  assert.equal(parsed.draft.heartRate, "158");
  assert.equal(parsed.draft.calories, "");
  assert.equal(parsed.draft.elevation, "");
  const explicit = parseActivityScreenshotDetailed("Running\nElevation gain 79 m\nCalories 964 kcal");
  assert.equal(explicit.draft.elevation, "79");
  assert.equal(explicit.draft.calories, "964");
});

test("distinct spatial crops can contribute separate values without one crop winning and discarding the others", () => {
  const primary = parseActivityScreenshotDetailed("Running\nDistance\nTotal time\nAverage heart rate");
  const distanceCrop = parseActivityScreenshotDetailed("Distance 8.47 km");
  const heartRateCrop = parseActivityScreenshotDetailed("Average heart rate 151 bpm");
  const combined = mergeSpatialParse(mergeSpatialParse(primary, distanceCrop), heartRateCrop);
  assert.equal(combined.draft.distance, "8.47");
  assert.equal(combined.draft.heartRate, "151");
});

test("labeled elevation requires a visible unit and accepts zero when explicitly measured", () => {
  assert.equal(parseActivityScreenshotDetailed("Running\nElevation 569 kcal").draft.elevation, "");
  assert.equal(parseActivityScreenshotDetailed("Running\nElevation 0 m").draft.elevation, "0");
});


test("flags implausible distance and pace pairs for review without rewriting OCR values", () => {
  const parsed = parseActivityScreenshotDetailed("Running 5 Dec 2026 total time 1:21:24 distance 3.21 km average pace 6:10 /km");
  assert.equal(parsed.draft.distance, "3.21");
  assert.equal(parsed.draft.pace, "6:10 min/km");
  assert.ok(parsed.draft.uncertain.includes("distance"));
  assert.ok(parsed.draft.uncertain.includes("pace"));
  assert.ok(parsed.fieldConfidence.distance <= 45);
  assert.ok(parsed.warnings.some((warning) => warning.includes("disagree beyond rounding tolerance")));
});

test("does not compare elapsed time to pace or flag consistent active-duration metrics", () => {
  const consistent = parseActivityScreenshotDetailed("Running 5 Dec 2026 workout time 1:21:24 distance 13.21 km average pace 6:10 /km");
  assert.equal(consistent.draft.distance, "13.21");
  assert.equal(consistent.draft.uncertain.includes("distance"), false);
  const elapsed = parseActivityScreenshotDetailed("Running 5 Dec 2026 elapsed time 1:30:00 distance 13.21 km average pace 6:10 /km");
  assert.equal(elapsed.draft.uncertain.includes("distance"), false);
});

test("does not assign heart-rate bpm to calories", () => {
  const parsed = parseActivityScreenshotDetailed("Running 5 Dec 2026 average heart rate 158 bpm calories 964 kcal");
  assert.equal(parsed.draft.heartRate, "158");
  assert.equal(parsed.draft.calories, "964");
});

test("keeps an explicitly unit-labeled calorie value when bpm occurs elsewhere in the same OCR row", () => {
  const caloriesFirst = parseActivityScreenshotDetailed("Calories 964 kcal 158 bpm");
  assert.equal(caloriesFirst.draft.calories, "964");
  const heartRateFirst = parseActivityScreenshotDetailed("158 bpm Calories 964 kcal");
  assert.equal(heartRateFirst.draft.calories, "964");
});
test("spatial label association may correct a conflicting metric but marks it for user review", () => {
  const primary = parseActivityScreenshotDetailed("Running\nAverage heart rate 158 bpm");
  const spatial = parseActivityScreenshotDetailed("Average heart rate 157 bpm");
  const combined = mergeSpatialParse(primary, spatial);
  assert.equal(combined.draft.heartRate, "157");
  assert.ok(combined.draft.uncertain.includes("heartRate"));
});

test("explicit calorie labels are not rejected by an adjacent HR label when OCR misses the HR value", () => {
  const parsed = parseActivityScreenshotDetailed("Average heart rate bpm · Calories 964 kcal");
  assert.equal(parsed.draft.calories, "964");
});

test("explicit calorie labels survive nearby heart-rate labels in either OCR ordering", () => {
  const hrBeforeCalories = parseActivityScreenshotDetailed(
    "Average heart rate 158 bpm Calories 964 kcal",
  );
  assert.equal(hrBeforeCalories.draft.heartRate, "158");
  assert.equal(hrBeforeCalories.draft.calories, "964");

  const caloriesBeforeHr = parseActivityScreenshotDetailed(
    "Calories 964 kcal Average heart rate 158 bpm",
  );
  assert.equal(caloriesBeforeHr.draft.heartRate, "158");
  assert.equal(caloriesBeforeHr.draft.calories, "964");
});


test("spatial pairing uses column-center alignment when a wide label overlaps multiple values", () => {
  const word=(text,x0,y0,x1,y1)=>({text,bbox:{x0,y0,x1,y1}});
  const words=[
    word("157",70,10,96,20),word("bpm",99,10,118,20),
    word("158",165,10,191,20),word("bpm",194,10,210,20),
    word("Herzfrequenz",80,30,215,40),
  ];
  const paired=groupOcrWordsIntoMetricLines(words);
  assert.match(paired,/Herzfrequenz 158 bpm/i);
  assert.doesNotMatch(paired,/Herzfrequenz 157 bpm/i);
});

test("spatial metric pairing handles stacked values and adjacent columns", () => {
  const word=(text,x0,y0,x1,y1)=>({text,bbox:{x0,y0,x1,y1}});
  const words=[
    word("13.21",10,10,48,20),word("km",50,10,63,20),word("Distance",8,32,56,42),
    word("1:21:24",110,10,160,20),word("Zeit",112,32,142,42),
    word("158",210,10,232,20),word("bpm",234,10,255,20),word("Heart",205,32,235,42),word("Rate",237,32,258,42),
    word("964",310,10,337,20),word("kcal",339,10,361,20),word("Calories",305,32,360,42),
  ];
  const paired=groupOcrWordsIntoMetricLines(words);
  assert.ok(paired.includes("Distance 13.21 km"));
  assert.match(paired,/Zeit 1:21:24/i);
  assert.match(paired,/Heart Rate 158 bpm/i);
  assert.match(paired,/Calories 964 kcal/i);
});

test("spatial pairing keeps three-column running metrics bound to their own labels", () => {
  const word=(text,x0,y0,x1,y1)=>({text,bbox:{x0,y0,x1,y1}});
  const words=[
    word("13.21",10,10,48,20),word("km",50,10,63,20),word("Strecke",9,34,47,44),
    word("1:21:24",120,10,170,20),word("Zeit",132,34,158,44),
    word("6:09",245,10,275,20),word("/km",277,10,300,20),word("Durchschn.",235,34,288,44),word("Tempo",290,34,320,44),
    word("157",120,75,143,85),word("bpm",145,75,167,85),word("Durchschn.",112,98,165,108),word("HF",167,98,180,108),
    word("79",10,75,27,85),word("m",29,75,37,85),word("Höhengewinn",8,98,77,108),
    word("164",245,75,270,85),word("SPM",272,75,294,85),word("Schrittfrequenz",235,98,310,108),
  ];
  const paired=groupOcrWordsIntoMetricLines(words);
  assert.match(paired,/Strecke 13\.21 km/i);
  assert.match(paired,/Zeit 1:21:24/i);
  assert.match(paired,/Durchschn\. Tempo 6:09 \/km/i);
  assert.match(paired,/Durchschn\. HF 157 bpm/i);
  assert.match(paired,/Höhengewinn 79 m/i);
  assert.match(paired,/Schrittfrequenz 164 SPM/i);
});

test("spatial OCR separates nearby labels that share one broad row cell", () => {
  const word=(text,x0,y0,x1,y1)=>({text,bbox:{x0,y0,x1,y1}});
  const words=[
    word("13.21",8,10,44,20),word("km",46,10,60,20),
    word("158",100,10,124,20),word("bpm",126,10,149,20),
    word("Distance",5,30,45,40),word("Heart",49,30,70,40),word("Rate",73,30,92,40),
  ];
  const paired=groupOcrWordsIntoMetricLines(words);
  assert.match(paired,/Distance 13\.21 km/i);
  assert.match(paired,/Heart Rate 158 bpm/i);
});

test("inconsistent OCR distance and independently read duration/pace stay uncertain", () => {
  const report=parseActivityScreenshotDetailed("Running Distance 3.21 km Total Time 1:21:24 Average Pace 6:10/km");
  assert.equal(report.draft.durationSeconds,4884);
  assert.equal(report.draft.durationKind,"total");
  assert.equal(report.draft.pace,"6:10 min/km");
  assert.equal(report.draft.distance,"3.21");
  assert.ok(report.draft.uncertain.includes("distance"));
  assert.ok(report.warnings.some((warning)=>/distance, duration and pace disagree/i.test(warning)));
});

test("calorie candidates stay attached to kcal units after metric line normalization", () => {
  const parsed=parseActivityScreenshotDetailed("Running Active Calories 498 kcal Total Calories 569 kcal Average Heart Rate 158 bpm");
  assert.equal(parsed.draft.heartRate,"158");
  assert.equal(parsed.draft.activeCalories,"498");
  assert.equal(parsed.draft.totalCalories,"569");
  const sameLine = parseActivityScreenshotDetailed("Running Calories 964 kcal Average Heart Rate 158 bpm");
  assert.equal(sameLine.draft.calories,"964");
  assert.equal(sameLine.draft.heartRate,"158");
});

test("does not assign a single calorie basis when both active and total calories are present", () => {
  const parsed = parseActivityScreenshotDetailed(
    "Apple Fitness Running Active Calories 498 kcal Total Calories 569 kcal Average Heart Rate 152 bpm",
  );
  assert.equal(parsed.draft.activeCalories, "498");
  assert.equal(parsed.draft.totalCalories, "569");
  assert.equal(parsed.draft.calories, "498");
  assert.equal(parsed.draft.caloriesBasis, undefined);
});

test("label-anchored OCR crops retain their metric context without leaking neighboring fields", () => {
  const app="Apple Fitness / Health";
  const duration=parseActivityScreenshotDetailed(labelTargetedMetricText("duration","Trainingszeit",app,"0:39:45"));
  assert.equal(duration.draft.durationSeconds,2385);
  assert.equal(duration.draft.durationKind,"training");
  const active=parseActivityScreenshotDetailed(labelTargetedMetricText("calories","Aktivitätskalorien",app,"498 kcal"));
  assert.equal(active.draft.activeCalories,"498");
  assert.equal(active.draft.totalCalories,"");
  const total=parseActivityScreenshotDetailed(labelTargetedMetricText("calories","Gesamtkalorien",app,"569 kcal"));
  assert.equal(total.draft.totalCalories,"569");
  assert.equal(total.draft.activeCalories,"");
});

test("wide label geometry uses its horizontal span and refuses equally plausible values", () => {
  const word=(text,x0,y0,x1,y1)=>({text,bbox:{x0,y0,x1,y1}});
  const selected=groupOcrWordsIntoMetricLines([
    word("Distance",50,30,180,40),
    word("13.21",48,10,78,20),word("km",80,10,94,20),
    word("158",200,10,225,20),word("bpm",228,10,250,20),
  ]);
  assert.match(selected,/Distance 13\.21 km/i);
  assert.doesNotMatch(selected,/Distance 158 bpm/i);

  const ambiguous=groupOcrWordsIntoMetricLines([
    word("Distance",40,30,210,40),
    word("13.21",60,10,90,20),word("km",92,10,104,20),
    word("8.42",145,10,175,20),word("km",177,10,189,20),
  ]);
  assert.doesNotMatch(ambiguous,/Distance\s+\d/i);
});

test("parses unitized metrics when OCR lays labels and values on separate rows", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Running", "Distance", "13.21 km",
    "Total time", "1:21:24",
    "Average heart rate", "158 bpm",
    "Calories", "964 kcal",
    "Elevation gain", "79 m",
    "Average cadence", "164 SPM",
  ].join("\n"));
  assert.equal(parsed.draft.distance, "13.21");
  assert.equal(parsed.draft.durationSeconds, 4884);
  assert.equal(parsed.draft.durationKind, "total");
  assert.equal(parsed.draft.heartRate, "158");
  assert.equal(parsed.draft.calories, "964");
  assert.equal(parsed.draft.elevation, "79");
  assert.equal(parsed.draft.cadence, "164");
  assert.equal(parsed.draft.cadenceUnit, "steps/min");
  assert.ok(parsed.draft.durationSeconds > 0);});

test("does not recover ambiguous or unitless values from separated OCR lines", () => {
  const ambiguous = parseActivityScreenshotDetailed("Running 13.21 km 8.42 km");
  assert.equal(ambiguous.draft.distance, "");
  const unitless = parseActivityScreenshotDetailed("Running\nAverage heart rate\nUnrelated section\n158");
  assert.equal(unitless.draft.heartRate, "");
  const implausible = parseActivityScreenshotDetailed("Running\nAverage heart rate\n260 bpm");
  assert.equal(implausible.draft.heartRate, "");
});

test("explicit kcal token can replace a calorie candidate incorrectly sourced from heart rate", () => {
  const report = parseActivityScreenshotDetailed("Running Calories 158 bpm\nAverage heart rate 158 bpm\n964 kcal");
  assert.equal(report.draft.calories, "964");
  assert.equal(report.draft.heartRate, "158");
});



test("labeled metric fallback stays within adjacent OCR lines instead of borrowing distant values", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Running",
    "Elevation gain",
    "Unrelated summary",
    "79 m",
  ].join("\n"));
  assert.equal(parsed.draft.elevation, "");
});

test("labeled metric fallback recovers a nearby explicit elevation value", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Running",
    "Elevation gain",
    "79 m",
  ].join("\n"));
  assert.equal(parsed.draft.elevation, "79");
  assert.ok((parsed.fieldConfidence.elevation ?? 0) >= 60);
});

test("Apple Fitness active and total calories remain distinct when values are on adjacent rows", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Apple Fitness Running",
    "Aktivitätskilokalorien",
    "498 kcal",
    "Gesamtkilokalorien",
    "569 kcal",
  ].join("\n"));
  assert.equal(parsed.draft.activeCalories, "498");
  assert.equal(parsed.draft.totalCalories, "569");
  assert.equal(parsed.draft.calories, "498");
  assert.equal(parsed.draft.caloriesBasis, undefined);
});

test("recovers one labeled duration token when flat OCR order separates its row from the label", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Running",
    "1:21:24",
    "Activity summary",
    "Total time",
  ].join("\n"));
  assert.equal(parsed.draft.durationSeconds, 4884);
  assert.equal(parsed.draft.durationKind, "total");
  assert.ok(parsed.draft.uncertain.includes("duration"));
});

test("does not choose among multiple separated duration tokens", () => {
  const parsed = parseActivityScreenshotDetailed([
    "Running",
    "1:21:24",
    "Activity summary",
    "1:18:00",
    "Other metrics",
    "Session details",
    "Total time",
  ].join("\n"));
  assert.equal(parsed.draft.durationSeconds, undefined);
});

test("splits phrase-level OCR boxes before geometric label/value matching", () => {
  const word=(text,x0,y0,x1,y1)=>({text,bbox:{x0,y0,x1,y1}});
  const paired=groupOcrWordsIntoMetricLines([
    word("Distance Duration Average Pace",0,40,320,50),
    word("13.21 km",5,10,88,20),
    word("1:21:24",110,10,165,20),
    word("6:10 /km",235,10,300,20),
  ]);
  assert.ok(paired.includes("Distance 13.21 km"));
  assert.match(paired,/Duration 1:21:24/i);
  assert.match(paired,/Average Pace 6:10 \/km/i);
});

test("step-rate labels never populate the total steps field", () => {
  const parsed = parseActivityScreenshotDetailed("Running Average cadence 164 steps/min");
  assert.equal(parsed.draft.cadence, "164");
  assert.equal(parsed.draft.cadenceUnit, "steps/min");
  assert.equal(parsed.draft.steps, "");
  const rateLabel = parseActivityScreenshotDetailed("Running Step rate 164 spm");
  assert.equal(rateLabel.draft.cadence, "164");
  assert.equal(rateLabel.draft.steps, "");
});


test("spatial OCR narrows a clearly over-wide metric-label box before assigning adjacent-column values", () => {
  const word=(text,x0,y0,x1,y1)=>({text,bbox:{x0,y0,x1,y1}});
  const words=[
    word("Aktivitätskilokalorien",10,20,350,30),
    word("498",12,10,38,20),word("kcal",40,10,64,20),
    word("Gesamtkilokalorien",10,100,350,110),
    word("569",12,70,38,80),word("kcal",40,70,64,80),
    word("Höhenmeter",230,100,300,110),
    word("59",232,70,250,80),word("m",252,70,260,80),
  ];
  const grouped=groupOcrWordsIntoMetricLines(words);
  assert.match(grouped,/Aktivitätskilokalorien 498 kcal/i);
  assert.match(grouped,/Gesamtkilokalorien 569 kcal/i);
  assert.match(grouped,/Höhenmeter 59 m/i);
  const parsed=parseActivityScreenshotDetailed(grouped);
  assert.equal(parsed.draft.activeCalories,"498");
  assert.equal(parsed.draft.totalCalories,"569");
  assert.equal(parsed.draft.elevation,"59");
  assert.equal(parsed.draft.caloriesBasis,undefined);
});
