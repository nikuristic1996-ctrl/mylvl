export type PlausibilityResult = { ok: true } | { ok: false; reason: string };

// Match the existing Garmin award review limits (20261205021012). These are
// extreme-data review thresholds, not performance targets. Slow sessions have
// no minimum speed requirement. Distances may be rounded to 0.001 km in SQL.
export function activityPlausibility(type: string, row: Record<string, unknown>): PlausibilityResult {
  const read = (key: string): number | undefined => {
    const value = row[key];
    if (value === null || value === undefined || value === "") return undefined;
    return Number(value);
  };
  const duration = read("duration_minutes");
  const km = read("distance_km");
  const meters = read("distance_meters");
  const active = read("active_calories");
  const total = read("calories");
  for (const value of [duration, km, meters, active, total]) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) return { ok: false, reason: "invalid_measurement" };
  }
  if (duration === undefined || duration <= 0 || duration > 2880) return { ok: false, reason: "invalid_duration" };
  if (km !== undefined && meters !== undefined && Math.abs(km * 1000 - meters) > 1) {
    return { ok: false, reason: "inconsistent_distance_units" };
  }
  if (active !== undefined && total !== undefined && active > total) return { ok: false, reason: "active_exceeds_total_calories" };
  const distance = meters ?? (km === undefined ? undefined : km * 1000);
  const limits: Record<string, { maxMeters: number; minSecondsPerUnit: number; unitMeters: number }> = {
    running: { maxMeters: 250000, minSecondsPerUnit: 90, unitMeters: 1000 },
    cycling: { maxMeters: 1500000, minSecondsPerUnit: 10, unitMeters: 1000 },
    swimming: { maxMeters: 120000, minSecondsPerUnit: 10, unitMeters: 100 },
  };
  const limit = limits[type];
  if (limit && (distance === undefined || distance <= 0 || distance > limit.maxMeters
      || duration * 60 / (distance / limit.unitMeters) < limit.minSecondsPerUnit)) {
    return { ok: false, reason: "distance_duration_requires_review" };
  }
  return { ok: true };
}
