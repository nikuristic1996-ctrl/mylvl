import { CpButton } from "../../components/cp/ui";
import type { PekiPlan, TrainingWeek } from "../../../shared/domain/peki/pekiEngine.ts";
import { explainPlan, explainWeek, type DataGap, type MissingCause } from "../../../shared/domain/peki/scientific/explain.ts";
import { weekday } from "../../../shared/domain/peki/scientific/calendar.ts";
import type { AdditionalLoadSource } from "../../../shared/domain/peki/scientific/additionalLoad.ts";
import { t, tFormat, type TranslationKey } from "../../i18n/i18n";
import { reasonLabels } from "./scientificDisplay";
import { extraLoadSummary, loadName } from "./extraLoads";

/**
 * Phase 9.5d.8b.1 (PO-D15 A): why a week of a scientific plan looks the way it does. Everything shown comes from the
 * stored plan (reason codes, dates, profile) and the existing calendar rules; nothing is estimated or changed here.
 * Alternatives lead back to the profile form only, so any change needs a new preview and a confirmation.
 */
type DayLabel = (weekday: number) => string;

const causeKey: Record<MissingCause, TranslationKey> = {
  calendar_conflict: "Explain cause calendar conflict",
  week_budget: "Explain cause week budget",
  taper: "Explain cause taper",
  deload: "Explain cause deload",
  base_level: "Explain cause base level",
  quality_phase: "Explain cause quality phase",
  readiness: "Explain cause readiness",
  no_run_days: "Explain cause no run days",
};
export const dataGapKey: Record<DataGap, TranslationKey> = {
  pace_reference: "Explain data pace reference",
  history_partial: "Explain data history partial",
  self_reported_basis: "Explain data self reported",
  readiness_unknown: "Explain data readiness",
  baseline_required: "Explain data baseline",
  preparation_gap: "Explain data preparation gap",
  duplicates: "Explain data duplicates",
};
const kindWhy: Record<"easy" | "quality" | "long", TranslationKey> = {
  easy: "Explain why easy",
  long: "Explain why long",
  quality: "Explain why quality",
};
const kindName: Record<"easy" | "quality" | "long", TranslationKey> = { easy: "Easy run", long: "Long run", quality: "Quality session" };

type WeekProps = { plan: PekiPlan; week: TrainingWeek; dayLabel: DayLabel; onAdjust?: () => void };

export function PekiWeekExplanation({ plan, week, dayLabel, onAdjust }: WeekProps) {
  const info = explainWeek(plan, week);
  if (!info) return null;
  const dayOf = (date: string) => dayLabel(weekday(date));
  const loadsText = (sources: AdditionalLoadSource[]) => sources.map((s) => loadName(s, plan.profile.otherSportLabel)).join(", ");
  const runDayAlternatives = info.alternatives.filter((a): a is Extract<typeof a, { kind: "add_run_day" }> => a.kind === "add_run_day");
  return <details className="peki-explain" data-testid="peki-week-explanation">
    <summary>{t("Why does this week look like this?")}</summary>
    {info.planned.length > 0 && <div><h4>{t("Why these sessions")}</h4><ul>{info.planned.map((item) => {
      const reasons = reasonLabels(item.reasons.filter((r) => r !== "PROVISIONAL"));
      return <li key={item.workoutId}><b>{dayOf(item.date)} · {t(kindName[item.kind])}:</b> {t(kindWhy[item.kind])}{reasons.length ? " " + reasons.join(" ") : ""}</li>;
    })}</ul></div>}
    {info.missing.length > 0 && <div data-testid="peki-explain-missing"><h4>{t("What is missing this week")}</h4><ul>{info.missing.map((item) => <li key={item.item}>
      <b>{item.item === "long" ? t("No long run this week") : t("No quality session this week")}</b>
      {item.causes.length ? <span>{" " + item.causes.map((cause) => t(causeKey[cause])).join(" ")}</span> : <span>{" " + t("Explain cause none")}</span>}
    </li>)}</ul></div>}
    {info.blockedDays.length > 0 && <div data-testid="peki-explain-rules"><h4>{t("Calendar and safety rules this week")}</h4><ul>{info.blockedDays.map((d) => <li key={d.date}>{
      d.rule === "additional_load_day" ? tFormat("{day}: running day with {loads} – no run planned.", { day: dayOf(d.date), loads: loadsText(d.sources) })
        : d.rule === "next_to_additional_load" ? tFormat("{day}: next to {loads} – no demanding run.", { day: dayOf(d.date), loads: loadsText(d.sources) })
          : tFormat("{day}: next to the race – no demanding run.", { day: dayOf(d.date) })}</li>)}</ul></div>}
    {info.dataGaps.length > 0 && <div data-testid="peki-explain-data"><h4>{t("For a more reliable plan")}</h4><ul>{info.dataGaps.map((gap) => <li key={gap}>{t(dataGapKey[gap])}</li>)}</ul></div>}
    {runDayAlternatives.length > 0 && <div data-testid="peki-explain-alternatives"><h4>{t("Possible within the current rules")}</h4><ul>{runDayAlternatives.map((a) => <li key={a.weekday}>
      {tFormat(a.for === "long" ? "With {day} as an additional running day, a long run would fit the calendar rules." : "With {day} as an additional running day, a quality session would fit the calendar rules.", { day: dayLabel(a.weekday) })}</li>)}</ul></div>}
    {onAdjust && (runDayAlternatives.length > 0 || info.dataGaps.length > 0 || info.blockedDays.length > 0) && <div className="peki-explain-actions">
      <p className="cp-muted">{t("Changes apply only through a new preview that you confirm.")}</p>
      <CpButton size="sm" variant="secondary" onClick={onAdjust} data-testid="peki-explain-adjust">{t("Adjust entries and preview")}</CpButton>
    </div>}
  </details>;
}

/** Preview summary: what shapes the new plan (D15, D19 – every influence of additional loads is named). */
export function PekiPlanInfluences({ plan, dayLabel }: { plan: PekiPlan; dayLabel: DayLabel }) {
  const info = explainPlan(plan);
  if (!info) return null;
  const weeks = (list: number[]) => list.join(", ");
  const loads = extraLoadSummary(plan.profile, dayLabel);
  return <div className="peki-notes peki-influences" data-testid="peki-plan-influences">
    <h3>{t("What shapes this plan")}</h3>
    <ul>
      {loads.length ? <li>{tFormat("Known additional loads: {loads}", { loads: loads.join(" · ") })}</li> : <li data-testid="peki-running-only">{t("No additional loads entered: the plan uses your running only.")}</li>}
      {info.runDaysWithAdditionalLoad.length > 0 && <li>{tFormat("Running days with an additional load get no run: {days}", { days: info.runDaysWithAdditionalLoad.map(dayLabel).join(", ") })}</li>}
      {info.weeksWithoutLong.length > 0 && <li>{tFormat("Weeks without a long run: {weeks}", { weeks: weeks(info.weeksWithoutLong) })}</li>}
      {info.weeksWithoutQuality.length > 0 && <li>{tFormat("Weeks without a quality session: {weeks}", { weeks: weeks(info.weeksWithoutQuality) })}</li>}
      {info.calendarConflictWeeks.length > 0 && <li>{tFormat("Weeks with calendar conflicts: {weeks}", { weeks: weeks(info.calendarConflictWeeks) })}</li>}
    </ul>
    {info.dataGaps.length > 0 && <><h4>{t("For a more reliable plan")}</h4><ul>{info.dataGaps.map((gap) => <li key={gap}>{t(dataGapKey[gap])}</li>)}</ul></>}
    <p className="cp-muted">{t("The details for each week are in the plan under «Why does this week look like this?».")}</p>
  </div>;
}
