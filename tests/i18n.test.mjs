import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PEKI_CLAIMS } from "../shared/domain/peki/pekiKnowledge.ts";
import { formatLocaleDate, formatLocaleNumber, getActiveLocale, localizeOcrMessage, readSavedLocale, saveLocale, setActiveLocale, t, tSafe, tFormat } from "../src/i18n/i18n.ts";
import { catalogs, deCH, en, installAllCatalogs } from "../src/i18n/catalogs.ts";
import { localizePekiWorkoutText, localizePekiEngineText, pekiCopy } from "../src/i18n/pekiCopy.ts";

// The app loads the active catalog before rendering; these tests switch languages synchronously.
installAllCatalogs();

// Every React component file under src/ (Phase 7.2b: discovered instead of listed, so new pages and
// components are covered automatically). The pre-7.2b list of 12 files is asserted to stay included.
function uiSourceFiles() {
  const dir = fileURLToPath(new URL("../src/", import.meta.url));
  const files = readdirSync(dir, { recursive: true }).map(String).map((file) => file.split("\\").join("/")).filter((file) => file.endsWith(".tsx")).sort();
  for (const name of ["App.tsx", "GarminSettingsCard.tsx", "ExerciseCamera.tsx", "NoseCounter.tsx", "PekiPage.tsx", "PekiTrainingAnalysis.tsx", "PekiTrainingPaces.tsx", "PekiMethodology.tsx", "PekiBenchmarkForm.tsx", "PekiRaceForecastPanel.tsx", "PekiAdaptivePreview.tsx", "PekiServerSimulation.tsx"]) {
    assert.ok(files.some((file) => file === name || file.endsWith("/" + name)), `UI file ${name} is checked`);
  }
  return files;
}

test("German and English catalogs have identical keys and non-empty labels", () => {
  assert.deepEqual(Object.keys(catalogs["de-CH"]).sort(), Object.keys(catalogs.en).sort());
  assert.ok(Object.values(deCH).every((value) => typeof value === "string" && value.trim().length > 0));
  assert.ok(Object.values(en).every((value) => typeof value === "string" && value.trim().length > 0));
});

test("every scientific PEKI statement and limitation has central de-CH and English translations", () => {
  assert.equal(PEKI_CLAIMS.length, 17);
  for (const claim of PEKI_CLAIMS) {
    assert.ok(Object.hasOwn(deCH, claim.statement), `Missing German claim translation: ${claim.id}`);
    assert.ok(Object.hasOwn(en, claim.statement), `Missing English claim translation: ${claim.id}`);
    assert.ok(Object.hasOwn(deCH, claim.boundary), `Missing German boundary translation: ${claim.id}`);
    assert.ok(Object.hasOwn(en, claim.boundary), `Missing English boundary translation: ${claim.id}`);
  }
});

test("locale defaults to Swiss German and ignores browser language", () => {
  assert.equal(readSavedLocale({ getItem: () => null }), "de-CH");
  assert.equal(readSavedLocale({ getItem: () => "fr-FR" }), "de-CH");
  assert.equal(readSavedLocale({ getItem: () => "en" }), "en");
});

test("locale preference persists on device and switches without reload", () => {
  let stored = "";
  const storage = { getItem: () => stored || null, setItem: (_key, value) => { stored = value; } };
  saveLocale("en", storage);
  assert.equal(readSavedLocale(storage), "en");
  setActiveLocale("de-CH");
  assert.equal(getActiveLocale(), "de-CH");
  setActiveLocale("en");
  assert.equal(getActiveLocale(), "en");
});

test("number and date formatters are locale-aware and keep Europe/Zurich", () => {
  setActiveLocale("de-CH");
  assert.match(formatLocaleNumber(1234.5), /1['’]234\.5/);
  const german = formatLocaleDate("2026-12-01T00:30:00Z", { dateStyle: "short" });
  setActiveLocale("en");
  const english = formatLocaleDate("2026-12-01T00:30:00Z", { dateStyle: "short" });
  assert.notEqual(german, english);
  assert.equal(formatLocaleDate("2026-12-01T00:30:00Z", { weekday: "long" }), "Tuesday");
  setActiveLocale("de-CH");
});


test("central labels switch between Swiss German and English", () => {
  setActiveLocale("de-CH");
  assert.equal(t("Settings"), "Einstellungen");
  assert.equal(t("Language"), "Sprache");
  setActiveLocale("en");
  assert.equal(t("Settings"), "Settings");
  assert.equal(t("Language"), "Language");
  setActiveLocale("de-CH");
});


test("OCR warnings are localized while raw OCR recognition remains separate", () => {
  setActiveLocale("de-CH");
  assert.match(localizeOcrMessage("Distance was not reliably recognized; enter it manually."), /Distanz/);
  assert.match(localizeOcrMessage("The screenshot date had no year; the current year (2026) was applied. Verify the date."), /2026/);
  assert.match(localizeOcrMessage("Tesseract worker failed"), /OCR/);
  assert.match(localizeOcrMessage("Activity date was not reliably recognized; enter it manually."), /Aktivitätsdatum/);
  assert.match(t("Partial extraction — review the fields below. Missing values have not been filled in."), /Teilweise/);
  assert.match(t("Extraction successful. Review every field before confirming."), /prüf/i);
  setActiveLocale("en");
  assert.equal(localizeOcrMessage("Distance was not reliably recognized; enter it manually."), "Distance was not reliably recognized; enter it manually.");
  assert.equal(localizeOcrMessage("Activity date was not reliably recognized; enter it manually."), "Activity date was not reliably recognized; enter it manually.");
  assert.match(t("Partial extraction — review the fields below. Missing values have not been filled in."), /Partial extraction/);
  setActiveLocale("de-CH");
});


test("PEKI analysis labels are translated in both locales", () => {
  const keys = [
    "TRAINING ANALYSIS", "Recorded training overview", "Trusted runs", "Observed trends", "Calculated weekly running distance", "Calculated pace from distance and duration",
    "Weekly distance totals are calculated sums. Pace trends are calculated from saved duration and distance; heart-rate summaries use only complete Garmin measurements.",
    "Plan and feedback check-in", "Method, uncertainty and linked evidence",
    "Weekly volume trend data quality: {quality}", "{count} runs",
    "TRAINING PACE ZONES", "Individual training paces", "Estimated pace guidance", "Effort-based guidance",
    "Pace effort recovery", "Pace basis recovery fallback", "Pace effort easy", "Pace basis effort only",
    "Pace effort long", "Pace basis long", "Pace effort steady", "Pace basis steady fallback",
    "Pace effort tempo", "Pace basis threshold fallback", "Pace effort interval", "Pace basis interval fallback",
    "Pace effort race", "Pace basis race fallback", "Pace basis estimated benchmark", "Pace basis long estimate",
    "Pace basis marathon reference", "Pace basis tempo estimate", "Pace basis interval estimate",
    "Pace basis race goal reference", "Pace basis ambitious goal", "Recent running history: {count} confirmed runs across {weeks} weeks",
    "Other sport sessions in the last 14 days: {count}", "No individual lactate threshold or heart-rate zone is inferred. Missing sleep, HRV, resting heart rate or wearable VO₂max is not treated as a negative finding.",
    "Pace quality estimated", "Pace quality context only", "Training zone recovery", "Training zone easy", "Training zone long", "Training zone steady", "Training zone tempo", "Training zone intervals", "Training zone race", "min/km",
    "No pace target available.", "Sample-based model; use as a guide, not a guarantee.",
    "Estimated VDOT model score; not measured VO₂max.", "Pace bands are estimates; effort and conditions still matter.",
    "Other sport load is not converted to running load.", "Goal is faster than current performance.",
    "Goal distance does not match the performance result.", "Race or test result missing", "Performance date required",
    "Performance result is too old", "Performance result is invalid or implausible", "Recent running history is insufficient",
    "Recorded and reported training volume conflict", "Recent pain or high fatigue was reported", "Performance result is self-reported; review its accuracy.",
    "VDOT training-pace evaluation (2018)", "Performance result date", "Recent running history",
    "Recent weekly running distance", "Other sport sessions in the last 14 days", "Basis",
    "Pace basis recovery fallback", "Pace basis steady fallback"
  ];
  for (const key of keys) {
    assert.ok(Object.hasOwn(deCH, key), `Missing German PEKI analysis translation: ${key}`);
    assert.ok(Object.hasOwn(en, key), `Missing English PEKI analysis translation: ${key}`);
  }
  setActiveLocale("de-CH");
  assert.equal(t("TRAINING ANALYSIS"), "TRAININGSANALYSE");
  setActiveLocale("en");
  assert.equal(t("TRAINING ANALYSIS"), "TRAINING ANALYSIS");
  setActiveLocale("de-CH");
});

test("PEKI dictionaries and literal UI keys stay complete across both locales", () => {
  assert.deepEqual(Object.keys(pekiCopy.de).sort(), Object.keys(pekiCopy.en).sort());
  assert.deepEqual(Object.keys(pekiCopy.de.phase).sort(), Object.keys(pekiCopy.en.phase).sort());
  for (const file of uiSourceFiles()) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    for (const [, key] of source.matchAll(/\bt(?:Format)?\("([^"]+)"\)/g)) {
      assert.ok(Object.hasOwn(deCH, key), `${file} uses missing de-CH key: ${key}`);
      assert.ok(Object.hasOwn(en, key), `${file} uses missing English key: ${key}`);
    }
  }
  const placeholders = (value) => [...value.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)].map((match) => match[1]).sort();
  for (const key of Object.keys(deCH)) {
    assert.deepEqual(placeholders(deCH[key]), placeholders(en[key]), `Placeholder parity failed for ${key}`);
  }
});


test("dynamic activity labels fall back safely and follow the active language", () => {
  setActiveLocale("de-CH");
  assert.equal(tSafe("running"), "Laufen");
  assert.equal(tSafe("Bronze"), "Bronze");
  assert.ok(tSafe("future_provider_activity").length > 0);
  setActiveLocale("en");
  assert.equal(tSafe("running"), "Running");
  assert.equal(tSafe("Bronze"), "Bronze");
  setActiveLocale("de-CH");
});

test("structured messages interpolate values and preserve missing placeholders", () => {
  setActiveLocale("de-CH");
  assert.equal(tFormat("{count} push-ups counted", { count: 6 }), "6 Liegestütze gezählt");
  assert.equal(tFormat("Camera runtime: {status}", { status: tSafe("Ready") }), "Kamera-Laufzeit: Bereit");
  assert.match(tFormat("Processed {count} Garmin activity summaries. EXP awarded: {xp}.", { count: "12", xp: "0" }), /12/);
  setActiveLocale("en");
  assert.equal(tFormat("{count} push-ups counted", { count: 6 }), "6 push-ups counted");
  setActiveLocale("de-CH");
});

test("visible JSX text and accessible labels use the shared catalog", async () => {
  const ts = await import("typescript");
  const files = uiSourceFiles();
  const approved = new Set(["MYLVL", "PEKI", "GARMIN", "Garmin", "Strava", "Runna", "OCR", "EXP", "XP", "km", "m", "min", "s", "bpm", "kcal", "UTC", "PNG", "JPG", "JPEG", "WEBP", "Google", "Supabase", "MediaPipe Pose Landmarker Lite", "G", "mylvl", "VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "steps/min"]);
  const violations = [];
  for (const file of files) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node) => {
      if (ts.isJsxText(node)) {
        const text = node.getText(ast).replace(/\s+/g, " ").trim();
        if (/[A-Za-zÄÖÜäöü]{3}/.test(text) && !approved.has(text)) {
          violations.push(`${file}: raw JSX text "${text}"`);
        }
      }
      if (ts.isJsxAttribute(node) && ["aria-label", "alt", "title", "placeholder"].includes(node.name.getText(ast))) {
        const value = node.initializer;
        if (value && ts.isStringLiteral(value) && /[A-Za-zÄÖÜäöü]{3}/.test(value.text) && !approved.has(value.text)) {
          violations.push(`${file}: raw ${node.name.getText(ast)} "${value.text}"`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
  }
  assert.deepEqual(violations, [], `Visible JSX strings should use t()/tFormat(); document stable brand/unit exceptions in this allowlist.\\n${violations.join("\\n")}`);
});


test("cold-start PEKI onboarding labels are complete in German and English", () => {
  for (const locale of ["de", "en"]) {
    for (const key of ["benchmarks", "benchmarkHint", "halfMarathon", "marathon", "resultKind", "bestTime", "trainingTest", "selfReported", "easyPace", "easyPaceDate", "selfReportLimits", "selfReportedPace", "paceContextOnly", "otherSports", "otherSportName", "timeBasedPlan", "timeBasedSessions", "timeBasedSession", "unknown"]) {
      assert.equal(typeof pekiCopy[locale][key], "string", `Missing ${locale} PEKI copy: ${key}`);
      assert.ok(pekiCopy[locale][key].trim());
    }
  }
  for (const key of ["Height for step estimates (cm, optional)", "Weight (kg, optional)", "Date of birth (optional)", "Profile body details are optional context only; they do not predict performance or injury risk."]) {
    assert.ok(catalogs["de-CH"][key]);
    assert.ok(catalogs.en[key]);
  }
});

test("time-based PEKI workout and warning text localize without fallback labels", () => {
  assert.equal(localizePekiWorkoutText("Easy run-walk", "de"), "Lockerer Lauf-Geh-Einstieg");
  assert.ok(localizePekiWorkoutText("Alternate 1 minute of easy running with 2 minutes of walking. Repeat only while comfortable; walk or stop if needed.", "de").includes("gehen"));
  assert.ok(localizePekiEngineText("No reliable current running base was supplied. This plan uses short, time-based run-walk sessions and no numerical pace zones.", "de").includes("zeitbasiert"));
});
