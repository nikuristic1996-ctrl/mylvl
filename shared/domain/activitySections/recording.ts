/**
 * The few values of a recorded run that the detection of fast sections needs (docs/GARMIN_SECTIONS.md). They come from a
 * decoded FIT file. Position, names, serial numbers and everything else are never copied out of it.
 */
export type LapIntensity = "active" | "interval" | "rest" | "recovery" | "warmup" | "cooldown" | "other";
export type LapTrigger = "manual" | "time" | "distance" | "session_end" | "other";
export type RecordedLap = { /** Timer seconds: pauses are not part of them. */ seconds: number; elapsedSeconds: number; meters?: number; averageHeartRate?: number; intensity?: LapIntensity; trigger: LapTrigger; /** Step of the structured workout this lap belongs to. */ step?: number };
export type WorkoutStep = { index: number; intensity?: LapIntensity; seconds?: number; meters?: number };
/** `at`: seconds since the start of the recording, pauses included. */
export type Sample = { at: number; meters?: number; speed?: number };
export type RecordingIssue = "FILE_DAMAGED" | "TOTALS_MISSING" | "NO_LAPS";
export type Recording = {
  sport: "running" | "other" | "unknown"; startedAt?: string; seconds: number; elapsedSeconds: number; meters?: number; averageHeartRate?: number;
  laps: RecordedLap[]; steps: WorkoutStep[]; samples: Sample[]; pauses: Array<{ from: number; to: number }>;
  /** False: the file is cut off or its checksum is wrong. What could be read is shown, but proves nothing. */
  complete: boolean; issues: RecordingIssue[];
};

type Mesg = Record<string, unknown>;
const num = (v: unknown, max: number): number | undefined => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined;
const time = (v: unknown): number | undefined => { const t = v instanceof Date ? v.getTime() : NaN; return Number.isFinite(t) ? t / 1000 : undefined; };
const DAY = 172_800, FAR = 1_000_000;
const INTENSITY = new Set<string>(["active", "interval", "rest", "recovery", "warmup", "cooldown", "other"]);
const intensityOf = (v: unknown) => typeof v === "string" && INTENSITY.has(v) ? v as LapIntensity : undefined;
const TRIGGER: Record<string, LapTrigger> = { manual: "manual", time: "time", distance: "distance", sessionEnd: "session_end" };
const heart = (v: unknown) => { const n = num(v, 250); return n && n >= 30 ? Math.round(n) : undefined; };
/** Undefined values are left out, so that "unknown" never looks like a value. */
const only = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Collects the messages of one file, one by one, in the names of the official SDK (`lapMesgs`: num 19 and so on). */
export function recordingCollector() {
  const laps: Mesg[] = [], steps: Mesg[] = [], sessions: Mesg[] = [], samples: Array<{ t: number; meters?: number; speed?: number }> = [], timer: Array<{ t: number; run: boolean }> = [];
  let messages = 0;
  return {
    get messages() { return messages; },
    add(kind: number, m: Mesg) {
      messages += 1;
      if (kind === 20) { const t = time(m.timestamp); if (t !== undefined) samples.push(only({ t, meters: num(m.distance, FAR), speed: num(m.enhancedSpeed ?? m.speed, 15) })); }
      else if (kind === 19) laps.push({ sport: m.sport, startTime: m.startTime, totalTimerTime: m.totalTimerTime, totalElapsedTime: m.totalElapsedTime, totalDistance: m.totalDistance, avgHeartRate: m.avgHeartRate, intensity: m.intensity, lapTrigger: m.lapTrigger, wktStepIndex: m.wktStepIndex });
      else if (kind === 18) sessions.push({ sport: m.sport, startTime: m.startTime, totalTimerTime: m.totalTimerTime, totalElapsedTime: m.totalElapsedTime, totalDistance: m.totalDistance, avgHeartRate: m.avgHeartRate });
      else if (kind === 27) steps.push({ messageIndex: m.messageIndex, intensity: m.intensity, durationType: m.durationType, durationTime: m.durationTime, durationDistance: m.durationDistance });
      else if (kind === 21 && m.event === "timer") { const t = time(m.timestamp), type = String(m.eventType); if (t !== undefined) timer.push({ t, run: type === "start" }); }
    },
    /** `intact`: the decoder read the whole file and its checksum was right. */
    finish(intact: boolean): Recording {
      const session = sessions.length === 1 ? sessions[0] : undefined, start = time(session?.startTime) ?? time(laps[0]?.startTime) ?? samples[0]?.t, issues: RecordingIssue[] = [];
      const list = laps.flatMap((l): RecordedLap[] => {
        const seconds = num(l.totalTimerTime, DAY);
        return seconds ? [only({ seconds, elapsedSeconds: Math.max(seconds, num(l.totalElapsedTime, DAY) ?? seconds), meters: num(l.totalDistance, FAR), averageHeartRate: heart(l.avgHeartRate), intensity: intensityOf(l.intensity), trigger: TRIGGER[String(l.lapTrigger)] ?? "other", step: num(l.wktStepIndex, 1000) })] : [];
      });
      const pauses: Recording["pauses"] = [];
      timer.sort((a, b) => a.t - b.t).forEach((e, i) => { const next = timer[i + 1]; if (!e.run && next?.run && start !== undefined && next.t > e.t) pauses.push({ from: e.t - start, to: next.t - start }); });
      const seconds = num(session?.totalTimerTime, DAY), sport = session?.sport ?? laps[0]?.sport;
      if (!intact) issues.push("FILE_DAMAGED");
      if (!seconds) issues.push("TOTALS_MISSING");
      if (!list.length) issues.push("NO_LAPS");
      return only({
        sport: sport === "running" ? "running" as const : sport === undefined ? "unknown" as const : "other" as const, startedAt: start === undefined ? undefined : new Date(start * 1000).toISOString(),
        seconds: seconds ?? list.reduce((n, l) => n + l.seconds, 0), elapsedSeconds: Math.max(seconds ?? 0, num(session?.totalElapsedTime, DAY) ?? 0) || list.reduce((n, l) => n + l.elapsedSeconds, 0),
        meters: num(session?.totalDistance, FAR), averageHeartRate: heart(session?.avgHeartRate), laps: list,
        steps: steps.flatMap((s): WorkoutStep[] => { const index = num(s.messageIndex, 1000); return index === undefined ? [] : [only({ index, intensity: intensityOf(s.intensity), seconds: s.durationType === "time" ? num(s.durationTime, DAY) : undefined, meters: s.durationType === "distance" ? num(s.durationDistance, FAR) : undefined })]; }),
        samples: start === undefined ? [] : samples.map(({ t, ...s }) => ({ at: t - start, ...s })).filter((s) => s.at >= 0 && s.at <= DAY), pauses,
        complete: intact && Boolean(seconds), issues,
      });
    },
  };
}
