import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { formatDurationClock, formatMeasure, setActiveLocale } from "../src/i18n/i18n.ts";
import { readAppSource } from "./support/appSource.mjs";

test("activity durations stored in minutes are shown as HH:MM:SS", () => {
  assert.equal(formatDurationClock(43.633333), "00:43:38");
  assert.equal(formatDurationClock(72.083333), "01:12:05");
  assert.equal(formatDurationClock(120), "02:00:00");
  assert.equal(formatDurationClock(0.5), "00:00:30");
  assert.equal(formatDurationClock(59.999), "01:00:00", "rounding to the second carries into the minute and hour");
  assert.equal(formatDurationClock(1440), "24:00:00");
  for (const empty of [0, -3, null, undefined, Number.NaN]) assert.equal(formatDurationClock(empty), "—");
  assert.equal(formatDurationClock(0, "00:00:00"), "00:00:00");
});

test("measurements show at most two decimals without trailing zeros", () => {
  for (const locale of ["de-CH", "en"]) {
    setActiveLocale(locale);
    const sep = locale === "de-CH" ? new Intl.NumberFormat("de-CH").format(1.5)[1] : ".";
    assert.equal(formatMeasure(160.3125), `160${sep}31`);
    assert.equal(formatMeasure(6.1348), `6${sep}13`);
    assert.equal(formatMeasure(456.0), "456");
    assert.equal(formatMeasure(6.1), `6${sep}1`);
    assert.equal(formatMeasure(8.405), new Intl.NumberFormat(locale === "de-CH" ? "de-CH" : "en-GB", { maximumFractionDigits: 2 }).format(8.405));
    assert.equal(formatMeasure(null), "—");
    assert.equal(formatMeasure(undefined), "—");
    assert.equal(formatMeasure(Number.NaN, "8,40"), "8,40", "an unparsable OCR value is shown as typed");
  }
  setActiveLocale("de-CH");
});

test("activity cards and Garmin details no longer print raw minutes or unrounded metrics", () => {
  const app = readAppSource();
  assert.ok(!/formatLocaleNumber\(item\.duration\)/.test(app));
  assert.ok(!/formatLocaleNumber\(activity\.duration\)/.test(app));
  assert.ok(!/averageCadenceStepsPerMinute \?\? "—"/.test(app));
  // Since Phase 9.4b the Garmin times (timer, moving, elapsed) are bars in the detail dialog; their values still
  // go through formatActivitySeconds (h:mm:ss / m:ss), never raw seconds.
  assert.ok(/value: details\?\.timerDurationSeconds[\s\S]{0,8000}<Bars title=\{t\("Recorded times"\)\} rows=\{durations\} format=\{\(value\) => formatActivitySeconds\(value\)\}/.test(app), "Garmin timer detail keeps its existing format");
});
