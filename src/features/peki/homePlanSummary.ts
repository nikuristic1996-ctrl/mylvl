// Home "next training" card (Phase 8.2): reads the signed-in user's stored PEKI plan, read-only, and picks the
// next planned workout exactly like the CP page ("UP NEXT": first planned, non-race workout from today on).
// Loaded on demand by src/hooks/useHomePlanSummary.ts, so the PEKI copy and display helpers are not part of
// the start bundle. Nothing is written and no plan logic is changed.
import { decodePekiState } from "../../../shared/domain/peki/pekiState.ts";
import { localizePekiPhase, localizePekiWorkoutText } from "../../i18n/pekiCopy";
import { requestForScope, type SessionScope } from "../../state/sessionScope.ts";
import { formatShortDuration } from "../../i18n/i18n";
import { formatPlannedKm } from "./pekiDisplay";
import { evaluateSafety, withReadiness } from "../../../shared/domain/peki/scientific/safety.ts";
import { guardedReadiness, healthGuard, isDemandingUnit } from "../../../shared/domain/peki/scientific/health.ts";
import { planReassessment } from "../../../shared/domain/peki/scientific/personalPlan.ts";
import { returnHintDue } from "../../../shared/domain/peki/scientific/protection.ts";
import type { Activity } from "../../../shared/domain/activity/activity.ts";
import { loadHealthStatus } from "./pekiHealth";
import { deliverPendingStop, hasPendingStop } from "./pendingStop";
import { scientificPilotBuild } from "./scientificServer";
import { safetyBlocksTraining } from "./scientificProtocol";

export type HomePlanSummary = {
  eventName: string;
  eventDate: string;
  /** Next planned workout, or null when the plan has none left. */
  /** E12: training is paused, or a demanding session waits until the return to running went well. No call to action then. */
  hold: "paused" | "easy_only" | null;
  /** Return after a break: the plan check comes before the next session (same rule as the CP page; changes nothing). */
  returnCheckDue: (activities: Activity[]) => boolean;
  /** Development plan: the coming weeks have to be calculated again before they are used (same rule as the CP page). */
  reassessmentDue: (activities: Activity[]) => boolean;
  next: { id: string; date: string; title: string; load: string; weekNumber: number; weekCount: number; phase: string } | null;
};

const zurichDay = () => {
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Zurich" }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return p.year + "-" + p.month + "-" + p.day;
};

export async function loadHomePlanSummary(scope: SessionScope, locale: "de" | "en"): Promise<HomePlanSummary | null> {
  const uid = scope.userId;
  if (!uid) return null;
  const { data, error } = await requestForScope(scope, (client, authorization) =>
    client.from("peki_coach_state").select("state").eq("user_id", uid).maybeSingle().setHeader("Authorization", authorization));
  if (error) throw error;
  const saved = decodePekiState(data?.state);
  if (!saved) return null;
  const today = zurichDay();
  const weeks = saved.plan.weeks;
  const next = weeks.flatMap((week) => week.workouts).find((workout) => workout.status === "planned" && workout.date >= today && workout.kind !== "race");
  let hold: HomePlanSummary["hold"] = null;
  if (hasPendingStop(uid)) {
    // Ticked on this device, not confirmed by the server yet: paused here, and sent again.
    hold = "paused";
    void deliverPendingStop(scope);
  } else if (saved.plan.scientific || scientificPilotBuild()) {
    const health = await loadHealthStatus(scope).catch(() => null);
    const guard = health ? healthGuard(health, saved) : undefined;
    const now = new Date().toISOString();
    const profile = saved.plan.scientific ? saved.plan.profile : { ...saved.plan.profile, readiness: undefined };
    if (!health || guard?.stop || guard?.hold
      || saved.plan.scientific && safetyBlocksTraining(evaluateSafety(withReadiness(profile, guardedReadiness(undefined, guard, now)), [], today, now).state)) hold = "paused";
    else if (guard?.returnPhase && next && isDemandingUnit(next)) hold = "easy_only";
  }
  const week = next ? weeks.find((item) => item.workouts.some((workout) => workout.id === next.id)) : undefined;
  return {
    eventName: saved.plan.profile.eventName,
    eventDate: saved.plan.profile.eventDate,
    hold,
    returnCheckDue: (activities) => !hold && Boolean(next) && returnHintDue(saved, activities, new Date().toISOString()),
    reassessmentDue: (activities) => !hold && Boolean(next) && planReassessment({ state: saved, activities, now: new Date().toISOString() }).required,
    next: next ? {
      id: next.id,
      date: next.date,
      title: localizePekiWorkoutText(next.title, locale),
      load: next.distanceKm > 0 ? formatPlannedKm(next) : next.durationMinutes ? formatShortDuration(next.durationMinutes) : "",
      weekNumber: week?.number ?? next.week,
      weekCount: weeks.length,
      phase: week ? localizePekiPhase(week.phase, locale) : "",
    } : null,
  };
}
