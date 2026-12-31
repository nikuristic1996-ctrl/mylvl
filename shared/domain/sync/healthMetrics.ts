/** Normalized daily/point metrics from health stores. Technically supported; none is used by a MYLVL feature yet. */
export const HEALTH_METRICS = {
  steps: { unit: "count", min: 0, max: 200_000 },
  resting_heart_rate: { unit: "bpm", min: 20, max: 200 },
  sleep_duration: { unit: "min", min: 0, max: 1_440 },
  // Apple reports SDNN, Health Connect RMSSD. The two are different statistics and must never be compared or merged.
  hrv_sdnn: { unit: "ms", min: 0, max: 500 },
  hrv_rmssd: { unit: "ms", min: 0, max: 500 },
  body_weight: { unit: "kg", min: 20, max: 400 },
} as const;
export type HealthMetric = keyof typeof HEALTH_METRICS;
export type HealthSample = { metric: HealthMetric; value: number; startedAt: string; endedAt: string; originApp: string | null };

export function normalizeHealthSample(raw: unknown): HealthSample | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { metric, value, startedAt, endedAt, originApp } = raw as Record<string, unknown>;
  if (typeof metric !== "string" || !Object.hasOwn(HEALTH_METRICS, metric)) return null;
  const range = HEALTH_METRICS[metric as HealthMetric];
  if (typeof value !== "number" || !(value >= range.min && value <= range.max)) return null;
  const start = typeof startedAt === "string" ? Date.parse(startedAt) : Number.NaN, end = typeof endedAt === "string" ? Date.parse(endedAt) : Number.NaN;
  if (!(end >= start)) return null;
  return { metric: metric as HealthMetric, value, startedAt: new Date(start).toISOString(), endedAt: new Date(end).toISOString(), originApp: typeof originApp === "string" ? originApp : null };
}
