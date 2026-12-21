import { CpButton } from "../../components/cp/ui";
import { normalizeExperience, type PekiPlan, type TrainingWeek } from "../../../shared/domain/peki/pekiEngine.ts";
import { explainPlan, explainWeek, type DataGap, type MissingCause } from "../../../shared/domain/peki/scientific/explain.ts";
import { weekday } from "../../../shared/domain/peki/scientific/calendar.ts";
import type { AdditionalLoadSource } from "../../../shared/domain/peki/scientific/additionalLoad.ts";
import { performanceStatus, trainingHistory, type HistoryWeekState, type PerformanceReference } from "../../../shared/domain/peki/scientific/dataQuality.ts";
import { formatLocaleDate, t, tFormat, type TranslationKey } from "../../i18n/i18n";
import { formatDurationSeconds } from "./pekiDisplay";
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

const weekStateKey: Record<Exclude<HistoryWeekState, "observed">, TranslationKey> = {
  no_recorded_runs: "History week no recorded runs", before_records: "History week before records", confirmed_break: "History week confirmed break",
};
const referenceKindKey: Record<PerformanceReference["kind"], TranslationKey> = {
  race_best: "Reference kind race_best", training_test: "Reference kind training_test", unspecified: "Reference kind unspecified",
};
const basisSourceKey = { observed: "Basis source observed", combined: "Basis source combined", self_reported: "Basis source self_reported", none: "Basis source none" } as const;
const experienceKey = { beginner: "Experience level beginner", experienced: "Experience level experienced", pro: "Experience level pro" } as const;
const experienceText = (value: string) => { try { return t(experienceKey[normalizeExperience(value as PekiPlan["profile"]["experience"])]); } catch { return value; } };
const shortDate = (day: string) => formatLocaleDate(day + "T00:00:00Z", { day: "numeric", month: "short" });
const distanceText = (km: number) => km === 21.0975 ? t("Half marathon") : km === 42.195 ? t("Marathon") : `${km} km`;

/**
 * Phase 9.5d.8b.2a (RC-08, D20): what the plan is based on. Observed weeks, weeks without recorded runs, weeks before
 * the first recorded run and the user's own details are shown separately; the goal time is shown as a wish, never as
 * current fitness, and performance references with their source and age. No value is estimated here.
 */
export function PekiPlanDataQuality({ plan, open = false }: { plan: PekiPlan; open?: boolean }) {
  const history = trainingHistory(plan);
  const performance = performanceStatus(plan);
  if (!history || !performance) return null;
  const self = history.selfReported;
  const selfItems = [
    self.experience ? tFormat("Experience: {value}", { value: experienceText(self.experience) }) : null,
    self.consistencyWeeks !== undefined ? tFormat("Regular running: {weeks} weeks", { weeks: self.consistencyWeeks }) : null,
    self.weeklyKm ? tFormat("Running per week: {km} km", { km: self.weeklyKm }) : null,
    self.longestKm ? tFormat("Longest recent run: {km} km", { km: self.longestKm }) : null,
  ].filter((item): item is string => Boolean(item));
  return <details className="peki-explain peki-data-quality" data-testid="peki-data-quality" open={open}>
    <summary>{t("Data basis of this plan")}</summary>
    <section data-testid="peki-history">
      <h4>{t("Training history (last 4 weeks)")}</h4>
      <p data-testid="peki-history-observed">{tFormat("{observed} of {window} weeks with recorded runs", { observed: history.observedWeeks, window: history.windowWeeks })}</p>
      <ul>
        {history.weeksWithoutRecordedRuns > 0 && <li>{tFormat("{count} week(s) without recorded runs", { count: history.weeksWithoutRecordedRuns })}</li>}
        {history.weeksBeforeRecords > 0 && <li data-testid="peki-history-before-records">{tFormat("{count} week(s) before your first recorded run (no data)", { count: history.weeksBeforeRecords })}</li>}
        {history.confirmedBreakWeeks > 0 && <li>{tFormat("{count} week(s) of confirmed break", { count: history.confirmedBreakWeeks })}</li>}
      </ul>
      <ol className="peki-history-weeks">{[...history.weeks].reverse().map((week) => <li key={week.index} data-state={week.state}>
        <span>{shortDate(week.from)}–{shortDate(week.to)}</span>{" "}
        <small>{week.state === "observed" ? tFormat("History week observed", { runs: week.runs, minutes: week.minutes }) : t(weekStateKey[week.state])}</small>
      </li>)}</ol>
      <p className="cp-muted">{t(basisSourceKey[history.basisSource])}</p>
      <h4>{t("Your own details (not observed)")}</h4>
      {selfItems.length ? <ul data-testid="peki-history-self">{selfItems.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="cp-muted">{t("No own details entered.")}</p>}
    </section>
    <section data-testid="peki-performance">
      <h4>{t("Goal and current performance")}</h4>
      <p data-testid="peki-goal-time">{performance.goal.goalTimeMinutes
        ? tFormat("Goal time: {time} – your wish for the race. It is not used as current fitness and does not change the sessions.", { time: formatDurationSeconds(performance.goal.goalTimeMinutes * 60) })
        : t("No goal time entered.")}</p>
      {performance.references.length ? <ul data-testid="peki-references">{performance.references.map((r) => <li key={r.id} data-reference-id={r.id} data-used={r.usedForRacePace ? "true" : undefined}>
        {tFormat("Performance reference", { distance: distanceText(r.distanceKm), time: formatDurationSeconds(r.timeMinutes * 60), date: shortDate(r.date), days: r.ageDays, kind: t(referenceKindKey[r.kind]) })}
        {r.usedForRacePace ? <>{" "}<b>{t("Used for the race pace (same distance).")}</b></> : null}
      </li>)}</ul> : <p className="cp-muted" data-testid="peki-no-reference">{t("No performance result entered: sessions use effort (RPE); no race pace is invented.")}</p>}
      <p className="cp-muted" data-testid="peki-goal-assessment-locked">{t("Goal assessment (realistic or ambitious) is not available yet: it awaits the expert approval.")}</p>
    </section>
  </details>;
}
