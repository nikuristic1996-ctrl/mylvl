import assert from "node:assert/strict";
import test from "node:test";
import { fingerprintScreenshot, parseActivityScreenshot } from "../src/features/import/screenshotOcr.ts";
import { confirmedImportMetrics } from "../src/features/import/confirmedImportMetrics.ts";
import { provenance, locked } from "../src/features/import/evidenceReview.ts";

test("file identity survives rename, metadata edits and reload, not byte changes", async () => {
  const file = new File(["fixture"], "run.png");
  const key = await fingerprintScreenshot(file, "user", "12:00");
  assert.equal(key, await fingerprintScreenshot(new File([file], "rename.png"),"user","different"));
  assert.notEqual(key, await fingerprintScreenshot(new File(["other"], "run.png")));
});

for (const app of ["Garmin", "Strava", "Runna", "Apple Fitness"]) {
  for (const labels of [["Aktivkalorien","Ruhekalorien","Gesamtkalorien"],["Active Calories","Resting Calories","Total Calories"]]) {
    test(app+" labelled text "+labels[0], () => {
      const raw = [app,...labels.map((label,i) => label+" "+[400,62,462][i])].join("\n");
      const draft = parseActivityScreenshot(raw);
      const m = confirmedImportMetrics(draft);
      assert.deepEqual([m.activeCalories,m.restingCalories,m.calories],[400,62,462]);
      assert.equal(confirmedImportMetrics(parseActivityScreenshot(labels[2]+" 462")).activeCalories,undefined);
    });
  }
}
test("detected, missing, estimated and corrected fields", () => {
  const draft = {...parseActivityScreenshot(""),duration:"46",durationSeconds:2750,uncertain:["duration"]};
  assert.equal(confirmedImportMetrics(draft).duration,45.83);
  assert.equal(provenance(draft,draft,"duration"),"uncertain");
  assert.equal(locked(provenance(draft,draft,"duration"),false),true);
  assert.equal(locked("recognized",false),true);
  assert.equal(locked("missing",false),false);
  assert.equal(locked("calculated",true),true);
  assert.equal(provenance(draft,{...draft,duration:"40"},"duration"),"corrected");
  assert.equal(provenance(draft,{...draft,distance:"5"},"distance"),"manual");
});
