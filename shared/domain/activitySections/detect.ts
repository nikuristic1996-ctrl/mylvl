import type { LapTrigger, RecordedLap, Recording } from "./recording.ts";

/**
 * Finds the parts of a recorded run: warm-up, fast sections, recoveries, cool-down. Three ways, from sure to unsure:
 *   workout  steps of a structured workout on the watch
 *   lap_key  laps pressed by hand, if their paces fall into two clearly separate groups
 *   speed    no marks at all: only long, clearly faster blocks, and only as a suspicion that proves nothing
 * Automatic laps (every kilometre) are never read as intervals. Every doubt lowers the reliability or ends in "unclear".
 * All numbers here are technical limits of the recognition, not training rules.
 */
export const SECTION_RULES = Object.freeze({
  version: 1,
  /** Laps must cover the run: seconds and share. */
  coverSeconds: 5, coverShare: 0.01,
  /** A fast section is at least this much faster than easy running (structured), or than the slower group (lap key, speed). */
  stepContrast: 1.03, lapContrast: 1.12, speedContrast: 1.10, demote: 1.15,
  /** A repetition counts from 90 % of its target; repetitions are equal within 15 %. */
  complete: 0.9, equal: 0.15,
  /** More than this share of the run is no session with fast sections, but a run with walking breaks or stops. */
  maxShare: 0.7,
  /** Pause inside a fast section that makes it unreliable; gap in the recording. */
  pauseSeconds: 15, pauseShare: 0.1, gapSeconds: 60,
  /** Speed only: window, shortest block, most blocks. */
  window: 30, blockSeconds: 300, maxBlocks: 6,
  strideSeconds: 30, maxSections: 120,
});
const R = SECTION_RULES;

export type SectionKind = "warmup" | "work" | "recovery" | "cooldown" | "easy";
export type Section = {
  kind: SectionKind; /** Timer seconds. */ seconds: number; elapsedSeconds: number; meters?: number; paceSecondsPerKm?: number; averageHeartRate?: number;
  /** Fast sections: number of the repetition; `cut`: ended clearly before its target. */
  rep?: number; cut?: true; interrupted?: true; target?: { seconds?: number; meters?: number };
  trigger?: LapTrigger; step?: number;
};
export type Reliability = "high" | "medium" | "low" | "none";
export type SectionReason =
  | "FILE_DAMAGED" | "NOT_A_RUN" | "NO_LAPS" | "LAPS_DO_NOT_COVER_RUN" | "AUTO_LAPS_ONLY" | "NO_FAST_SECTION" | "NO_PACE_CONTRAST" | "NO_DISTANCE" | "NOT_SEPARATED" | "NO_EASY_START"
  | "EXTRA_REPS_BY_LAP_KEY" | "EASY_STEP_MARKED_ACTIVE" | "REP_CUT" | "WORK_INTERRUPTED" | "RECORDING_GAP" | "SPEED_ONLY" | "SHORT_CHANGES_WITHOUT_LAPS" | "TOO_MANY_SECTIONS";
/** What the fast part looks like. It says nothing about its intensity: only the plan knows threshold from race pace. */
export type SectionPattern = "distance_intervals" | "time_intervals" | "continuous" | "strides" | "mixed" | "none";
export type SectionDetection = {
  version: number;
  /** `suspected`: seen in the speed only. `none`: a run without fast sections. `unclear`: nobody can tell. */
  status: "detected" | "suspected" | "none" | "unclear";
  source: "workout" | "lap_key" | "speed" | "none"; reliability: Reliability; reasons: SectionReason[]; pattern: SectionPattern; sections: Section[];
  summary: {
    /** Complete repetitions; cut ones are counted apart and only add their time and distance. */
    reps: number; cutReps: number; workSeconds: number; workMeters?: number; workPace?: number; /** Mean of the complete repetitions; only when they are equal. */ eachSeconds?: number; eachMeters?: number;
    recoverySeconds?: number; warmupSeconds: number; cooldownSeconds: number; easySeconds: number;
  };
  total: { startedAt?: string; seconds: number; elapsedSeconds: number; meters?: number };
};

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0), mean = (v: number[]) => sum(v) / v.length;
const lastIndex = <T>(list: readonly T[], test: (x: T) => unknown) => { for (let i = list.length - 1; i >= 0; i -= 1) if (test(list[i])) return i; return -1; };
const paceOf = (x: { seconds: number; meters?: number }) => x.meters && x.meters >= 20 ? x.seconds * 1000 / x.meters : undefined;
const joinedPace = (list: Array<{ seconds: number; meters?: number }>) => { const k = list.filter((x) => paceOf(x) !== undefined); return k.length ? sum(k.map((x) => x.seconds)) * 1000 / sum(k.map((x) => x.meters!)) : undefined; };
type Part = RecordedLap & { work?: boolean; from?: "step" | "key"; target?: Section["target"] };
const join = (a: Part, b: Part): Part => ({ ...a, seconds: a.seconds + b.seconds, elapsedSeconds: a.elapsedSeconds + b.elapsedSeconds, trigger: b.trigger, meters: a.meters === undefined || b.meters === undefined ? undefined : a.meters + b.meters,
  averageHeartRate: a.averageHeartRate && b.averageHeartRate ? Math.round((a.averageHeartRate * a.seconds + b.averageHeartRate * b.seconds) / (a.seconds + b.seconds)) : undefined });

/** Splits values at their largest relative gap; undefined when there is none of at least `ratio`. */
function twoGroups(values: number[], ratio: number): number | undefined {
  const v = [...values].sort((a, b) => a - b); let best = 0, at = -1;
  for (let i = 1; i < v.length; i += 1) if (v[i] / v[i - 1] > best) { best = v[i] / v[i - 1]; at = i; }
  return best >= ratio ? (v[at - 1] + v[at]) / 2 : undefined;
}
/** Fast and slow parts must alternate; `false` = two fast parts touch each other. */
const separated = (parts: Part[]) => parts.every((p, i) => !p.work || !parts[i + 1]?.work);

export function detectSections(rec: Recording): SectionDetection {
  const reasons = new Set<SectionReason>(), total = { ...(rec.startedAt ? { startedAt: rec.startedAt } : {}), seconds: Math.round(rec.seconds), elapsedSeconds: Math.round(rec.elapsedSeconds), ...(rec.meters !== undefined ? { meters: Math.round(rec.meters) } : {}) };
  const empty = (status: "none" | "unclear"): SectionDetection => ({ version: R.version, status, source: "none", reliability: "none", reasons: [...reasons], pattern: "none", sections: [], summary: { reps: 0, cutReps: 0, workSeconds: 0, warmupSeconds: 0, cooldownSeconds: 0, easySeconds: status === "none" ? total.seconds : 0 }, total });
  if (rec.sport === "other") { reasons.add("NOT_A_RUN"); return empty("unclear"); }
  if (!rec.complete) reasons.add("FILE_DAMAGED");
  const covered = Math.abs(sum(rec.laps.map((l) => l.seconds)) - rec.seconds) <= Math.max(R.coverSeconds, rec.seconds * R.coverShare);
  if (!rec.laps.length) reasons.add("NO_LAPS"); else if (!covered) reasons.add("LAPS_DO_NOT_COVER_RUN");
  const laps = covered ? rec.laps : [];

  let source: "workout" | "lap_key", parts: Part[] | null, reliability: Reliability;
  if (rec.steps.length && laps.some((l) => l.step !== undefined)) { source = "workout"; reliability = "high"; parts = fromWorkout(rec, laps, reasons); if (reasons.has("EXTRA_REPS_BY_LAP_KEY") || reasons.has("EASY_STEP_MARKED_ACTIVE") || reasons.has("NO_DISTANCE")) reliability = "medium"; }
  else if (laps.slice(0, -1).some((l) => l.trigger === "manual")) { source = "lap_key"; reliability = "medium"; parts = fromLapKey(laps, reasons); }
  else return fromSpeed(rec, reasons, empty, total, laps.length > 1);
  if (!parts) return empty("unclear");
  if (!parts.some((p) => p.work)) { reasons.add("NO_FAST_SECTION"); return empty("none"); }
  if (parts.length > R.maxSections) { reasons.add("TOO_MANY_SECTIONS"); return empty("unclear"); }
  return result(rec, parts, "detected", source, reliability, reasons, total);
}

function fromWorkout(rec: Recording, laps: RecordedLap[], reasons: Set<SectionReason>): Part[] | null {
  const step = new Map(rec.steps.map((s) => [s.index, s]));
  // Automatic kilometre laps inside a long step belong together.
  const parts = laps.reduce<Part[]>((out, l) => { const last = out.at(-1); if (last && l.step !== undefined && last.step === l.step) out[out.length - 1] = join(last, l); else out.push({ ...l }); return out; }, []);
  const kindOf = (p: Part) => p.intensity ?? step.get(p.step ?? -1)?.intensity, stepped = parts.filter((p) => p.step !== undefined);
  const isWork = (p: Part) => ["active", "interval"].includes(kindOf(p) ?? ""), easy = stepped.filter((p) => ["warmup", "cooldown", "rest", "recovery"].includes(kindOf(p) ?? ""));
  let work = stepped.filter(isWork);
  // One single kind of step (an easy run planned as "run 45 minutes") has no fast part to be told apart.
  if (!work.length || (!easy.length && work.length === 1)) return parts;
  const paces = work.map(paceOf), border = paces.every((p) => p !== undefined) ? twoGroups(paces as number[], R.demote) : undefined;
  if (!easy.length && border === undefined) { reasons.add("NO_PACE_CONTRAST"); return null; }
  const jog = easy.length ? easy.filter((p) => ["warmup", "cooldown"].includes(kindOf(p)!)) : work.filter((p) => paceOf(p)! > border!), easyPace = joinedPace(jog.length ? jog : easy);
  if (easyPace === undefined || paces.some((p) => p === undefined)) reasons.add("NO_DISTANCE");
  else {
    // An easy part of a long run is often stored as an "active" step. Its pace gives it away.
    // Two kinds of fast parts (threshold and strides) both stay: only the slower group close to easy running is taken out.
    const before = work.length, close = (p: number) => p * (jog.length ? R.lapContrast : 1) > easyPace || !jog.length;
    work = work.filter((p) => paceOf(p)! * R.stepContrast <= easyPace && (border === undefined || paceOf(p)! < border || !close(paceOf(p)!)));
    if (!work.length) { reasons.add("NO_PACE_CONTRAST"); return null; }
    if (work.length < before) reasons.add("EASY_STEP_MARKED_ACTIVE");
  }
  for (const p of work) { const s = step.get(p.step!); p.work = true; p.from = "step"; if (s?.seconds || s?.meters) p.target = { ...(s.seconds ? { seconds: s.seconds } : {}), ...(s.meters ? { meters: s.meters } : {}) }; }
  // Repetitions added by lap key after the workout: same size, not slower, each after an easy part.
  const end = lastIndex(parts, (p) => p.step !== undefined), size = (p: Part) => work[0].target?.meters ? p.meters ?? 0 : p.seconds, usual = mean(work.map(size)), pace = joinedPace(work);
  parts.forEach((p, i) => { const q = paceOf(p); if (i > end && p.trigger === "manual" && q && pace && q <= pace * 1.05 && Math.abs(size(p) / usual - 1) <= R.equal && !parts[i - 1].work) { p.work = true; p.from = "key"; reasons.add("EXTRA_REPS_BY_LAP_KEY"); } });
  if (!separated(parts)) { reasons.add("NOT_SEPARATED"); return null; }
  return parts;
}

function fromLapKey(laps: RecordedLap[], reasons: Set<SectionReason>): Part[] | null {
  // A section ends where the key was pressed; automatic laps in between are joined.
  const parts: Part[] = []; let open: Part | undefined;
  for (const l of laps) { open = open ? join(open, l) : { ...l }; if (l.trigger === "manual") { parts.push(open); open = undefined; } }
  if (open) parts.push(open);
  // A last lap of a few seconds is only the stop key.
  if (parts.length > 1 && parts.at(-1)!.seconds < 10) { const last = parts.pop()!; parts[parts.length - 1] = join(parts.at(-1)!, last); }
  // Standing or walking recoveries are "easy", however slow: nothing counts as slower than the first part.
  const first = paceOf(parts[0]);
  if (first === undefined || parts.some((p) => p.meters === undefined)) { reasons.add("NO_DISTANCE"); return null; }
  const paces = parts.map((p) => Math.min(first, paceOf(p) ?? first));
  const border = twoGroups(paces, R.lapContrast);
  if (border === undefined) { reasons.add("NO_PACE_CONTRAST"); return null; }
  parts.forEach((p, i) => { if (paces[i] < border) { p.work = true; p.from = "key"; } });
  if (parts[0].work) { reasons.add("NO_EASY_START"); return null; }
  if (!separated(parts) || sum(parts.filter((p) => p.work).map((p) => p.seconds)) > sum(parts.map((p) => p.seconds)) * R.maxShare) { reasons.add("NOT_SEPARATED"); return null; }
  return parts;
}

/** No marks: the speed itself. Only long blocks, never repetitions of a minute or two, and never more than a suspicion. */
function fromSpeed(rec: Recording, reasons: Set<SectionReason>, empty: (s: "none" | "unclear") => SectionDetection, total: SectionDetection["total"], auto: boolean): SectionDetection {
  if (auto) reasons.add("AUTO_LAPS_ONLY");
  const points = rec.samples.filter((s) => s.meters !== undefined), off = (at: number) => sum(rec.pauses.map((p) => Math.max(0, Math.min(at, p.to) - p.from)));
  const run = points.map((s) => ({ t: s.at - off(s.at), m: s.meters! })), n = Math.floor(rec.seconds / R.window);
  if (run.length < 2 || n < 20) return empty("unclear");
  const meters: number[] = []; let i = 0;
  const at = (t: number) => { while (i < run.length - 2 && run[i + 1].t < t) i += 1; const a = run[i], b = run[i + 1]; return b.t > a.t ? a.m + (b.m - a.m) * Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : a.m; };
  for (let w = 0, last = at(0); w < n; w += 1) { const next = at((w + 1) * R.window); meters.push(Math.max(0, next - last)); last = next; }
  const smooth = meters.map((_, k) => { const s = meters.slice(Math.max(0, k - 1), k + 2).sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; }), moving = smooth.filter((m) => m > R.window);
  if (moving.length < 20) return empty("unclear");
  // Two typical speeds (2-means), few windows in between: a change, not a drift.
  let lo = Math.min(...moving), hi = Math.max(...moving);
  for (let k = 0; k < 20; k += 1) { const mid = (lo + hi) / 2, a = moving.filter((m) => m <= mid), b = moving.filter((m) => m > mid); if (!a.length || !b.length) break; lo = mean(a); hi = mean(b); }
  if (hi / lo < R.speedContrast) { reasons.add("NO_FAST_SECTION"); return empty(auto || rec.laps.length ? "none" : "unclear"); }
  const mid = (lo + hi) / 2, between = moving.filter((m) => Math.abs(m - mid) < (hi - lo) / 6).length / moving.length, blocks: Array<{ from: number; to: number }> = [];
  smooth.forEach((m, k) => { if (m > mid) { const last = blocks.at(-1); if (last && last.to === k) last.to = k + 1; else blocks.push({ from: k, to: k + 1 }); } });
  const long = blocks.filter((b) => (b.to - b.from) * R.window >= R.blockSeconds), share = sum(long.map((b) => b.to - b.from)) / n;
  if (blocks.length !== long.length || long.length > R.maxBlocks) { reasons.add("SHORT_CHANGES_WITHOUT_LAPS"); return empty("unclear"); }
  if (between > 0.1 || share > R.maxShare || long[0]?.from === 0) { reasons.add("NOT_SEPARATED"); return empty("unclear"); }
  const parts: Part[] = []; let k = 0;
  const add = (to: number, work: boolean) => { if (to <= k) return; const seconds = to === n ? rec.seconds - k * R.window : (to - k) * R.window; parts.push({ seconds, elapsedSeconds: seconds, meters: sum(meters.slice(k, to)), trigger: "other", ...(work ? { work: true } : {}) }); k = to; };
  for (const b of long) { add(b.from, false); add(b.to, true); } add(n, false);
  reasons.add("SPEED_ONLY");
  return result(rec, parts, "suspected", "speed", "low", reasons, total);
}

function result(rec: Recording, parts: Part[], status: "detected" | "suspected", source: "workout" | "lap_key" | "speed", start: Reliability, reasons: Set<SectionReason>, total: SectionDetection["total"]): SectionDetection {
  let reliability = start; const lower = (r: SectionReason, to: Reliability) => { reasons.add(r); if (to === "low" ? reliability !== "none" : reliability === "high") reliability = to; };
  const first = parts.findIndex((p) => p.work), last = lastIndex(parts, (p) => p.work), whole = parts.filter((p) => p.work), byDistance = whole.some((p) => p.target?.meters);
  const usual = (key: "seconds" | "meters") => { const v = whole.map((p) => p[key] ?? 0).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  const equal = (key: "seconds" | "meters", list: Part[]) => { const v = list.map((p) => p[key] ?? 0); return v.every((x) => x > 0 && Math.abs(x / mean(v) - 1) <= R.equal); };
  // Without a target a repetition counts as cut only if it is the last one of otherwise equal ones and ends well before them.
  const cut = (p: Part) => { if (p.target?.meters && p.meters !== undefined) return p.meters < p.target.meters * R.complete; if (p.target?.seconds) return p.seconds < p.target.seconds * R.complete;
    const others = whole.slice(0, -1), key = byDistance || equal("meters", others) && !equal("seconds", others) ? "meters" as const : "seconds" as const; return p === whole.at(-1) && others.length >= 2 && equal(key, others) && (p[key] ?? 0) < usual(key) * (1 - R.equal); };
  let clock = 0, rep = 0;
  const gaps = rec.samples.slice(1).flatMap((s, i) => s.at - rec.samples[i].at > R.gapSeconds && !rec.pauses.some((p) => p.from < s.at && p.to > rec.samples[i].at) ? [{ from: rec.samples[i].at, to: s.at }] : []);
  const sections = parts.map((p, i): Section => {
    const from = clock, to = clock + p.elapsedSeconds, paused = p.elapsedSeconds - p.seconds, pace = paceOf(p); clock = to;
    const kind: SectionKind = p.work ? "work" : i < first ? p.intensity === "active" && p.step !== undefined ? "easy" : "warmup" : i > last ? p.intensity === "active" && p.step !== undefined ? "easy" : "cooldown" : "recovery", short = p.work && cut(p);
    const interrupted = p.work && paused > Math.max(R.pauseSeconds, p.seconds * R.pauseShare);
    if (short) reasons.add("REP_CUT");
    if (interrupted) lower("WORK_INTERRUPTED", "low");
    if (p.work && gaps.some((g) => g.from < to && g.to > from)) lower("RECORDING_GAP", "low");
    return { kind, seconds: Math.round(p.seconds), elapsedSeconds: Math.round(p.elapsedSeconds), ...(p.meters !== undefined ? { meters: Math.round(p.meters) } : {}), ...(pace ? { paceSecondsPerKm: Math.round(pace) } : {}), ...(p.averageHeartRate ? { averageHeartRate: p.averageHeartRate } : {}),
      ...(p.work ? { rep: rep += 1 } : {}), ...(short ? { cut: true as const } : {}), ...(interrupted ? { interrupted: true as const } : {}), ...(p.target ? { target: p.target } : {}), trigger: p.trigger, ...(p.step !== undefined ? { step: p.step } : {}) };
  });
  if (!rec.complete) reliability = "low";
  const work = sections.filter((s) => s.kind === "work"), full = work.filter((s) => !s.cut), rests = sections.filter((s) => s.kind === "recovery"), secondsOf = (kind: SectionKind) => sum(sections.filter((s) => s.kind === kind).map((s) => s.seconds));
  const isEqual = (key: "seconds" | "meters") => full.length > 0 && full.every((s) => s[key]) && full.every((s) => Math.abs(s[key]! / mean(full.map((x) => x[key]!)) - 1) <= R.equal), uniform = isEqual("seconds") || isEqual("meters"), pace = joinedPace(work);
  // Equal distances in unequal times are distance repetitions; when both are equal the target or the rounder figure decides.
  const spread = (key: "seconds" | "meters") => { const v = full.map((s) => s[key] ?? 0); return (Math.max(...v) - Math.min(...v)) / mean(v); }, roundish = (v: number, to: number) => Math.abs(v - Math.round(v / to) * to) / v;
  const steady = Math.max(spread("meters"), spread("seconds")) < 0.05, distance = byDistance || (!full.some((s) => s.target?.seconds) && isEqual("meters") && (!steady ? spread("meters") < spread("seconds") : roundish(mean(full.map((s) => s.meters!)), 100) < roundish(mean(full.map((s) => s.seconds)), 30)));
  const pattern: SectionPattern = work.length === 1 ? "continuous" : uniform && full.length && mean(full.map((s) => s.seconds)) <= R.strideSeconds ? "strides" : !uniform ? "mixed" : distance ? "distance_intervals" : "time_intervals";
  return { version: R.version, status, source, reliability, reasons: [...reasons], pattern, sections, total,
    summary: { reps: full.length, cutReps: work.length - full.length, workSeconds: sum(work.map((s) => s.seconds)), ...(work.every((s) => s.meters !== undefined) ? { workMeters: sum(work.map((s) => s.meters!)) } : {}), ...(pace ? { workPace: Math.round(pace) } : {}),
      ...(uniform ? { eachSeconds: Math.round(mean(full.map((s) => s.seconds))), ...(full.every((s) => s.meters) ? { eachMeters: Math.round(mean(full.map((s) => s.meters!))) } : {}) } : {}),
      ...(rests.length ? { recoverySeconds: Math.round(mean(rests.map((s) => s.elapsedSeconds))) } : {}), warmupSeconds: secondsOf("warmup"), cooldownSeconds: secondsOf("cooldown"), easySeconds: total.seconds - sum(work.map((s) => s.seconds)) - secondsOf("recovery") } };
}
