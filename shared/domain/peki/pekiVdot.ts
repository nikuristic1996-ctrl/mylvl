/**
 * Daniels/Gilbert VDOT helpers (estimated model values, never a measured VO2max). Shared by the pace model and
 * the plan engine so both read performance references the same way. Pure functions without I/O.
 */
export type VdotReference = { distanceKm: number; timeMinutes: number; date: string };

function rawVdot(distanceKm: number, timeMinutes: number): number {
  const speed = distanceKm * 1000 / timeMinutes;
  const vo2Cost = -4.6 + 0.182258 * speed + 0.000104 * speed * speed;
  const sustainableFraction = 0.8 + 0.1894393 * Math.exp(-0.012778 * timeMinutes) + 0.2989558 * Math.exp(-0.1932605 * timeMinutes);
  return vo2Cost / sustainableFraction;
}
/** VDOT score of one race or test result, or null outside the model's supported range. */
export function vdotFromPerformance(distanceKm: number, timeMinutes: number): number | null {
  if (!Number.isFinite(distanceKm) || !Number.isFinite(timeMinutes) || distanceKm <= 0 || timeMinutes <= 0) return null;
  const vdot = rawVdot(distanceKm, timeMinutes);
  return Number.isFinite(vdot) && vdot >= 20 && vdot <= 90 ? vdot : null;
}

/**
 * Model-equivalent finish time (minutes) for another distance at the same VDOT. This is a population model:
 * extrapolation to the marathon is especially uncertain for recreational runners and is never a promise.
 */
export function equivalentTimeMinutes(vdot: number, distanceKm: number): number | null {
  if (!Number.isFinite(vdot) || !Number.isFinite(distanceKm) || distanceKm <= 0) return null;
  if (vdot < 20 || vdot > 90) return null;
  let low = distanceKm * 2.5, high = distanceKm * 20;
  const at = (minutes: number) => rawVdot(distanceKm, minutes);
  if (!(at(low) >= vdot) || !(at(high) <= vdot)) return null;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (at(mid) > vdot) low = mid; else high = mid;
  }
  return Math.round(((low + high) / 2) * 100) / 100;
}

const ageDays = (date: string, today: string) =>
  Math.floor((new Date(today + "T00:00:00Z").getTime() - new Date(date + "T00:00:00Z").getTime()) / 86_400_000);

export type PerformanceAnchor = {
  anchor: VdotReference & { vdot: number; ageDays: number };
  /** Number of usable references inside the age window. */
  candidates: number;
  /** Relative spread between the highest and lowest VDOT of the usable references (0 = consistent). */
  spread: number;
  conflicting: boolean;
};

/** Relative VDOT spread above which references are treated as contradictory (product heuristic, ~6 %). */
export const PERFORMANCE_CONFLICT_SPREAD = 0.06;

/**
 * Chooses the performance anchor among dated references. Only references inside `maxAgeDays` and within the
 * supported model distances are used. When several remain, the most conservative (lowest VDOT) one is used and
 * a spread above PERFORMANCE_CONFLICT_SPREAD is reported as a conflict; a single fast result never overrides a
 * slower, equally recent one.
 */
export function selectPerformanceAnchor(references: VdotReference[], today: string, options: { maxAgeDays: number; minDistanceKm?: number; maxDistanceKm?: number }): PerformanceAnchor | null {
  const usable = references.flatMap((reference) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(reference.date)) return [];
    const age = ageDays(reference.date, today);
    if (!Number.isFinite(age) || age < 0 || age > options.maxAgeDays) return [];
    if (reference.distanceKm < (options.minDistanceKm ?? 1.5) || reference.distanceKm > (options.maxDistanceKm ?? 21.1)) return [];
    if (reference.timeMinutes < 10 || reference.timeMinutes > 180) return [];
    const vdot = vdotFromPerformance(reference.distanceKm, reference.timeMinutes);
    return vdot === null ? [] : [{ ...reference, vdot, ageDays: age }];
  });
  if (!usable.length) return null;
  const sorted = [...usable].sort((a, b) => a.vdot - b.vdot || a.ageDays - b.ageDays);
  const spread = (sorted.at(-1)!.vdot - sorted[0].vdot) / sorted[0].vdot;
  return { anchor: sorted[0], candidates: usable.length, spread: Math.round(spread * 1000) / 1000, conflicting: spread > PERFORMANCE_CONFLICT_SPREAD };
}

/** Pace (seconds per km) at a fraction of VDOT, using the Daniels/Gilbert oxygen-cost curve. */
export function paceSecondsAtFraction(vdot: number, fraction: number): number | null {
  const target = vdot * fraction;
  const a = 0.000104, b = 0.182258, c = -4.6 - target;
  const discriminant = b * b - 4 * a * c;
  if (!Number.isFinite(discriminant) || discriminant <= 0) return null;
  const speedMetersPerMinute = (-b + Math.sqrt(discriminant)) / (2 * a);
  if (!Number.isFinite(speedMetersPerMinute) || speedMetersPerMinute <= 0) return null;
  return Math.round(60_000 / speedMetersPerMinute);
}
