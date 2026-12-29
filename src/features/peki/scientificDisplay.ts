import type { PlannedWorkout } from "../../../shared/domain/peki/pekiEngine.ts";
import type { SciSegment } from "../../../shared/domain/peki/scientific/types.ts";
import type { ReasonCode } from "../../../shared/domain/peki/scientific/config.ts";
import { formatShortDuration, t, tFormat, type TranslationKey } from "../../i18n/i18n";

/** Phase 9.5d.2: display helpers for workouts of the scientific engine (2.0.0). Pure; they never write data. */

const zoneKey: Record<SciSegment["zone"], TranslationKey> = {
  walk: "Segment walk", easy: "Segment easy", moderate: "Segment moderate", threshold: "Segment threshold",
  fastAerobic: "Segment fast aerobic", racePace: "Segment race pace", strides: "Segment strides", none: "Segment rest", race: "Segment race",
};
const partKey: Partial<Record<SciSegment["part"], TranslationKey>> = { warmup: "Segment warm-up", cooldown: "Segment cool-down" };

const duration = (seconds: number) => seconds % 60 === 0 ? formatShortDuration(seconds / 60) : seconds < 60 ? tFormat("{seconds} s", { seconds }) : formatShortDuration(Math.round(seconds / 6) / 10);
const rpeText = (rpe: [number, number]) => rpe[1] > 0 ? tFormat("RPE {min}–{max}", { min: rpe[0], max: rpe[1] }) : "";
const segmentText = (s: SciSegment) => {
  const label = partKey[s.part] ? t(partKey[s.part]!) : s.part === "walk" ? t("Segment walk") : s.part === "event" ? t("Segment race") : t(zoneKey[s.zone]);
  return duration(s.seconds) + " " + label;
};

export type StepLine = { text: string; rpe: string };

/** Groups repeated work/recovery blocks ("4 × 5 min threshold, 2 min easy between") and keeps every other step. */
export function scientificSteps(workout: PlannedWorkout): StepLine[] | null {
  const segments = workout.scientific?.segments;
  if (!segments?.length) return null;
  const lines: StepLine[] = [];
  let i = 0;
  while (i < segments.length) {
    const s = segments[i];
    if (s.part === "work") {
      let n = 1, j = i + 1, rec: SciSegment | undefined;
      while (j < segments.length) {
        const gap = segments[j];
        const after = segments[j + 1];
        const isGap = gap.part === "recover" || gap.part === "walk";
        if (isGap && after && after.part === "work" && after.seconds === s.seconds && after.zone === s.zone && (!rec || rec.seconds === gap.seconds && rec.part === gap.part)) { rec = gap; n += 1; j += 2; continue; }
        if (gap.part === "work" && gap.seconds === s.seconds && gap.zone === s.zone && !rec) { n += 1; j += 1; continue; }
        break;
      }
      // A walk-run session ends each block with a walk of the same length: it belongs to the repetition.
      if (rec && segments[j]?.part === rec.part && segments[j]?.seconds === rec.seconds) j += 1;
      const block = segmentText(s);
      const text = n > 1 ? tFormat("{count} × {block}", { count: n, block }) + (rec ? ", " + tFormat("{gap} between", { gap: segmentText(rec) }) : "") : block;
      lines.push({ text, rpe: rpeText(s.rpe) });
      i = j;
      continue;
    }
    lines.push({ text: segmentText(s), rpe: rpeText(s.rpe) });
    i += 1;
  }
  return lines;
}

const reasonKey: Partial<Record<ReasonCode, TranslationKey>> = {
  PROVISIONAL: "Reason provisional",
  DELOAD_WEEK: "Reason deload week",
  RECOVERY_REDUCE: "Reason recovery reduce",
  RECOVERY_HOLD: "Reason recovery hold",
  SAME_OR_ADJACENT_HARD_DAY: "Reason adjacent hard day",
  READINESS_UNKNOWN: "Reason readiness unknown",
  FATIGUE_CAUTION: "Reason fatigue caution",
  QUALITY_INTRO_ELIGIBLE: "Reason quality intro",
  LONG_RUN_CAP: "Reason long run cap",
  TAPER_PROTECT: "Reason taper",
  MATCH_RECOVERY_UNCONFIRMED: "Reason match recovery",
  NO_QUALITY_PHASE: "Reason no quality phase",
  INTERRUPTION_REVIEW: "Reason interruption",
  QUALITY_PROGRESSION_CANDIDATE: "Reason quality progression",
  LONG_RUN_STEP_CANDIDATE: "Reason long run step",
  DISTANCE_SPIKE_REVIEW: "Reason distance spike",
  WEEK_BUDGET_REVIEW: "Reason week budget",
  RECENT_LOAD_LIMIT: "Reason recent load",
  QUALITY_SPACING: "Reason quality spacing",
  NO_CATCHUP: "Reason no catch-up",
  ACTUAL_NOT_LINKED: "Reason actual not linked",
  SAFETY_STOP: "Reason safety stop",
  CONGESTED_CALENDAR: "Reason congested calendar",
  RACE_PREPARATION_GAP: "Reason preparation gap",
  BASELINE_REQUIRED: "Reason baseline required",
};
/** Only reason codes with an approved-for-test wording are shown; the rest stay in the stored decision trace. */
export const reasonLabel = (code: ReasonCode): string | null => reasonKey[code] ? t(reasonKey[code]!) : null;
export const reasonLabels = (codes: readonly string[] = []) => [...new Set(codes.map((code) => reasonLabel(code as ReasonCode)).filter((x): x is string => Boolean(x)))];

/** Planned time of a scientific workout in minutes (time is the primary unit; distance is only an estimated band). */
export const scientificMinutes = (workout: PlannedWorkout) => workout.scientific ? Math.round(workout.scientific.durationSeconds / 60) : undefined;
export function scientificLoadText(workout: PlannedWorkout): string | null {
  const sci = workout.scientific;
  if (!sci || workout.kind === "race") return null;
  const time = formatShortDuration(Math.round(sci.durationSeconds / 60));
  const band = sci.distanceBandKm;
  const text = band ? time + " · " + tFormat("≈ {min}–{max} km", { min: band.min.toFixed(1), max: band.max.toFixed(1) }) : time;
  // Package 4: the confirmed range of this session (the main part only for sessions with faster segments).
  return sci.paceBand?.source === "performance_reference" ? text + " · " + paceBandText(sci.paceBand) : text;
}
const clock = (seconds: number) => Math.floor(seconds / 60) + ":" + String(Math.round(seconds % 60)).padStart(2, "0");
export const paceBandText = (band: { min: number; max: number }) => tFormat("P4 band", { min: clock(band.min), max: clock(band.max) });
