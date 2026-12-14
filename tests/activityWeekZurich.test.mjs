import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

// Phase 9.1a (Codex P2): calendar weeks on the activities page follow Europe/Zurich whatever the device time
// zone is. Every case runs in separate Node processes with different TZ settings and must give the same answer.
const MODULE = new URL("../src/features/activities/activityWeek.ts", import.meta.url).href;
const ZONES = ["Europe/Zurich", "UTC", "America/Los_Angeles", "Pacific/Auckland", "Asia/Kolkata"];

// [timestamp, expected Zurich day, expected Monday, expected ISO week, expected ISO year]
const CASES = [
  // Winter time (CET, UTC+1): midnight Sunday → Monday.
  ["2026-12-13T22:59:59.999Z", "2026-12-13", "2026-12-07", 50, 2026],
  ["2026-12-13T23:00:00.000Z", "2026-12-14", "2026-12-14", 51, 2026],
  // Summer time (CEST, UTC+2): midnight Sunday → Monday.
  ["2026-06-14T21:59:59.000Z", "2026-06-14", "2026-06-08", 24, 2026],
  ["2026-06-14T22:00:00.000Z", "2026-06-15", "2026-06-15", 25, 2026],
  // Switch to summer time on Sunday 29.03.2026 (02:00 → 03:00): the Sunday has 23 hours.
  ["2026-03-28T23:00:00.000Z", "2026-03-29", "2026-03-23", 13, 2026],
  ["2026-03-29T01:30:00.000Z", "2026-03-29", "2026-03-23", 13, 2026],
  ["2026-03-29T21:59:59.000Z", "2026-03-29", "2026-03-23", 13, 2026],
  ["2026-03-29T22:00:00.000Z", "2026-03-30", "2026-03-30", 14, 2026],
  // Switch to winter time on Sunday 25.10.2026 (03:00 → 02:00): the Sunday has 25 hours.
  ["2026-10-24T22:00:00.000Z", "2026-10-25", "2026-10-19", 43, 2026],
  ["2026-10-25T00:30:00.000Z", "2026-10-25", "2026-10-19", 43, 2026],
  ["2026-10-25T01:30:00.000Z", "2026-10-25", "2026-10-19", 43, 2026],
  ["2026-10-25T22:59:59.000Z", "2026-10-25", "2026-10-19", 43, 2026],
  ["2026-10-25T23:00:00.000Z", "2026-10-26", "2026-10-26", 44, 2026],
  // Year change: 2026 has 53 ISO weeks; 01.01.2027 still belongs to week 53 of 2026.
  ["2026-12-31T22:59:59.000Z", "2026-12-31", "2026-12-28", 53, 2026],
  ["2026-12-31T23:30:00.000Z", "2027-01-01", "2026-12-28", 53, 2026],
  ["2027-01-03T22:59:59.000Z", "2027-01-03", "2026-12-28", 53, 2026],
  ["2027-01-03T23:00:00.000Z", "2027-01-04", "2027-01-04", 1, 2027],
  // A Monday 30.12.2024 belongs to week 1 of 2025.
  ["2024-12-30T12:00:00.000Z", "2024-12-30", "2024-12-30", 1, 2025],
  // Timestamps with an explicit offset are taken at their real instant.
  ["2026-12-14T00:30:00+01:00", "2026-12-14", "2026-12-14", 51, 2026],
  ["2026-12-13T18:30:00-05:00", "2026-12-14", "2026-12-14", 51, 2026],
];

function runIn(zone) {
  const script = `
    const m = await import(${JSON.stringify(MODULE)});
    const cases = ${JSON.stringify(CASES.map((row) => row[0]))};
    const rows = cases.map((time) => { const monday = m.zurichWeekMonday(time); return [m.zurichDay(time), monday, m.isoWeekOfDay(monday).week, m.isoWeekOfDay(monday).year]; });
    const activities = cases.map((date, index) => ({ id: "a" + index, date }));
    const week = m.activitiesInZurichWeek(activities, "2026-10-19").map((item) => item.id);
    const navigation = [m.addCalendarDays("2026-03-23", 7), m.addCalendarDays("2026-10-26", -7), m.addCalendarDays("2026-12-28", 7), m.addCalendarDays("2027-01-04", -7)];
    const label = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", day: "numeric", month: "numeric" }).format(m.zurichNoon("2026-03-29"));
    console.log(JSON.stringify({ offset: new Date("2026-01-15T12:00:00Z").getTimezoneOffset(), rows, week, navigation, label, invalid: m.zurichDay("not a date") }));`;
  const result = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", script], { env: { ...process.env, TZ: zone }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

const results = Object.fromEntries(ZONES.map((zone) => [zone, runIn(zone)]));

test("the device time zone really differs between the child processes", () => {
  // Minutes behind UTC in January: Zurich −60, UTC 0, Los Angeles 480, Auckland −780, Kolkata −330.
  assert.deepEqual(ZONES.map((zone) => results[zone].offset), [-60, 0, 480, -780, -330]);
});

for (const zone of ZONES) {
  test(`Zurich calendar day, Monday and ISO week are correct on a device in ${zone}`, () => {
    const { rows, week, navigation, label, invalid } = results[zone];
    CASES.forEach(([time, day, monday, isoWeek, isoYear], index) => {
      assert.deepEqual(rows[index], [day, monday, isoWeek, isoYear], `${time} in ${zone}`);
    });
    // The week of the autumn switch (19.–25.10.2026) contains exactly its four timestamps, nothing from the Monday after.
    assert.deepEqual(week, ["a8", "a9", "a10", "a11"]);
    // Week navigation is pure date arithmetic across both switches and the year change.
    assert.deepEqual(navigation, ["2026-03-30", "2026-10-19", "2027-01-04", "2026-12-28"]);
    assert.equal(label, "29.3.", "the label instant formats as the intended Zurich day");
    assert.equal(invalid, null);
  });
}

test("activity data is only read: the filter returns the same objects unchanged", async () => {
  const { activitiesInZurichWeek } = await import(MODULE);
  const item = Object.freeze({ id: "x", date: "2026-12-14T08:00:00.000Z", xp: 10 });
  const [found] = activitiesInZurichWeek([item], "2026-12-14");
  assert.equal(found, item);
});
