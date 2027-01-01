import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeFiles,details } from "../src/features/import/screenshotBundle.ts";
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
