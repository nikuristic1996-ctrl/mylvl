import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  activitiesOnZurichDay, activityExpState, activityLinkState, ALL_SOURCES, dayCounts, defaultSelectedDay, filterActivities, matchesActivityFilter, weekDays,
} from "../src/features/activities/activityDays.ts";

// Phase 9.4b: the activities page selects one Zurich calendar day of a Zurich week, combines several activity
// types with the source filter and shows EXP only as booked. Day cases run in Node processes with different TZ.
const MODULE = new URL("../src/features/activities/activityDays.ts", import.meta.url).href;
const ZONES = ["Europe/Zurich", "UTC", "America/Los_Angeles", "Pacific/Auckland", "Asia/Kolkata"];
const item = (id, date, extra = {}) => ({ id, date, xp: 0, duration: 30, type: "Running", source: "manual", ...extra });

// [activities (id, timestamp), Monday, Zurich day, expected ids on that day (newest first), expected counts Mon–Sun]
const DAY_CASES = [
  // Monday 00:30 Zurich (winter) belongs to Monday; Sunday 23:30 Zurich to the previous week.
  [[["mon", "2026-12-13T23:30:00Z"], ["sun", "2026-12-13T22:30:00Z"]], "2026-12-14", "2026-12-14", ["mon"], [1, 0, 0, 0, 0, 0, 0]],
  // Several activities on one day, newest first; Sunday 23:59 Zurich stays on Sunday.
  [[["a", "2026-12-16T06:00:00Z"], ["b", "2026-12-16T17:00:00Z"], ["c", "2026-12-16T11:00:00Z"], ["sun", "2026-12-20T22:59:00Z"]], "2026-12-14", "2026-12-16", ["b", "c", "a"], [0, 0, 3, 0, 0, 0, 1]],
  // Summer time: 23:30 CEST on Sunday is 21:30 UTC.
  [[["sun", "2026-06-14T21:30:00Z"], ["mon", "2026-06-14T22:30:00Z"]], "2026-06-08", "2026-06-14", ["sun"], [0, 0, 0, 0, 0, 0, 1]],
  // Switch to summer time (29.03, 23 hours) and to winter time (25.10, 25 hours).
  [[["early", "2026-03-29T00:30:00Z"], ["late", "2026-03-29T21:45:00Z"]], "2026-03-23", "2026-03-29", ["late", "early"], [0, 0, 0, 0, 0, 0, 2]],
  [[["late", "2026-10-25T22:45:00Z"], ["next", "2026-10-25T23:00:00Z"]], "2026-10-19", "2026-10-25", ["late"], [0, 0, 0, 0, 0, 0, 1]],
  // Year change: 01.01.2027 lies in ISO week 53 of 2026 (Monday 28.12.2026).
  [[["ny", "2026-12-31T23:15:00Z"], ["old", "2026-12-31T22:45:00Z"]], "2026-12-28", "2027-01-01", ["ny"], [0, 0, 0, 1, 1, 0, 0]],
];

function runIn(zone) {
  const script = `
    const m = await import(${JSON.stringify(MODULE)});
    const cases = ${JSON.stringify(DAY_CASES.map(([items, monday, day]) => [items, monday, day]))};
    const rows = cases.map(([items, monday, day]) => {
      const list = items.map(([id, date]) => ({ id, date, xp: 0, duration: 0, type: "Running", source: "manual" }));
      return [m.activitiesOnZurichDay(list, day).map((item) => item.id), m.dayCounts(list, monday), m.weekDays(monday)];
    });
    console.log(JSON.stringify({ offset: new Date("2026-01-15T12:00:00Z").getTimezoneOffset(), rows }));`;
  const result = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", script], { env: { ...process.env, TZ: zone }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test("day selection uses Zurich calendar days in every device time zone (midnight, DST, year change, several per day)", () => {
  const offsets = new Set();
  for (const zone of ZONES) {
    const { offset, rows } = runIn(zone);
    offsets.add(offset);
    DAY_CASES.forEach(([, monday, , ids, counts], index) => {
      assert.deepEqual(rows[index][0], ids, `${zone} case ${index}: activities of the day`);
      assert.deepEqual(rows[index][1], counts, `${zone} case ${index}: markers per day`);
      assert.equal(rows[index][2].length, 7);
      assert.equal(rows[index][2][0], monday);
    });
  }
  assert.ok(offsets.size >= 4, "the child processes really ran in different time zones");
});

test("week days run Monday to Sunday across month and year ends", () => {
  assert.deepEqual(weekDays("2026-12-28"), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  assert.deepEqual(weekDays("2026-03-23").at(-1), "2026-03-29");
});

test("default day: today in the current week, otherwise the latest day with a (matching) activity, otherwise Monday", () => {
  const week = [item("mon", "2026-12-14T08:00:00Z", { type: "Cycling" }), item("wed", "2026-12-16T08:00:00Z"), item("sat", "2026-12-19T08:00:00Z", { type: "Cycling" })];
  assert.equal(defaultSelectedDay("2026-12-14", "2026-12-15", week), "2026-12-15", "today, even without an activity");
  assert.equal(defaultSelectedDay("2026-12-14", "2026-12-24", week), "2026-12-19", "past week: latest day with an activity");
  const runs = filterActivities(week, { types: ["Running"], source: ALL_SOURCES });
  assert.equal(defaultSelectedDay("2026-12-14", "2026-12-24", runs, week), "2026-12-16", "filter first");
  assert.equal(defaultSelectedDay("2026-12-14", "2026-12-24", [], week), "2026-12-19", "no match: latest day with any activity");
  assert.equal(defaultSelectedDay("2026-12-14", "2026-12-24", [], []), "2026-12-14", "empty week: Monday");
});

test("filters: several types at once, source filter and their combination; empty types mean all", () => {
  const list = [
    item("run-garmin", "2026-12-14T08:00:00Z", { source: "provider", sourceOrigins: ["Garmin"] }),
    item("run-linked", "2026-12-14T09:00:00Z", { source: "screenshot", sourceOrigins: ["Screenshot", "Garmin"] }),
    item("ride", "2026-12-14T10:00:00Z", { type: "Cycling" }),
    item("push", "2026-12-14T11:00:00Z", { type: "Push-ups", source: "camera" }),
    item("plank", "2026-12-14T12:00:00Z", { type: "Plank", source: "nose_counter" }),
  ];
  const ids = (filter) => filterActivities(list, filter).map((row) => row.id);
  assert.deepEqual(ids({ types: [], source: ALL_SOURCES }), list.map((row) => row.id));
  assert.deepEqual(ids({ types: ["Running", "Cycling"], source: ALL_SOURCES }), ["run-garmin", "run-linked", "ride"]);
  assert.deepEqual(ids({ types: ["Push-ups", "Plank"], source: ALL_SOURCES }), ["push", "plank"]);
  assert.deepEqual(ids({ types: [], source: "Garmin" }), ["run-garmin", "run-linked"], "linked activities count for both origins");
  assert.deepEqual(ids({ types: [], source: "Screenshot" }), ["run-linked"]);
  assert.deepEqual(ids({ types: [], source: "Camera" }), ["push", "plank"]);
  assert.deepEqual(ids({ types: ["Cycling", "Plank"], source: "Camera" }), ["plank"]);
  assert.deepEqual(ids({ types: ["Cycling"], source: "Garmin" }), []);
  assert.equal(matchesActivityFilter(list[2], { types: ["Cycling"], source: "Manual" }), true);
  // Filtering never changes or invents activities.
  assert.equal(filterActivities(list, { types: [], source: ALL_SOURCES }).length, list.length);
  assert.deepEqual(activitiesOnZurichDay([], "2026-12-14"), []);
  assert.deepEqual(dayCounts([item("bad", "not a date")], "2026-12-14"), [0, 0, 0, 0, 0, 0, 0]);
});

test("EXP state shows only booked EXP: Garmin without booking, linked activity with booking, manual without EXP", () => {
  const garminDetails = (extra = {}) => ({ timerDurationSeconds: 1800, elapsedDurationSeconds: null, movingDurationSeconds: null, paceSecondsPerKm: 300, averageHeartRateBpm: null,
    maximumHeartRateBpm: null, caloriesKcal: null, elevationGainMeters: null, averageCadenceStepsPerMinute: null, dataQuality: "complete", awardStatus: "history_only", awardReason: null,
    possibleDuplicateCount: 0, ...extra });
  const garminOnly = item("garmin-import:g1", "2026-12-14T08:00:00Z", { source: "provider", xp: 0, sourceOrigins: ["Garmin"], providerDetails: garminDetails() });
  assert.deepEqual(activityExpState(garminOnly), { kind: "none", garmin: true, status: "history_only" });
  // Even a stored "awarded" status never turns a Garmin-only row into booked EXP: the booking lives on the linked activity.
  assert.equal(activityExpState({ ...garminOnly, providerDetails: garminDetails({ awardStatus: "awarded" }) }).kind, "none");
  const linked = item("l", "2026-12-14T08:00:00Z", { source: "screenshot", xp: 620, sourceOrigins: ["Screenshot", "Garmin"], providerDetails: garminDetails({ awardStatus: "duplicate_suppressed", linkConfirmed: true, possibleDuplicateCount: 1 }) });
  assert.deepEqual(activityExpState(linked), { kind: "booked", xp: 620, viaLink: true });
  assert.equal(activityLinkState(linked), "linked");
  // A MYLVL activity created by an existing Garmin award (source "provider") shows its booking.
  const awarded = item("a", "2026-12-14T08:00:00Z", { source: "provider", xp: 500, sourceOrigins: ["Garmin"], providerDetails: garminDetails({ awardStatus: "awarded", linkConfirmed: true }) });
  assert.deepEqual(activityExpState(awarded), { kind: "booked", xp: 500, viaLink: false });
  // A materialised Garmin import never shows EXP, even if a value were present.
  assert.equal(activityExpState({ ...garminOnly, xp: 500 }).kind, "none");
  assert.deepEqual(activityExpState(item("m", "2026-12-14T08:00:00Z", { xp: 0 })), { kind: "none", garmin: false, status: null });
  assert.deepEqual(activityExpState(item("c", "2026-12-14T08:00:00Z", { xp: 200, source: "camera" })), { kind: "booked", xp: 200, viaLink: false });
  assert.equal(activityLinkState({ ...garminOnly, providerDetails: garminDetails({ possibleDuplicateCount: 2 }) }), "possible_duplicate");
  assert.equal(activityLinkState(garminOnly), null);
  assert.equal(activityLinkState(item("x", "2026-12-14T08:00:00Z")), null);
});

test("every activity type has its own icon; the bodyweight exercises are figures, not generic arrows", () => {
  const source = readFileSync(new URL("../src/features/activities/activityIcons.tsx", import.meta.url), "utf8");
  const types = ["Running", "Walking", "Cycling", "Swimming", "Strength", "Bodyweight", "Yoga", "Pilates", "Push-ups", "Squats", "Sit-ups", "Plank", "Pull-ups", "Other"];
  const names = [...source.matchAll(/(?:figure|lucide)\([\s\S]*?"([a-z-]+)"\),/g)].map((match) => match[1]);
  assert.equal(names.length, types.length, "one icon per activity type");
  assert.equal(new Set(names).size, names.length, "no icon is shared by two types");
  for (const type of types) assert.match(source, new RegExp(`^\\s+${JSON.stringify(type).replace(/[-]/g, "\\-").replace(/^"([A-Za-z]+)"$/, "$1")}:`, "m"), `icon for ${type}`);
  const figureBlock = (key) => source.match(new RegExp(`${key}: figure\\(<>([\\s\\S]*?)</>`))?.[1] ?? "";
  const shapes = ["\"Push-ups\"", "Squats", "\"Sit-ups\"", "Plank", "\"Pull-ups\""].map(figureBlock);
  for (const shape of shapes) assert.match(shape, /<circle/, "exercise figures show a person (head)");
  assert.equal(new Set(shapes).size, shapes.length, "the five exercise figures differ");
  assert.doesNotMatch(source, /ArrowUpFromLine|ChevronsDown|Hourglass/, "no generic arrow/hourglass symbols for exercises");
});
