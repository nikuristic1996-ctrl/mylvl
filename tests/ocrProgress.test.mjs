import assert from "node:assert/strict";
import test from "node:test";
import { monotonicPercent, ocrProgressDisplay } from "../src/features/import/ocrProgress.ts";

test("only the recognition passes drive a determinate OCR progress bar", () => {
  assert.deepEqual(ocrProgressDisplay("Recognizing screenshot (1/3)", 0.2), { mode: "determinate", percent: 20 });
  assert.deepEqual(ocrProgressDisplay("Recognizing screenshot (3/3)", 1.4), { mode: "determinate", percent: 100 });
  for (const phase of ["Preparing screenshot", "Loading OCR engine", "Starting OCR worker", "loading language traineddata", "Matching labels and values", ""]) {
    assert.deepEqual(ocrProgressDisplay(phase, 0.5), { mode: "indeterminate" }, phase);
  }
  assert.deepEqual(ocrProgressDisplay("Recognizing screenshot (1/3)", Number.NaN), { mode: "indeterminate" });
});

test("the displayed percentage never moves backwards within one run", () => {
  let percent = null;
  for (const [phase, progress] of [["Loading OCR engine", 0.9], ["Recognizing screenshot (1/3)", 0.1], ["Recognizing screenshot (1/3)", 0.3], ["Recognizing screenshot (1/3)", 0.25], ["Matching labels and values", 1]]) {
    percent = monotonicPercent(percent, ocrProgressDisplay(phase, progress));
  }
  assert.equal(percent, 30);
  assert.equal(monotonicPercent(null, { mode: "indeterminate" }), null);
});
