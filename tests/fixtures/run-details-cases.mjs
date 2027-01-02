/** Documents of the run-details contract, synthetic. The same cases run against shared/domain/activity/runDetails.ts and against the database proposal. */
const ok = (name, origin, details) => ({ name, origin, details, valid: true }), no = (name, origin, details) => ({ name, origin, details, valid: false });
const series = { seconds: [0, 5, 10], meters: [0, 14, null], heartRateBpm: [98, null, 121], paceSecondsPerKm: [null, 355, 350], elevationMeters: [410, 410.4, 411], everyNth: 5 };
export const CASES = [
  ok("average only", "screenshot", { v: 1, averageHeartRateBpm: 146 }),
  ok("summary of a watch", "recorded", { v: 1, averageHeartRateBpm: 146, maximumHeartRateBpm: 171, elevationGainMeters: 84.5, averagePaceSecondsPerKm: 342 }),
  ok("zones as time", "screenshot", { v: 1, zones: [{ zone: 1, seconds: 300 }, { zone: 2, seconds: 1800, fromBpm: 120, toBpm: 139 }] }),
  ok("zones as share", "screenshot", { v: 1, zones: [{ zone: 3, sharePercent: 34 }] }),
  ok("splits with a rest of unknown length", "screenshot", { v: 1, splits: [{ index: 1, paceSecondsPerKm: 340, meters: 1000, seconds: 340, averageHeartRateBpm: 139 }, { index: 2, paceSecondsPerKm: 338 }] }),
  ok("splits with a gap", "screenshot", { v: 1, splits: [{ index: 1, paceSecondsPerKm: 340 }, { index: 3, paceSecondsPerKm: 338 }] }),
  ok("recorded series with gaps", "recorded", { v: 1, series }),
  ok("effort without a planned session", "entered", { v: 1, rpe: 4, recovery: "normal" }),
  ok("effort score of an app", "screenshot", { v: 1, appEffortScore: 6.5 }),
  no("empty", "screenshot", { v: 1 }), no("no version", "screenshot", { averageHeartRateBpm: 146 }), no("other version", "screenshot", { v: 2, averageHeartRateBpm: 146 }), no("version as text", "screenshot", { v: "1", averageHeartRateBpm: 146 }),
  no("list", "screenshot", []), no("unknown origin", "guess", { v: 1, averageHeartRateBpm: 146 }),
  no("position", "recorded", { v: 1, averageHeartRateBpm: 146, latitude: 47 }), no("position in the series", "recorded", { v: 1, series: { ...series, latitude: [1, 2, 3] } }),
  no("heart rate out of range", "screenshot", { v: 1, averageHeartRateBpm: 12 }), no("heart rate as text", "screenshot", { v: 1, averageHeartRateBpm: "146" }), no("heart rate null", "screenshot", { v: 1, averageHeartRateBpm: null }),
  no("average above maximum", "screenshot", { v: 1, averageHeartRateBpm: 170, maximumHeartRateBpm: 160 }),
  no("rpe with half steps", "entered", { v: 1, rpe: 4.5 }), no("unknown recovery", "entered", { v: 1, recovery: "ill" }),
  no("zone twice", "screenshot", { v: 1, zones: [{ zone: 2, seconds: 1 }, { zone: 2, seconds: 2 }] }), no("zone six", "screenshot", { v: 1, zones: [{ zone: 6, seconds: 1 }] }), no("zone without a value", "screenshot", { v: 1, zones: [{ zone: 2 }] }), no("no zones", "screenshot", { v: 1, zones: [] }), no("zone as text", "screenshot", { v: 1, zones: ["2"] }),
  no("splits out of order", "screenshot", { v: 1, splits: [{ index: 2, paceSecondsPerKm: 340 }, { index: 1, paceSecondsPerKm: 338 }] }), no("split without a value", "screenshot", { v: 1, splits: [{ index: 1 }] }), no("split with text", "screenshot", { v: 1, splits: [{ index: 1, paceSecondsPerKm: 340, note: "x" }] }), no("split without number", "screenshot", { v: 1, splits: [{ paceSecondsPerKm: 340, meters: 1000 }] }),
  no("series from a screenshot", "screenshot", { v: 1, series }), no("series typed in", "entered", { v: 1, series }),
  no("series going back in time", "recorded", { v: 1, series: { seconds: [0, 5, 5], heartRateBpm: [98, 99, 100] } }), no("columns of different length", "recorded", { v: 1, series: { seconds: [0, 5, 10], heartRateBpm: [98, 99] } }), no("series without values", "recorded", { v: 1, series: { seconds: [0, 5] } }), no("text in a series", "recorded", { v: 1, series: { seconds: [0, 5], heartRateBpm: [98, "99"] } }), no("series out of range", "recorded", { v: 1, series: { seconds: [0, 5], heartRateBpm: [98, 400] } }), no("text as time", "recorded", { v: 1, series: { seconds: ["0", 5], heartRateBpm: [98, 99] } }),
  no("series too long", "recorded", { v: 1, series: { seconds: Array.from({ length: 2001 }, (_, i) => i), heartRateBpm: Array(2001).fill(120) } }),
  ok("longest series", "recorded", { v: 1, series: { seconds: Array.from({ length: 2000 }, (_, i) => i * 5), heartRateBpm: Array(2000).fill(120), paceSecondsPerKm: Array(2000).fill(350.5), meters: Array.from({ length: 2000 }, (_, i) => i * 14), elevationMeters: Array(2000).fill(410) } }),
];
