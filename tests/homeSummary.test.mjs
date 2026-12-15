import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { homeWeek, isRealRun, latestRun, runPaceSecondsPerKm, WEEKLY_GOAL_DAYS } from "../src/features/activities/homeSummary.ts";

// Phase 9.4a: Home's week strip uses the Zurich calendar week and Zurich days (like the activities page since 9.1a),
// independent of the device time zone; the weekly goal keeps its rule (distinct active days out of five). The latest
// run is the newest real run only. Every week case runs in separate Node processes with different TZ settings.
const MODULE = new URL("../src/features/activities/homeSummary.ts", import.meta.url).href;
const ZONES = ["Europe/Zurich", "UTC", "America/Los_Angeles", "Pacific/Auckland", "Asia/Kolkata"];

// [now, activities (id, timestamp), expected Monday, expected today, expected week ids, expected today ids, active days, done days]
const CASES = [
  // Monday 00:30 Zurich (winter): belongs to the new week and to Monday; Sunday 23:30 Zurich does not.
  ["2026-12-14T10:00:00Z", [["mon", "2026-12-13T23:30:00Z"], ["sun", "2026-12-13T22:30:00Z"]], "2026-12-14", "2026-12-14", ["mon"], ["mon"], 1, ["2026-12-14"]],
  // "Now" itself is Monday 00:10 Zurich while UTC still says Sunday.
  ["2026-12-13T23:10:00Z", [["mon", "2026-12-13T23:05:00Z"], ["sun", "2026-12-13T22:50:00Z"]], "2026-12-14", "2026-12-14", ["mon"], ["mon"], 1, ["2026-12-14"]],
  // Summer time: Sunday 23:30 CEST is still Sunday of the week of 08.06.
  ["2026-06-14T21:45:00Z", [["sun", "2026-06-14T21:30:00Z"], ["mon", "2026-06-08T05:00:00Z"]], "2026-06-08", "2026-06-14", ["sun", "mon"], ["sun"], 2, ["2026-06-08", "2026-06-14"]],
  // Week of the switch to summer time (Sunday 29.03 has 23 hours); two entries on the same day count once.
  ["2026-03-29T20:00:00Z", [["a", "2026-03-29T01:30:00Z"], ["b", "2026-03-29T21:30:00Z"], ["c", "2026-03-23T06:00:00Z"]], "2026-03-23", "2026-03-29", ["a", "b", "c"], ["a", "b"], 2, ["2026-03-23", "2026-03-29"]],
  // Week of the switch to winter time (Sunday 25.10 has 25 hours).
  ["2026-10-25T22:30:00Z", [["late", "2026-10-25T22:45:00Z"], ["next", "2026-10-25T23:00:00Z"]], "2026-10-19", "2026-10-25", ["late"], ["late"], 1, ["2026-10-25"]],
  // Year change: 01.01.2027 is in the week starting Monday 28.12.2026.
  ["2026-12-31T23:30:00Z", [["ny", "2026-12-31T23:15:00Z"], ["mon", "2026-12-27T23:00:00Z"]], "2026-12-28", "2027-01-01", ["ny", "mon"], ["ny"], 2, ["2026-12-28", "2027-01-01"]],
];

function runIn(zone) {
  const script = `
    const m = await import(${JSON.stringify(MODULE)});
    const cases = ${JSON.stringify(CASES.map(([now, items]) => [now, items]))};
    const rows = cases.map(([now, items]) => {
      const week = m.homeWeek(items.map(([id, date]) => ({ id, date, xp: 0, duration: 0, type: "Running", source: "manual" })), now);
      return [week.monday, week.today, week.activities.map((item) => item.id), week.todayActivities.map((item) => item.id), week.activeDays,
        week.days.filter((day) => day.done).map((day) => day.day), week.days.length, week.days.filter((day) => day.isToday).map((day) => day.day)];
    });
    console.log(JSON.stringify({ offset: new Date("2026-01-15T12:00:00Z").getTimezoneOffset(), rows }));`;
  const result = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", script], { env: { ...process.env, TZ: zone }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}
const results = Object.fromEntries(ZONES.map((zone) => [zone, runIn(zone)]));

test("the device time zone really differs between the child processes", () => {
  assert.deepEqual(ZONES.map((zone) => results[zone].offset), [-60, 0, 480, -780, -330]);
});

for (const zone of ZONES) {
  test(`Home week in device time zone ${zone}: Zurich week, Zurich days, distinct active days`, () => {
    CASES.forEach(([now, , monday, today, weekIds, todayIds, activeDays, doneDays], index) => {
      const [gotMonday, gotToday, gotWeek, gotToday2, gotActive, gotDone, length, todayDots] = results[zone].rows[index];
      const label = `${zone} case ${index} (${now})`;
      assert.equal(gotMonday, monday, label);
      assert.equal(gotToday, today, label);
      assert.deepEqual(gotWeek, weekIds, label);
      assert.deepEqual(gotToday2, todayIds, label);
      assert.equal(gotActive, activeDays, label);
      assert.deepEqual(gotDone, doneDays, label);
      assert.equal(length, 7, label);
      assert.deepEqual(todayDots, [today], label);
    });
  });
}

test("the weekly goal stays at five active days", () => {
  assert.equal(WEEKLY_GOAL_DAYS, 5);
});

const run = (id, date, extra = {}) => ({ id, date, type: "Running", distance: 5, duration: 30, xp: 100, source: "manual", ...extra });

test("latestRun picks the newest real run and ignores everything else", () => {
  const items = [
    run("old", "2026-12-10T07:00:00Z"),
    run("new", "2026-12-12T07:00:00Z", { distance: 8.4, duration: 45 }),
    { ...run("walk", "2026-12-14T07:00:00Z"), type: "Walking" },
    run("zero", "2026-12-14T08:00:00Z", { distance: 0 }),
    run("nodist", "2026-12-14T08:30:00Z", { distance: undefined }),
    run("demo", "2026-12-14T09:00:00Z", { demo: true }),
    run("demostatus", "2026-12-14T09:10:00Z", { validationStatus: "demo" }),
    run("rejected", "2026-12-14T09:30:00Z", { validationStatus: "rejected" }),
    run("bad", "not a date"),
    { ...run("push", "2026-12-14T10:00:00Z"), type: "Push-ups", reps: 20 },
  ];
  assert.equal(latestRun(items)?.id, "new");
  assert.equal(latestRun([]), null);
  assert.equal(latestRun(items.filter((item) => !item.id.startsWith("old") && !item.id.startsWith("new"))), null, "no run → no card");
  assert.equal(isRealRun(run("pending", "2026-12-14T07:00:00Z", { validationStatus: "pending_review" })), true, "pending review is still a recorded run");
  // The input list is not modified.
  assert.deepEqual(items.map((item) => item.id), ["old", "new", "walk", "zero", "nodist", "demo", "demostatus", "rejected", "bad", "push"]);
});

test("runPaceSecondsPerKm prefers the provider pace and otherwise divides duration by distance", () => {
  assert.equal(runPaceSecondsPerKm(run("a", "2026-12-14T07:00:00Z", { distance: 8.4, duration: 45 })), 321);
  assert.equal(runPaceSecondsPerKm(run("b", "2026-12-14T07:00:00Z", { distance: 10, duration: 50, providerDetails: { paceSecondsPerKm: 290 } })), 290);
  assert.equal(runPaceSecondsPerKm(run("c", "2026-12-14T07:00:00Z", { distance: 10, duration: 0 })), null);
  assert.equal(runPaceSecondsPerKm(run("d", "2026-12-14T07:00:00Z", { distance: 0 })), null);
});
