import type { PekiPlan } from "../../../shared/domain/peki/pekiEngine.ts";
import { goalKey } from "../../../shared/domain/peki/scientific/planner.ts";
import type { FoundationContext } from "../../../shared/domain/peki/scientific/runningFoundations.ts";
import {
  goalCapacity, goalTime, package1DisplayGate, PACKAGE1_PROPOSALS, shortHistory, todayCorridor, type GoalTimeResult,
} from "../../../shared/domain/peki/scientific/package1.ts";
import { formatLocaleDate, formatShortDuration, t, tFormat, type TranslationKey } from "../../i18n/i18n";
import { formatDurationSeconds } from "./pekiDisplay";

/**
 * Package 1 (decision template §5.1): informative Coach Peki assessments of a stored scientific plan. Each section is
 * shown only when the scientific mode is active, its building block is approved and enabled, and the wording is
 * approved (MED-19); see package1DisplayGate. In this version no approval is documented, so nothing renders. The panel
 * never changes the plan, a dose, a pace, the deload or the taper.
 *
 * `approvals` exists for tests only; the app never passes it, so production uses the documented approvals in code.
 */
type Props = { plan: PekiPlan; scientificActive: boolean; approvals?: FoundationContext };

const reasonKey: Record<NonNullable<GoalTimeResult["reason"]>, TranslationKey | null> = {
  NO_GOAL_TIME: null,
  NO_REFERENCE: "P1 reason NO_REFERENCE",
  NOT_A_RACE_RESULT: "P1 reason NOT_A_RACE_RESULT",
  REFERENCE_TOO_OLD: "P1 reason REFERENCE_TOO_OLD",
  REFERENCE_TOO_SHORT: "P1 reason REFERENCE_TOO_SHORT",
  NO_HM_REFERENCE: "P1 reason NO_HM_REFERENCE",
  NO_DOCUMENTED_HISTORY: "P1 reason NO_DOCUMENTED_HISTORY",
  NO_DOCUMENTED_VOLUME: "P1 reason NO_DOCUMENTED_VOLUME",
  CAPACITY_NOT_SUFFICIENT: "P1 reason CAPACITY_NOT_SUFFICIENT",
  UNSUPPORTED_DISTANCE: "P1 reason UNSUPPORTED_DISTANCE",
};
const distanceText = (km: number) => Math.abs(km - 21.0975) < 0.01 ? t("Half marathon") : Math.abs(km - 42.195) < 0.01 ? t("Marathon") : `${km} km`;
const time = (minutes: number) => formatDurationSeconds(Math.round(minutes * 60));
/** Estimates in whole minutes only (no seconds, no false precision). */
const estimate = (minutes: number) => formatShortDuration(minutes);
const day = (d: string) => formatLocaleDate(d + "T00:00:00Z", { day: "numeric", month: "short", year: "numeric" });

export function PekiPackage1Panel({ plan, scientificActive, approvals = {} }: Props) {
  if (!plan.scientific) return null;
  const visible = (key: Parameters<typeof package1DisplayGate>[0]) => package1DisplayGate(key, scientificActive, approvals).visible;
  const history = visible("short_history") ? shortHistory(plan, approvals) : null;
  const capacity = visible("goal_capacity_check") ? goalCapacity(plan, approvals) : null;
  const goal = visible("goal_time_check") ? goalTime(plan, approvals) : null;
  const corridor = visible("progression_corridor") ? todayCorridor(plan, approvals) : null;
  const sections = [
    history?.status === "enabled" ? <section key="data" data-testid="p1-data" data-class={history.dataClass}>
      <h4>{t("P1 data title")}</h4>
      <p>{history.dataClass === "D" ? tFormat("P1 data D", { weeks: history.observedWeeks }) : history.dataClass === "S" ? t("P1 data S") : t("P1 data A")}</p>
      {history.reason === "SELF_REPORT_CONTRADICTED" && <p className="cp-muted">{t("P1 data A contradicted")}</p>}
    </section> : null,
    capacity?.status === "enabled" && capacity.state !== "not_assessed" ? (() => {
      const g = goalKey(plan.profile.distanceKm);
      const threshold = g ? PACKAGE1_PROPOSALS.capacity[g] : undefined;
      return <section key="capacity" data-testid="p1-capacity" data-state={capacity.state}>
        <h4>{t("P1 capacity title")}</h4>
        <p>{t(capacity.state === "sufficient" || capacity.state === "reachable" ? "P1 capacity sufficient" : capacity.state === "future_possible" ? "P1 capacity future" : "P1 capacity not yet")}</p>
        {threshold && <p className="cp-muted">{tFormat("P1 capacity values", { long: threshold.longRunMinutes, weekly: threshold.weeklyMinutes, planLong: capacity.planLongRunMinutes ?? 0, current: capacity.weeklyMinutes ?? 0 })}</p>}
      </section>;
    })() : null,
    goal?.status === "enabled" && goal.category !== "not_given" ? <section key="goal" data-testid="p1-goal" data-category={goal.category}>
      <h4>{t("P1 goal title")}</h4>
      {goal.category === "not_assessable" ? <p><b>{t("P1 goal not assessable")}</b>{goal.reason && reasonKey[goal.reason] ? " · " + t(reasonKey[goal.reason]!) : ""}</p> : <>
        <p><b>{t(goal.category === "ambitious" ? "P1 goal ambitious" : "P1 goal plausible")}</b>{" · "}
          {tFormat("P1 goal estimate", { time: estimate(goal.estimateMinutes ?? 0), goal: time(plan.profile.goalTimeMinutes ?? 0) })}</p>
        {goal.reference && <p className="cp-muted" data-testid="p1-goal-reference" data-verified="false">
          {tFormat("P1 goal reference", { distance: distanceText(goal.reference.distanceKm), time: time(goal.reference.timeMinutes), date: day(goal.reference.date) })}</p>}
        <p className="peki-p1-uncertainty" data-testid="p1-goal-uncertainty" role="note">{goal.model === "vickers_vertosick_model1"
          ? tFormat("P1 goal uncertainty marathon", { time: estimate(goal.estimateMinutes ?? 0) }) : t("P1 goal uncertainty riegel")}</p>
        {goal.requiresLongRunGrowthNote && <p className="cp-muted">{t("P1 goal long run note")}</p>}
      </>}
    </section> : null,
    corridor?.status === "enabled" ? <section key="long" data-testid="p1-long" data-next={corridor.nextStep}>
      <h4>{t("P1 long title")}</h4>
      {corridor.nextStep === "none" ? <p>{t("P1 long none")}</p> : <>
        <p>{tFormat("P1 long plan", { minutes: corridor.planLongRunMinutes })}</p>
        <p className="cp-muted">{t(corridor.nextStep === "no_step_at_this_level" ? "P1 long level" : "P1 long checked")}</p>
      </>}
    </section> : null,
  ].filter(Boolean);
  if (!sections.length) return null;
  return <details className="peki-explain peki-p1" data-testid="peki-package1" open>
    <summary>{t("P1 title")}</summary>
    <p className="cp-muted">{t("P1 intro")}</p>
    {sections}
  </details>;
}
