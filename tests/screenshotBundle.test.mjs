import { test } from "node:test";
import assert from "node:assert/strict";
import { activityFromDatabaseRow } from "../shared/domain/activity/activityRow.ts";
import { selectPekiRuns, selectPlanningRuns, trainingOnly } from "../shared/domain/peki/pekiRunEligibility.ts";
import { analyzeFiles,combine,details,fitNotes } from "../src/features/import/screenshotBundle.ts";
import { parseActivityScreenshotDetailed } from "../src/features/import/screenshotOcr.ts";
const image = text => new File([text],text || "empty.png");
async function read(file) {
  if (file.name==="broken") throw Error("decode");
  const rawText = await file.text();
  const report = parseActivityScreenshotDetailed(rawText);
  return {rawText,report,draft:report.draft,confidence:90};
}
const analyze = (texts,ocr=read) => analyzeFiles(texts.map(image),()=>{},new AbortController().signal,ocr);
test("simulated reads: serial OCR, 1–5, stable ordering, partial failure and exact repeats",async()=>{
  let active=0;
  const texts=["Running\nDistance 6.1 km","Total Calories 462","Active Calories 400","km 1 07:30","Zone 2 10:00"];
  for(let n=1;n<=5;n++){
    const subset=texts.slice(0,n);
    const a=await analyze(subset,async f=>{assert.equal(++active,1);const result=await read(f);active--;return result;});
    assert.deepEqual(a,await analyze(subset.reverse()));
    assert.equal(a.hashes.length,n);
  }
  const b=await analyze([...texts.slice(0,3),"broken",texts[0]]);
  assert.equal(b.skipped.length,1); assert.equal(b.duplicates.length,1);
  assert.equal(b.result.draft.activeCalories,"400");
  assert.equal(b.result.draft.totalCalories,"462");
  assert.equal(b.result.draft.distance,"6.1");
  await assert.rejects(analyze([...texts,"six"]));
});
test("different sessions and contradictory splits must be resolved",async()=>{
  const b=await analyze(["Running\nDistance 6.1 km\nkm 1 07:30","Cycling\nDistance 21 km\nkm 1 04:30"]);
  for(const key of ["type","distance","km 1"]) assert.ok(b.conflicts.some(c=>c.field===key),key);
});
test("chart ticks are not samples, explicit rows deduplicated",()=>{
  assert.equal(details("Chart\n140 150 160\n05:00\nPace").size,0);
  assert.equal(details("Graph").size,0);
  assert.equal(details("km 1 07:30\nkm 1 07:30\nZone 3 40%").size,2);
});

test("unreadable graph excluded, labelled pace retained", async()=>{
  const b=await analyze(["Running\nDistance 6.1 km","Pace Chart\nAverage Pace 07:30 /km","{oo"]);
  assert.deepEqual(b.skipped,["{oo"]);
  assert.equal(b.hashes.length,2);
  assert.match(b.result.draft.pace,/7:30/);
});

// Rows as Tesseract read them from rebuilt app screens (tests/ocr-real), synthetic session.
const rowsOf = (text) => [...details(text)].map(([key, values]) => key + " " + [...values].join(" | "));
test("split tables of Garmin, Apple Fitness and Strava give labelled rows, laps of another length stay laps", () => {
  assert.deepEqual(rowsOf("Runden\nRunde Zeit Distanz @ Pace @ HF\n1 5:31 1,00 5:31 138\n2 528 1,00 5:28 145\n3 1:12 0,40 3:00 171"),
    ["km 1 5:31 138 bpm", "km 2 5:28 145 bpm", "Lap 3 0.40 km 3:00 171 bpm"]);
  assert.deepEqual(rowsOf("Splits\nZeit Pace Herzfrequenz\n1 05:31 5'31\"/KM 138BPM\n2 05:28 5'28\"/KM 1458PM"), ["km 1 5:31 138 bpm", "km 2 5:28 145 bpm"]);
  assert.deepEqual(rowsOf("Splits\nTime Pace Heart Rate\n1 08:41 8'41\"/MI 138BPM\n2 08:39 8'39\"/MI 145BPM"), ["mi 1 8:41 138 bpm", "mi 2 8:39 145 bpm"]);
  assert.deepEqual(rowsOf("Splits\nKm Tempo Hohe HF\n1 5:31 4 138\n2 5:28 6 145"), ["km 1 5:31 138 bpm", "km 2 5:28 145 bpm"]);
  assert.deepEqual(rowsOf("Kalender\n1 Montag\n2 Dienstag"), []);
});
test("heart rate zones and the labelled range are read, pace zones and axis numbers are not", () => {
  assert.deepEqual(rowsOf("Zeit in Herzfrequenz-Zonen\nZone 4 160 - 170 bpm 15:10 28%\nZone 1 < 135 bpm 1:12 2%"), ["Zone 4 15:10", "Zone 1 1:12"]);
  assert.deepEqual(rowsOf("Heart Rate Zones\nZ3 Tempo 47% 25:13 148-159\nZ1 Recovery 2% 1:12 < 135"), ["Zone 3 25:13", "Zone 1 1:12"]);
  assert.deepEqual(rowsOf("Zone 2 10:31 136-147BPM"), ["Zone 2 10:31"]);
  assert.deepEqual(rowsOf("Pace Zones\nZ3 Tempo 47% 25:13"), []);
  assert.deepEqual(rowsOf("Herzfrequenz\nBEREICH\n98-171 Schlage/min\n180\n140\n100\n13:20 13:40"), ["HR range 98-171 bpm"]);
});
const draftOf = (patch) => ({ type: "Other", date: "", time: "", duration: "", distance: "", pace: "", heartRate: "", calories: "", elevation: "", steps: "", sourceApp: "Unknown", notes: "", uncertain: [], ...patch });
const merge = (patches) => combine(patches.map((patch, i) => ({ digest: String(i), read: { rawText: "", confidence: 90, draft: draftOf(patch), report: { draft: draftOf(patch), fieldSources: {}, fieldConfidence: {}, warnings: [] } } })));
test("rounding and elapsed time are no contradiction, a real difference is", () => {
  const same = merge([{ duration: "54", durationSeconds: 3240, distance: "10", pace: "5:24" }, { duration: "54", durationSeconds: 3246, durationKind: "total", distance: "10.02", pace: "5:24 min/km" },
    { duration: "56", durationSeconds: 3340, durationKind: "elapsed" }]);
  assert.deepEqual(same.conflicts, []);
  assert.deepEqual([same.result.draft.durationSeconds, same.result.draft.distance, same.result.draft.pace], [3246, "10.02", "5:24 min/km"]);
  const other = merge([{ duration: "54", durationSeconds: 3246, distance: "10.02" }, { duration: "50", durationSeconds: 3000, distance: "9.4" }]);
  assert.deepEqual(other.conflicts.map((c) => c.field), ["duration", "distance"]);
});
test("a plain calorie figure survives the merge unless another image names its basis", () => {
  assert.deepEqual([merge([{ calories: "742", caloriesBasis: "unspecified" }, { heartRate: "152" }]).result.draft].map((d) => [d.calories, d.caloriesBasis]), [["742", "unspecified"]]);
  assert.equal(merge([{ calories: "742", caloriesBasis: "unspecified" }, { totalCalories: "742" }]).result.draft.calories, "");
});
test("one image keeps the reading of the single import, also with tab names like Runden and Diagramme", async () => {
  const text = "Laufen\n30. Dez. 2026 13:20\nRunden Diagramme\nDistanz 10,02 km\nPace 5:24 /km\nHerzfrequenz 152 bpm";
  assert.deepEqual((await analyze([text])).result.draft, parseActivityScreenshotDetailed(text).draft);
});
test("a marathon keeps maximum heart rate, own notes and zones; split rows are never cut in the middle", () => {
  const splits = Array.from({ length: 42 }, (_, i) => `km ${i + 1} 5:3${i % 10} 15${i % 10} bpm`);
  const notes = fitNotes(["Screenshot source: Garmin", "", "Max HR 171 bpm", "windig"], [...splits, "Zone 1 1:12", "Zone 2 10:31"]);
  assert.ok(notes.length <= 500);
  assert.ok(notes.startsWith("Screenshot source: Garmin · Max HR 171 bpm · windig · Zone 1 1:12 · Zone 2 10:31 · km 1 5:30 150 bpm · km 2 "));
  assert.ok(splits.includes(notes.split(" · ").at(-1)));
});
test("a confirmed merged run counts once in the Coach Peki load, proves nothing and stays linked by its id", () => {
  const row = { id: "11111111-1111-4111-8111-111111111111", activity_type: "running", activity_date: "2026-12-30T13:20:00Z", duration_minutes: 54.1, distance_km: 10.02, steps: 8789,
    calories: 742, active_calories: 662, notes: "km 1 5:31 138 bpm", source: "screenshot", source_key: "screenshot:v2:" + "a".repeat(64), validation_status: "user_confirmed", metadata: {} };
  const run = activityFromDatabaseRow(row), range = { from: "2026-12-28", to: "2027-01-03" };
  for (const select of [selectPekiRuns, selectPlanningRuns]) assert.deepEqual(select([run, run], range).used.map((a) => (a.activity ?? a).id), [row.id]);
  assert.equal(trainingOnly(run), true);
  assert.deepEqual([run.distance, run.duration, run.calories], [10.02, 54.1, 662]);
});
