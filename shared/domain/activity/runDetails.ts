import type { Activity } from "./activity.ts";

/**
 * Extended data of one run (order 83623, docs/RUN_DETAILS.md): heart rate, zones, splits, recorded series, effort. Every field
 * is optional; what is missing stays missing. Nothing here changes EXP, duplicates, distance or duration of an activity.
 *
 * Two separate questions for every value:
 *   KIND    a recorded series (`series`), one value per split (`splits`) or one value for the whole run (`average`).
 *   ORIGIN  measured and sent by the device (`recorded`), read from a screenshot and confirmed (`screenshot`), or typed in
 *           (`entered`).
 * A series exists only as a recording. Splits are never turned into a curve, averages never into splits, and nothing is read
 * off a drawn chart. No position, name or device data is part of the contract.
 */
export type DetailOrigin = "recorded" | "screenshot" | "entered";
export type ZoneNumber = 1 | 2 | 3 | 4 | 5;
/** `fromBpm`/`toBpm`: limits of the zone as the app shows them. Without limits zones of two apps cannot be compared. */
export type HeartRateZone = { zone: ZoneNumber; seconds?: number; sharePercent?: number; fromBpm?: number; toBpm?: number };
/** `meters`/`seconds` are only set when the length of the split is known. */
export type RunSplit = { index: number; paceSecondsPerKm?: number; meters?: number; seconds?: number; averageHeartRateBpm?: number; elevationGainMeters?: number };
/**
 * Samples of a recording in running order. All columns have the length of `seconds`; `null` is a gap of the recording.
 * `everyNth`: only every n-th recorded sample was kept (never an average of several).
 */
export type RunSeries = { seconds: number[]; meters?: (number | null)[]; heartRateBpm?: (number | null)[]; paceSecondsPerKm?: (number | null)[]; elevationMeters?: (number | null)[]; everyNth?: number };
export type RunDetails = {
  v: 1;
  averageHeartRateBpm?: number; maximumHeartRateBpm?: number; elevationGainMeters?: number; averagePaceSecondsPerKm?: number;
  zones?: HeartRateZone[]; splits?: RunSplit[]; series?: RunSeries;
  /** Effort and recovery the runner names for a run that belongs to no planned session (same scales as the plan feedback). */
  rpe?: number; recovery?: "fresh" | "normal" | "tired" | "very_tired";
  /** Effort score printed by another app. It may be an estimate of that app, so it is never used as RPE. */
  appEffortScore?: number;
};
/** One stored row: the origin belongs to the row, so a watch and a screenshot of the same run stay side by side. */
export type StoredRunDetails = { origin: DetailOrigin; details: RunDetails };

/** Technical limits of the contract (the database checks the same ones). They are no limits of health or training. */
export const RUN_DETAIL_LIMITS = Object.freeze({ bpm: [30, 240], splits: 200, samples: 2_000, pace: [120, 1_800], bytes: 120_000 });
const L = RUN_DETAIL_LIMITS, NUMBER_KEYS: Record<string, readonly [number, number]> = {
  averageHeartRateBpm: [30, 240], maximumHeartRateBpm: [30, 240], elevationGainMeters: [0, 30_000], averagePaceSecondsPerKm: [120, 1_800], rpe: [1, 10], appEffortScore: [0, 10],
};
const RECOVERY = ["fresh", "normal", "tired", "very_tired"];
const num = (v: unknown, [min, max]: readonly [number, number] | readonly number[]) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const keysIn = (o: object, allowed: readonly string[]) => Object.keys(o).every((k) => allowed.includes(k));
const optional = (o: Record<string, unknown>, rules: Record<string, readonly [number, number]>) => Object.entries(rules).every(([k, range]) => o[k] === undefined || num(o[k], range));

/** Whether a document keeps the contract. Same rules as `run_details_ok` in the database proposal. */
export function runDetailsOk(value: unknown, origin: DetailOrigin): value is RunDetails {
  if (!ORDER.includes(origin) || !value || typeof value !== "object" || Array.isArray(value)) return false;
  const d = value as Record<string, unknown>;
  if (d.v !== 1 || !keysIn(d, ["v", ...Object.keys(NUMBER_KEYS), "recovery", "zones", "splits", "series"]) || Object.keys(d).length < 2 || !optional(d, NUMBER_KEYS)) return false;
  if (d.averageHeartRateBpm !== undefined && d.maximumHeartRateBpm !== undefined && (d.averageHeartRateBpm as number) > (d.maximumHeartRateBpm as number)) return false;
  if (d.rpe !== undefined && !Number.isInteger(d.rpe) || d.recovery !== undefined && !RECOVERY.includes(d.recovery as string)) return false;
  const rows = (v: unknown, max: number): v is Record<string, unknown>[] => Array.isArray(v) && v.length > 0 && v.length <= max && v.every((r) => r && typeof r === "object" && !Array.isArray(r));
  if (d.zones !== undefined) {
    if (!rows(d.zones, 5) || new Set(d.zones.map((z) => z.zone)).size !== d.zones.length) return false;
    if (!d.zones.every((z) => keysIn(z, ["zone", "seconds", "sharePercent", "fromBpm", "toBpm"]) && Number.isInteger(z.zone) && num(z.zone, [1, 5]) && (z.seconds !== undefined || z.sharePercent !== undefined) &&
      optional(z, { seconds: [0, 172_800], sharePercent: [0, 100], fromBpm: [30, 240], toBpm: [30, 240] }))) return false;
  }
  if (d.splits !== undefined) {
    if (!rows(d.splits, L.splits) || d.splits.some((s, i, all) => i > 0 && !((s.index as number) > (all[i - 1].index as number)))) return false;
    if (!d.splits.every((s) => keysIn(s, ["index", "paceSecondsPerKm", "meters", "seconds", "averageHeartRateBpm", "elevationGainMeters"]) && Number.isInteger(s.index) && num(s.index, [1, 500]) && Object.keys(s).length > 1 &&
      optional(s, { paceSecondsPerKm: [120, 1_800], meters: [1, 100_000], seconds: [1, 172_800], averageHeartRateBpm: [30, 240], elevationGainMeters: [0, 10_000] }))) return false;
  }
  if (d.series !== undefined) {
    // A screenshot or a typed value is never a recorded series.
    const s = d.series as Record<string, unknown>;
    if (origin !== "recorded" || !s || typeof s !== "object" || Array.isArray(s) || !keysIn(s, ["seconds", "meters", "heartRateBpm", "paceSecondsPerKm", "elevationMeters", "everyNth"])) return false;
    const t = s.seconds;
    if (!Array.isArray(t) || t.length < 2 || t.length > L.samples || !t.every((x, i) => num(x, [0, 172_800]) && (i === 0 || x > t[i - 1]))) return false;
    const columns: Record<string, readonly [number, number]> = { meters: [0, 1_000_000], heartRateBpm: [30, 240], paceSecondsPerKm: [60, 7_200], elevationMeters: [-500, 9_000] };
    for (const [k, range] of Object.entries(columns)) if (s[k] !== undefined && !(Array.isArray(s[k]) && (s[k] as unknown[]).length === t.length && (s[k] as unknown[]).every((x) => x === null || num(x, range)))) return false;
    if (!Object.keys(columns).some((k) => s[k] !== undefined) || s.everyNth !== undefined && !(Number.isInteger(s.everyNth) && num(s.everyNth, [1, 1_000]))) return false;
  }
  return JSON.stringify(d).length <= L.bytes;
}

/** A later screenshot of the same run adds what was missing; a value confirmed before is never replaced. */
export function mergeDetails(before: RunDetails | null, added: RunDetails, origin: DetailOrigin): RunDetails {
  const merged = { ...added, ...before };
  return runDetailsOk(merged, origin) ? merged : before ?? added;
}

/** Keeps whole recorded samples, every n-th one. No average, no interpolation: every stored point was measured. */
export function thinSeries(series: RunSeries, limit = L.samples): RunSeries {
  const n = Math.ceil(series.seconds.length / limit);
  if (n <= 1) return series;
  const pick = <T>(column: T[]) => column.filter((_, i) => i % n === 0);
  return { ...Object.fromEntries(Object.entries(series).map(([k, v]) => [k, Array.isArray(v) ? pick(v as unknown[]) : v])), everyNth: n * (series.everyNth ?? 1) } as RunSeries;
}

const clockSeconds = (text: string) => text.split(":").reduce((n, part) => n * 60 + Number(part), 0);
const MILE_KM = 1.609344;
/**
 * The confirmed rows of the multi-screenshot import (screenshotBundle.ts `details`) as structured values. Only rows with a known
 * unit: "Lap 3 5:12" without a distance says neither how long the lap was nor what the time means. A row behind the last whole
 * kilometre is the rest of the run; its pace is known, its length is not.
 */
export function detailsFromRows(rows: readonly string[], run: { distanceKm?: number; durationSeconds?: number }, values: Pick<RunDetails, "averageHeartRateBpm" | "maximumHeartRateBpm" | "elevationGainMeters" | "averagePaceSecondsPerKm" | "appEffortScore"> = {}): RunDetails | null {
  const splits: RunSplit[] = [], zones: HeartRateZone[] = [];
  for (const row of rows) {
    const split = /^(km|mi|Lap) (\d{1,3}) (?:([\d.]+) km )?(\d{1,2}:[0-5]\d)(?: (\d{2,3}) bpm)?$/.exec(row);
    if (split) {
      const [, unit, index, km, pace, bpm] = split, length = unit === "km" ? 1 : unit === "mi" ? MILE_KM : Number(km);
      if (!(length > 0)) continue;
      const paceSecondsPerKm = Math.round(clockSeconds(pace) / (unit === "mi" ? MILE_KM : 1)), whole = unit === "Lap" || (run.distanceKm !== undefined && Number(index) * length <= run.distanceKm + 0.02);
      splits.push({ index: Number(index), paceSecondsPerKm, ...(whole ? { meters: Math.round(length * 1000), seconds: Math.max(1, Math.round(paceSecondsPerKm * length)) } : {}), ...(bpm ? { averageHeartRateBpm: Number(bpm) } : {}) });
      continue;
    }
    const zone = /^Zone ([1-5]) (?:(\d{1,3})%|((?:\d+:)?\d{1,2}:[0-5]\d))$/.exec(row);
    if (zone) zones.push({ zone: Number(zone[1]) as ZoneNumber, ...(zone[2] ? { sharePercent: Number(zone[2]) } : { seconds: clockSeconds(zone[3]) }) });
  }
  // Two tables with the same numbers (kilometres and laps) cannot be told apart afterwards: then no split is stored.
  const unique = new Set(splits.map((s) => s.index)).size === splits.length;
  const known = Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== undefined && num(v, NUMBER_KEYS[k])));
  const details: RunDetails = { v: 1, ...known, ...(zones.length ? { zones: zones.sort((a, b) => a.zone - b.zone) } : {}), ...(splits.length && unique ? { splits: splits.sort((a, b) => a.index - b.index) } : {}) };
  // Average above maximum: one of them was misread, nobody knows which one.
  if ((details.averageHeartRateBpm ?? 0) > (details.maximumHeartRateBpm ?? Infinity)) { delete details.averageHeartRateBpm; delete details.maximumHeartRateBpm; }
  return runDetailsOk(details, "screenshot") ? details : null;
}

/**
 * Average heart rate out of the splits, for a screenshot that shows the split table but no average: weighted by time, and only
 * when every split has both and together they cover the run (5 %). Otherwise nobody knows the average.
 */
export function averageFromSplits(details: RunDetails, runSeconds: number): number | undefined {
  const splits = (details.splits ?? []).filter((s) => s.seconds !== undefined), sum = splits.reduce((n, s) => n + s.seconds!, 0);
  if (!splits.length || splits.some((s, i) => s.index !== i + 1 || s.averageHeartRateBpm === undefined) || !(runSeconds > 0) || Math.abs(sum / runSeconds - 1) > MATCH) return undefined;
  return Math.round(splits.reduce((n, s) => n + s.averageHeartRateBpm! * s.seconds!, 0) / sum);
}

/**
 * Share of the run in zones 4 and 5 as the app of the runner drew them (their own zones, no limit of MYLVL). Time outside the
 * zones is unknown: a high share is known even then, a low one only when the zones cover the run.
 */
export function hardZoneShare(details: RunDetails, runSeconds: number, hard: number): number | undefined {
  const zones = details.zones ?? [], part = (z: HeartRateZone) => z.seconds !== undefined ? z.seconds / runSeconds : z.sharePercent! / 100;
  if (!zones.length || !(runSeconds > 0)) return undefined;
  const all = zones.reduce((n, z) => n + part(z), 0), share = zones.filter((z) => z.zone >= 4).reduce((n, z) => n + part(z), 0);
  return all > 1 + MATCH ? undefined : share >= hard || all >= 1 - MATCH ? share : undefined;
}

/** Row of `activity_run_details` as the server reads it. */
export type RunDetailsRow = { activity_id: string | null; origin: string; details: unknown };
/** Stored rows by activity id; a row that breaks the contract counts as missing. */
export function detailsByActivity(rows: readonly RunDetailsRow[]): Map<string, StoredRunDetails[]> {
  const out = new Map<string, StoredRunDetails[]>();
  for (const r of rows) if (r.activity_id && runDetailsOk(r.details, r.origin as DetailOrigin)) out.set(r.activity_id, [...(out.get(r.activity_id) ?? []), { origin: r.origin as DetailOrigin, details: r.details }]);
  return out;
}

/** What the Garmin summary already holds (garmin_activity_imports). It is read, not stored a second time. */
export function recordedSummary(activity: Activity): StoredRunDetails | null {
  const p = activity.providerDetails;
  if (!p) return null;
  const details: RunDetails = { v: 1, ...Object.fromEntries(Object.entries({ averageHeartRateBpm: p.averageHeartRateBpm, maximumHeartRateBpm: p.maximumHeartRateBpm, elevationGainMeters: p.elevationGainMeters, averagePaceSecondsPerKm: p.paceSecondsPerKm })
    .filter(([k, v]) => v !== null && v !== undefined && num(v, NUMBER_KEYS[k]))) };
  return runDetailsOk(details, "recorded") ? { origin: "recorded", details } : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Reading for the later charts. No chart is drawn here or in this order.
// ---------------------------------------------------------------------------------------------------------------
type Missing = { kind: "missing" };
/** Real recording: gaps are `null` and must be drawn as gaps. */
export type SeriesView = { kind: "series"; origin: "recorded"; everyNth: number; points: Array<{ second: number; meter: number | null; value: number | null }> };
/** One value per section: steps or bars, never a line through the middle. `fromMeter` is missing when a length before is unknown. */
export type SplitView = { kind: "splits"; origin: DetailOrigin; rows: Array<{ index: number; fromMeter?: number; toMeter?: number; value: number }> };
/** One value for the whole run: a number, never a flat line. */
export type AverageView = { kind: "average"; origin: DetailOrigin; value: number; maximum?: number };
export type RunCharts = {
  heartRate: SeriesView | SplitView | AverageView | Missing;
  pace: SeriesView | SplitView | AverageView | Missing;
  elevation: SeriesView | SplitView | { kind: "total"; origin: DetailOrigin; gainMeters: number } | Missing;
  /** `complete`: the zones add up to the duration of the run (5 %). Otherwise time outside the zones is unknown, not zero. */
  zones: { kind: "zones"; origin: DetailOrigin; complete: boolean; rows: HeartRateZone[] } | Missing;
  /** `complete`: lengths and times of the splits add up to the run (5 %). */
  splits: { kind: "splits"; origin: DetailOrigin; complete: boolean; rows: RunSplit[] } | Missing;
};
const ORDER: DetailOrigin[] = ["recorded", "screenshot", "entered"], MATCH = 0.05, missing: Missing = { kind: "missing" };
/** Best available view of every chart: a recording before splits before an average, and the more direct origin first. */
export function runCharts(run: { durationSeconds?: number; distanceKm?: number }, stored: readonly StoredRunDetails[]): RunCharts {
  const rows = stored.filter((r) => runDetailsOk(r.details, r.origin)).sort((a, b) => ORDER.indexOf(a.origin) - ORDER.indexOf(b.origin));
  const first = <T>(pick: (row: StoredRunDetails) => T | null): T | null => { for (const row of rows) { const hit = pick(row); if (hit) return hit; } return null; };
  const near = (a: number, b: number | undefined) => b !== undefined && b > 0 && Math.abs(a / b - 1) <= MATCH;
  const series = (key: "heartRateBpm" | "paceSecondsPerKm" | "elevationMeters") => first((r): SeriesView | null => {
    const s = r.details.series, values = s?.[key];
    return s && values?.some((v) => v !== null) ? { kind: "series", origin: "recorded", everyNth: s.everyNth ?? 1, points: s.seconds.map((second, i) => ({ second, meter: s.meters?.[i] ?? null, value: values[i] })) } : null;
  });
  const perSplit = (key: "averageHeartRateBpm" | "paceSecondsPerKm" | "elevationGainMeters") => first((r): SplitView | null => {
    let at: number | undefined = 0, before = 0;
    const out = (r.details.splits ?? []).flatMap((s) => {
      // A missing row in between leaves the position of everything behind it unknown.
      if (s.index !== before + 1) at = undefined;
      before = s.index;
      const from = at, to = at !== undefined && s.meters !== undefined ? at + s.meters : undefined, value = s[key];
      at = to;
      return value === undefined ? [] : [{ index: s.index, ...(from !== undefined ? { fromMeter: from } : {}), ...(to !== undefined ? { toMeter: to } : {}), value }];
    });
    return out.length ? { kind: "splits", origin: r.origin, rows: out } : null;
  });
  const average = (key: "averageHeartRateBpm" | "averagePaceSecondsPerKm") => first((r): AverageView | null => r.details[key] === undefined ? null
    : { kind: "average", origin: r.origin, value: r.details[key]!, ...(key === "averageHeartRateBpm" && r.details.maximumHeartRateBpm !== undefined ? { maximum: r.details.maximumHeartRateBpm } : {}) });
  return {
    heartRate: series("heartRateBpm") ?? perSplit("averageHeartRateBpm") ?? average("averageHeartRateBpm") ?? missing,
    pace: series("paceSecondsPerKm") ?? perSplit("paceSecondsPerKm") ?? average("averagePaceSecondsPerKm") ?? missing,
    elevation: series("elevationMeters") ?? perSplit("elevationGainMeters") ?? first((r) => r.details.elevationGainMeters === undefined ? null : { kind: "total" as const, origin: r.origin, gainMeters: r.details.elevationGainMeters }) ?? missing,
    zones: first((r) => r.details.zones ? { kind: "zones" as const, origin: r.origin, rows: r.details.zones,
      complete: r.details.zones.every((z) => z.seconds !== undefined) ? near(r.details.zones.reduce((n, z) => n + z.seconds!, 0), run.durationSeconds) : r.details.zones.every((z) => z.sharePercent !== undefined) && near(r.details.zones.reduce((n, z) => n + z.sharePercent!, 0), 100) } : null) ?? missing,
    splits: first((r) => r.details.splits ? { kind: "splits" as const, origin: r.origin, rows: r.details.splits,
      complete: r.details.splits.every((s, i) => s.index === i + 1 && s.meters !== undefined && s.seconds !== undefined) && near(r.details.splits.reduce((n, s) => n + s.meters!, 0) / 1000, run.distanceKm) && near(r.details.splits.reduce((n, s) => n + s.seconds!, 0), run.durationSeconds) } : null) ?? missing,
  };
}
