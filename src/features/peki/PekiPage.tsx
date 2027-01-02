import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { BarChart3, CalendarCheck, CalendarDays, ChevronRight, Gauge, LayoutDashboard, Sparkles } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { CoachPeki } from "../../components/cp/CoachPeki";
import { CpButton, CpCard, CpInfo, CpProgress, CpTabs, CpWeekDots, type WeekDot } from "../../components/cp/ui";
import { PekiAdaptivePreview } from "./PekiAdaptivePreview";
import "./peki.css";
import type { Activity } from "../../../shared/domain/activity/activity.ts";
import { supabase } from "../../services/supabase";
import { coachAfterWorkout, formatPace, generatePekiPlan, normalizeExperience, raceReadiness, weekCalendar, weeklySummary, normalizePlanCalendar, selectCalendarWeek, adjacentCalendarWeek, type PekiPlan, type PekiProfile, type PekiPerformanceResult, type PlannedWorkout, type RecoveryStatus, type PainStatus } from "../../../shared/domain/peki/pekiEngine.ts";
import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { t, tSafe, tFormat, formatLocaleDate, formatMeasure, formatDurationClock, formatShortDuration, type TranslationKey } from "../../i18n/i18n";
import { estimatedKm, paceBandText, scientificLoadText, reasonLabels } from "./scientificDisplay";
import type { SimulationView } from "./PekiSimulationSummary";
import { PekiQualityQuestion, PekiQualityRecognised, qualityAnswerOf } from "./PekiQualityQuestion";
import type { QualityAnswer } from "../../../shared/domain/peki/scientific/qualityEvidence.ts";
import { developmentInfoOf, PekiPlanTotals, weekEstimateOf } from "./PekiPlanFigures";
import { pacesAt, planEstimate, planPaceTable, type DatedPaces, type UnitEstimate } from "../../../shared/domain/peki/scientific/trainingPace.ts";
import { blockedSafetyState, effectiveSafetyState, readinessPayload, safetyBlocksTraining, requestScientificPreview, scientificErrorText, scientificProfilePayload, useScientificAccess } from "./scientificServer";
import { PekiPilotCard } from "./PekiPilotCard";
import { PekiReadOnlyPlan } from "./PekiReadOnlyPlan";
import { breakAnswerKey } from "./breakAnswer";
import { PekiKindMarker } from "./PekiKindMarker";
import { evaluateSafety, withReadiness } from "../../../shared/domain/peki/scientific/safety.ts";
import type { SafetyState } from "../../../shared/domain/peki/scientific/types.ts";
import { deriveObservedTraining } from "../../../shared/domain/peki/pekiObservedTraining.ts";
import { PekiPersonalPlanCard } from "./PekiPersonalPlanCard";
import { planReassessment } from "../../../shared/domain/peki/scientific/personalPlan.ts";
import { PekiPlanUpgradeCard } from "./PekiPlanUpgradeCard";
import { PekiHealthCard, PekiHealthGateNote, PekiHealthNotice, PekiPendingStopNotice, safetyText } from "./PekiHealthCard";
import { reportCheckIn, usePekiHealth } from "./pekiHealth";
import { healthGateOf } from "./healthGate";
import { hasPendingStop, usePendingStop } from "./pendingStop";
import { guardedReadiness, healthClosedOn, healthGuard, painReportedAfterRun, isDemandingUnit, NO_HEALTH } from "../../../shared/domain/peki/scientific/health.ts";
import { PekiPackage2Card } from "./PekiPackage2Card";
import { returnHintDue } from "../../../shared/domain/peki/scientific/protection.ts";
import { relevantBreak, type BreakReason } from "../../../shared/domain/peki/scientific/stage3.ts";
import { emptyCheckIn, PekiCheckInFields, usePreviewTicket } from "./PekiCheckInFields";
import { PekiProgressionCard } from "./PekiProgressionCard";
import { PekiPacingCard } from "./PekiPacingCard";
import { pekiCopy as copy, localizePekiEngineText as localizeEngine, localizePekiPhase as phaseName, localizePekiWorkoutText as localizeWorkoutText } from "../../i18n/pekiCopy";
import { useLanguage } from "../../i18n/i18nProvider";
import { PekiTrainingAnalysis } from "./PekiTrainingAnalysis";
import { PekiMethodology } from "./PekiMethodology";
import { PekiRaceForecastPanel } from "./PekiRaceForecastPanel";
import { PekiBenchmarkForm } from "./PekiBenchmarkForm";
import type { SessionScope } from "../../state/sessionScope.ts";
import { planActionMessages, usePekiCoachState } from "./usePekiCoachState";
import { analyzePekiTraining } from "../../../shared/domain/peki/pekiAnalysis.ts";
import { recommendPekiPaces } from "../../../shared/domain/peki/pekiPace.ts";
import { observePekiPaces } from "../../../shared/domain/peki/pekiObservedPace.ts";
import { classifyPekiRun, pekiAddDays, selectRunsOf } from "../../../shared/domain/peki/pekiRunEligibility.ts";
import { formatDurationSeconds, formatPaceSeconds, formatKm, formatPlannedKm, shownWeekKm, splitPlanWarnings, workoutGuide, workoutPaceSourceKey } from "./pekiDisplay";
import { adjustedEffort, paceChanges } from "./currentTarget";
import { PekiPaceTiles, zoneLabels } from "./PekiTrainingPaces";
import { canLinkRun, linkedActivityIds, notDoneWorkouts, scientificGarminLinkHeldBack, suggestWorkoutMatches } from "../../../shared/domain/peki/pekiWorkoutMatching.ts";
import { checkWeeklyVolume, volumeNoteMode, type VolumeNoteMode } from "../../../shared/domain/peki/pekiVolumeCheck.ts";
import { canMarkMissed, canUndoMissed, markWorkoutMissed, undoWorkoutMissed, PekiPlanActionError } from "../../../shared/domain/peki/pekiPlanActions.ts";
import { isLegacyAdaptablePlan } from "../../../shared/domain/peki/pekiAdaptation.ts";
import { undoableRevisions } from "../../../shared/domain/peki/scientific/server.ts";
import { isPlanChangeRecord, latestPlanChange, type AdaptationEventRow } from "./planChanges";
import { PekiPlanChange } from "./PekiPlanChange";
import { scrollBehavior } from "../../components/cp/motion";
import { PekiPlanDataQuality, PekiPlanInfluences, PekiRunningOnlyNote, PekiWeekExplanation } from "./PekiPlanExplanation";
import { PekiPackage1Panel } from "./PekiPackage1Panel";
import { PekiActualRun, PekiWorkoutStructure, runFigures } from "./PekiWorkoutStructure";
import { PekiWeekOverview, PekiWeekTags } from "./PekiWeekOverview";
import { workoutStructure } from "./workoutStructure";
import { weekOverview } from "./weekOverview";
import { tt } from "../../i18n/pekiTrainingCopy";

type Saved = SavedPekiState;
type Props = { scope: SessionScope; activities: Activity[] };
type Locale = "de" | "en";
type CpView = "overview" | "plan" | "analysis" | "forecast" | "adaptive";
const cpViews: CpView[] = ["overview", "plan", "analysis", "forecast", "adaptive"];
const days = [1, 2, 3, 4, 5, 6, 0];
const blank: PekiProfile = { eventName: "", eventDate: "", distanceKm: 10, currentWeeklyKm: 0, recentLongestKm: 0, experience: "beginner", trainingDays: [], performanceResults: [], longRunDay: undefined, recoveryBaseline: undefined, automaticAdaptationEnabled: false };
const km = formatKm;
const benchmarkDistances: PekiProfile["distanceKm"][] = [5, 10, 21.0975, 42.195];
function resultFor(form: PekiProfile, distanceKm: PekiProfile["distanceKm"]) {
  const existing = form.performanceResults?.find((item) => item.distanceKm === distanceKm);
  if (existing) return existing;
  if (form.performanceDistanceKm === distanceKm && form.performanceTimeMinutes && form.performanceDate) {
    return { distanceKm, timeMinutes: form.performanceTimeMinutes, date: form.performanceDate, kind: "race_best" as const, source: "self_reported" as const };
  }
  return undefined;
}
function workoutLoadText(workout: PlannedWorkout, estimate?: UnitEstimate | null) {
  const scientific = scientificLoadText(workout, estimate);
  if (scientific) return scientific;
  if (workout.distanceKm > 0) return formatPlannedKm(workout);
  return workout.durationMinutes ? formatShortDuration(workout.durationMinutes) : t("Time-based session");
}
const localDay = () => {
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Zurich" }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return p.year + "-" + p.month + "-" + p.day;
};
const dayLabel = (day: number, locale: Locale) => new Intl.DateTimeFormat(locale === "de" ? "de-CH" : "en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + day)));

const dateText = (date: string, _locale: Locale) => formatLocaleDate(date + "T00:00:00Z", { day: "numeric", month: "short", year: "numeric" });
/** Phase 8.4d: day of month for the compact day rows ("14.12." / "14/12"). */
const dayNumber = (date: string) => formatLocaleDate(date + "T00:00:00Z", { day: "numeric", month: "numeric", timeZone: "UTC" });
/** Phase 8.4d: day and month only, for dates inside the current plan year (week rows, next session). */
const shortDate = (date: string) => formatLocaleDate(date + "T00:00:00Z", { day: "numeric", month: "short", timeZone: "UTC" });
/**
 * Phase 8.4d: Coach Peki speaks in at most two sentences. A longer message keeps every sentence: the rest opens
 * with "More" (nothing is dropped or reworded).
 */
function CoachText({ text }: { text: string }) {
  const sentences = text.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g)?.map((item) => item.trim()).filter(Boolean) ?? [text];
  if (sentences.length <= 2) return <p>{text}</p>;
  return <>
    <p>{sentences.slice(0, 2).join(" ")}</p>
    <details className="cp-more"><summary>{t("More")}</summary><p>{sentences.slice(2).join(" ")}</p></details>
  </>;
}

const volumeNote: Record<VolumeNoteMode, TranslationKey> = { unchanged: "Volume note unchanged", plan_check: "Volume note plan_check", weekly_review: "Volume note weekly_review" };
export function PekiPage({ scope, activities }: Props) {
  const uid = scope.userId ?? undefined;
  const { locale: appLocale } = useLanguage();
  const locale: Locale = appLocale === "de-CH" ? "de" : "en";
  const c = copy[locale];
  const painText: Record<PainStatus, string> = { none: c.none, mild: c.mild, affects_workout: c.affects };
  const recoveryText: Record<RecoveryStatus, string> = { fresh: c.fresh, normal: c.normal, tired: c.tired, very_tired: c.veryTired };
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<PekiProfile>(blank);
  const [step, setStep] = useState(0);
  const [pendingPlan, setPendingPlan] = useState<PekiPlan | null>(null);
  const [checkInSafety, setCheckInSafety] = useState<{ planId: string | undefined; day: string; state: SafetyState } | null>(null);
  const [selectedWeekNumber, setSelectedWeekNumber] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [activeWorkout, setActiveWorkout] = useState("");
  const [activityId, setActivityId] = useState("");
  // Feedback starts empty: nothing is saved until the user chose each value (Phase 6.16).
  const [rpe, setRpe] = useState<number | null>(null);
  const [recovery, setRecovery] = useState<RecoveryStatus | null>(null);
  const [pain, setPain] = useState<PainStatus | null>(null);
  const [quality, setQuality] = useState<QualityAnswer | null>(null);
  const [showMethodology, setShowMethodology] = useState(false);
  // Phase 8.2: CP main view ("coach") and the analysis & forecast sub view (?view=analysis). Both panels stay
  // mounted, so loading, the automatic review triggers and forecast snapshots behave exactly as before.
  // Phase 8.4b: an overview plus four areas (?view=plan|analysis|forecast|adaptive). Every panel stays mounted and
  // is only hidden, so the adaptive coach, its status calls and the forecast snapshot run exactly once.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedView = searchParams.get("view");
  const view: CpView = cpViews.includes(requestedView as CpView) ? requestedView as CpView : "overview";
  // The element to scroll to and the view it belongs to. The view follows the URL in a later render than this state, so
  // the scroll waits until that view is shown; changing the view again drops it.
  const [scrollTarget, setScrollTarget] = useState<{ id: string; view?: CpView } | null>(null);
  const setView = (next: CpView) => { setScrollTarget(null); setSearchParams(next === "overview" ? {} : { view: next }, { replace: true }); };
  useEffect(() => {
    if (!scrollTarget || (scrollTarget.view && scrollTarget.view !== view)) return;
    const frame = requestAnimationFrame(() => { document.getElementById(scrollTarget.id)?.scrollIntoView({ behavior: scrollBehavior(), block: "start" }); setScrollTarget(null); });
    return () => cancelAnimationFrame(frame);
  }, [scrollTarget, view]);
  // Phase 9.5d.5: the scientific engine (2.0.0) is used only when the server says so (global pilot mode, a per-account
  // grant and the user's opt-in). Plans are computed and stored on the server; the default stays engine 1.1.0.
  const scientific = useScientificAccess(scope);
  const scientificActive = scientific.active;
  const [pendingRequestId, setPendingRequestId] = useState<string | null>(null);
  // As in the scientific cards: a plan preview belongs to the check-in it was requested with. Dropping it also makes an
  // answer still on its way worthless, so only a new preview calculated by the server can be confirmed.
  const previewTicket = usePreviewTicket();
  const dropPreview = () => { previewTicket.invalidate(); setPendingPlan(null); setPendingRequestId(null); };
  /** Answers the server's safety check uses (check-in, usual recovery, limitation). Legacy plans keep their behaviour. */
  const changeSafetyInput = (patch: Partial<PekiProfile>) => { if (scientificActive) dropPreview(); setForm({ ...form, ...patch }); };
  const { saved, setSaved, loading, loadedFor, saving, error, setError, persist, completeLinkedWorkout, confirmScientific } = usePekiCoachState({
    scope,
    loginMessage: c.login,
    onLoaded: (row) => {
      const oldProfile = row.plan.profile;
      setForm({ ...blank, ...oldProfile, performanceResults: oldProfile.performanceResults ?? [], experience: normalizeExperience(oldProfile.experience) });
    },
    onSaved: () => { setEditing(false); dropPreview(); setNotice(c.savedNotice); },
  });
  // E10–E12: a saved stop outlives the check-in and the page visit; it also applies after leaving the pilot.
  const healthEnabled = scientific.enabledBuild || Boolean(saved?.plan.scientific);
  const healthState = usePekiHealth(scope, healthEnabled);
  // A ticked stop the server has not confirmed yet: every training action on this page is locked and open previews are
  // dropped. The account-wide protection starts only when the server has saved it.
  const pendingStop = usePendingStop(scope);
  const locked = pendingStop.pending !== null;
  useEffect(() => { if (locked) dropPreview(); }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps
  const healthGate = healthGateOf(healthEnabled, healthState.health, locked);
  const confirmServerPreview = async (requestId: string) => hasPendingStop(scope.userId) ? "medical_stop" : confirmScientific(requestId);
  // Pain that affected the last run (workout feedback) becomes a saved entry, so it can be confirmed as gone later.
  const painToRecord = Boolean(saved?.plan.scientific && healthState.health && !healthState.health.open.some((e) => e.kind === "pain") && painReportedAfterRun(saved, healthState.health));
  const refreshHealth = healthState.refresh;
  useEffect(() => {
    if (painToRecord) void reportCheckIn(scope, { complaints: "affects_running" }).then((ok) => { if (ok) void refreshHealth(); });
  }, [painToRecord, scope, refreshHealth]);
  // Running Only (E-K1): there are no additional-load inputs and no confirmation of stored loads any more. Historical
  // multisport fields of an older profile are neither shown nor required; the engines ignore them.
  const startEdit = (target: number) => {
    setEditing(true); setStep(target); dropPreview();
    setScrollTarget({ id: "peki-builder" });
  };
  function toggle(field: "trainingDays", day: number, on: boolean) {
    const values = form[field] ?? [];
    setForm({ ...form, [field]: on ? [...values, day] : values.filter((value) => value !== day) });
  }
  async function createOnServer(results: PekiPerformanceResult[]) {
    dropPreview();
    const wanted = previewTicket.begin();
    const reply = await requestScientificPreview(scope, "create", {
      profile: scientificProfilePayload({ ...form, performanceResults: results }),
      ...(readinessPayload(form.readiness) ? { readiness: readinessPayload(form.readiness) } : {}),
    }).catch(() => null);
    if (readinessPayload(form.readiness)) void healthState.refresh();
    if (!wanted()) { if (reply?.body.error === "not_enabled") void scientific.refresh(); return; }
    if (!reply) { setError(t("Could not build a plan.")); return; }
    const body = reply.body;
    if (reply.status !== 200) {
      const code = typeof body.error === "string" ? body.error : "";
      if (code === "not_enabled") void scientific.refresh();
      setError(tSafe(scientificErrorText[code] ?? "Could not build a plan.")); return;
    }
    if (body.status === "preview" && body.plan && typeof body.requestId === "string") {
      setPendingPlan(body.plan as PekiPlan); setPendingRequestId(body.requestId); return;
    }
    if (body.status === "blocked") { setError(safetyText(blockedSafetyState(body.safety), body.cause as "warning_signs" | "illness" | undefined)); return; }
    if (body.status === "needsInput") {
      setError(Array.isArray(body.missing) && body.missing.includes("runningBase")
        ? t("Coach Peki needs a few confirmed runs or a current check-in before it can plan safely. Log recent runs or answer the check-in.")
        : t("Coach Peki needs a goal distance (5 km, 10 km, half marathon or marathon), a future event date and at least one running day."));
      return;
    }
    // Personal development plan: say what is missing instead of a general failure.
    const reasons = Array.isArray(body.reasons) ? body.reasons : [];
    if (body.status === "not_allowed" && reasons.includes("NO_RUNS_RECORDED")) { setError(t("Personal plan needs runs")); return; }
    if (body.status === "not_allowed" && reasons.includes("RETURN_NOT_APPROVED")) { setError(t("Personal plan after break")); return; }
    if (body.status === "locked") { void scientific.refresh(); setError(t("Personal plan locked")); return; }
    setError(t("Could not build a plan."));
  }
  function create(event: FormEvent) {
    event.preventDefault(); setError(""); setPendingRequestId(null);
    try {
      const today = localDay();
      const results = benchmarkDistances.map((distanceKm) => resultFor(form, distanceKm)).filter((item): item is PekiPerformanceResult => Boolean(item && item.timeMinutes > 0 && item.date));
      const mostRecent = [...results].sort((a, b) => b.date.localeCompare(a.date))[0];
      const observedTraining = deriveObservedTraining(activities, today);
      if (locked) return;
      if (scientificActive) {
        void createOnServer(results).catch(() => setError(t("Could not build a plan.")));
        return;
      }
      // A saved stop, fever or pain also applies to a plan of the previous engine; an unknown status is no "no stop".
      if (healthGate !== "clear") return;
      setPendingPlan(generatePekiPlan({
        ...form, performanceResults: results,
        performanceDistanceKm: mostRecent?.distanceKm ?? form.performanceDistanceKm,
        performanceTimeMinutes: mostRecent?.timeMinutes ?? form.performanceTimeMinutes,
        performanceDate: mostRecent?.date ?? form.performanceDate,
        observedTraining, today,
      }));
    }
    catch (generationError) { setError(generationError instanceof Error ? generationError.message : t("Could not build a plan.")); }
  }
  async function confirmPlan() {
    if (!pendingPlan) return;
    if (pendingRequestId) {
      // Server plan: confirmation commits the copy stored at preview time (only the request id is sent).
      const code = await confirmServerPreview(pendingRequestId);
      if (code && code !== "session_changed" && code !== "failed") { setPendingPlan(null); setPendingRequestId(null); }
      if (code === "not_enabled") void scientific.refresh();
      return;
    }
    // Previous engine: only with a known, open-entry-free status. The database refuses the save as well (second tab).
    if (healthGate !== "clear") return;
    const next: Saved = { schemaVersion: 1, plan: pendingPlan, history: saved ? [...(saved.history ?? []), saved.plan] : [] };
    try { await persist(next); } catch { void healthState.refresh(); /* error displayed */ }
  }
  const runs = useMemo(() => activities.filter((activity) => activity.type.toLowerCase() === "running" && !["rejected_or_demo", "unresolved_duplicate"].includes(classifyPekiRun(activity).reason ?? "")), [activities]);
  const analysisProfile = editing ? form : saved?.plan.profile ?? form;
  const analysis = useMemo(() => analyzePekiTraining(activities, saved?.plan), [activities, saved?.plan]);
  const paces = useMemo(() => recommendPekiPaces(analysisProfile, activities, saved?.plan, analysis.generatedAt), [analysisProfile, activities, saved?.plan, analysis.generatedAt]);
  const observed = useMemo(() => observePekiPaces(activities, saved?.plan, analysis.generatedAt), [activities, saved?.plan, analysis.generatedAt]);
  const storedWeeks = saved?.plan.weeks ?? [];
  const weeks = useMemo(() => normalizePlanCalendar(storedWeeks), [storedWeeks]);
  const today = localDay();
  const current = selectCalendarWeek(weeks, today);
  const selected = selectCalendarWeek(weeks, today, selectedWeekNumber);
  useEffect(() => { if (current && (selectedWeekNumber === null || !weeks.some((week) => week.number === selectedWeekNumber))) setSelectedWeekNumber(current.number); }, [current?.number, selectedWeekNumber, weeks.length]);
  // Phase 9.5d: «Let's go» on Home links to ?view=plan&workout=<id>. Once the plan is loaded, the workout's week is
  // shown, the workout is highlighted with its details open and scrolled into view; the parameter is then dropped.
  const requestedWorkout = searchParams.get("workout");
  const [focusedWorkout, setFocusedWorkout] = useState("");
  // Phase 9.5e: the day shown under the week dots of the overview (default: today, else the first training day).
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  // Phase 9.5f (C5): the adjustment history the adaptive view loads once, kept per sign-in for the overview.
  const [adaptationEvents, setAdaptationEvents] = useState<{ generation: number; rows: AdaptationEventRow[] }>({ generation: scope.generation, rows: [] });
  // The answer belongs to one sign-in, one plan and one break. Anything else reads as "unspecified" (careful return).
  const [breakAnswer, setBreakAnswer] = useState<{ key: string; reason: BreakReason } | null>(null);
  const [focusEvent, setFocusEvent] = useState<{ id: string; nonce: number } | null>(null);
  useEffect(() => {
    if (!requestedWorkout || !saved) return;
    const workout = saved.plan.weeks.flatMap((week) => week.workouts).find((item) => item.id === requestedWorkout);
    setSearchParams({ view: "plan" }, { replace: true });
    if (!workout) return;
    const target = selectCalendarWeek(weeks, workout.date);
    if (target) setSelectedWeekNumber(target.number);
    setFocusedWorkout(workout.id);
    setScrollTarget({ id: `peki-workout-${workout.id}`, view: "plan" });
  }, [requestedWorkout, saved]); // eslint-disable-line react-hooks/exhaustive-deps
  // Runs linked to a replaced plan stay with it: they are never offered for a second session.
  const linked = new Set([saved?.plan, ...(saved?.history ?? [])].flatMap((plan) => [...linkedActivityIds(plan)]));
  // Linkable runs come from the shared eligibility selection: unresolved or possible
  // duplicates are never offered, and Garmin history imports without EXP are included.
  const linkableRuns = useMemo(() => selectRunsOf(saved?.plan)(activities, { from: pekiAddDays(today, -42), to: today }).used
    .map(({ activity }) => activity).filter((activity) => !linked.has(activity.id) && !scientificGarminLinkHeldBack(saved?.plan, activities, activity.id))
    .sort((a, b) => b.date.localeCompare(a.date)), [activities, today, saved?.plan]);
  const matches = useMemo(() => suggestWorkoutMatches(saved?.plan, activities, today, saved?.history), [saved, activities, today]);
  const notDone = useMemo(() => notDoneWorkouts(saved?.plan, activities, today, saved?.history), [saved, activities, today]);
  const volumeChecks = useMemo(() => checkWeeklyVolume(saved?.plan, activities, today).filter((item) => item.clearlyOver), [saved?.plan, activities, today]);
  const workoutById = new Map(storedWeeks.flatMap((week) => week.workouts).map((workout) => [workout.id, workout]));
  function openReflection(workoutId: string, runId = "") {
    setActiveWorkout(workoutId); setActivityId(runId); setRpe(null); setRecovery(null); setPain(null); setQuality(null);
  }
  const next = storedWeeks.flatMap((week) => week.workouts).find((workout) => workout.status === "planned" && workout.date >= today && workout.kind !== "race");
  async function finish(workout: PlannedWorkout) {
    if (!saved || rpe === null || recovery === null || pain === null) return;
    const run = activityId ? linkableRuns.find((activity) => activity.id === activityId) : undefined;
    if (activityId && (!run || !canLinkRun(saved.plan, activities, activityId, workout.id, today, saved.history))) {
      setError(t("Could not securely link the run.")); return;
    }
    const isGarminHistory = Boolean(run?.id.startsWith("garmin-import:"));
    const stamp = new Date().toISOString(), answered = qualityAnswerOf(workout, Boolean(saved.plan.scientific?.development), quality);
    const advice = coachAfterWorkout({ planned: workout, activity: run ? { id: run.id, date: run.date, distanceKm: run.distance, durationMinutes: run.duration, type: run.type } : undefined, rpe, recovery, pain });
    const nextPlan: PekiPlan = { ...saved.plan, weeks: storedWeeks.map((week) => ({ ...week, workouts: week.workouts.map((item) => item.id === workout.id ? { ...item, status: "completed" as const, linkedActivityId: run?.id, feedback: { rpe, recovery, pain, ...answered, savedAt: stamp } } : item) })), adjustments: [...saved.plan.adjustments, { id: crypto.randomUUID(), createdAt: stamp, reason: advice.action, change: advice.message }] };
    const nextState: Saved = { schemaVersion: 1, plan: nextPlan, history: saved.history ?? [] };
    if (run && !isGarminHistory && supabase) {
      // A MYLVL activity: the locked server RPC records the link (unique per activity and workout).
      if (await completeLinkedWorkout(run.id, workout.id, { rpe, recovery, pain, ...answered })) setNotice(t("Run linked · no additional EXP."));
    } else {
      // Self-reported, or a Garmin history import (no MYLVL activity row, never EXP): saved in the
      // user's own plan document with the existing version check against concurrent changes.
      try { await persist(nextState); if (isGarminHistory) setNotice(t("Run linked · no additional EXP.")); }
      catch {
        // Phase 9.5d.6a: a scientific plan's server guard re-checks the Garmin history import; if it refuses (for
        // example a duplicate signal that arrived after loading), nothing is saved and the feedback can be saved
        // without a run. The import keeps counting as training history.
        if (isGarminHistory && !isLegacyAdaptablePlan(saved.plan)) { setError(t("This Garmin run could not be linked to the plan. Nothing was saved. You can save the feedback without a run.")); return; }
      }
    }
    setActiveWorkout(""); setActivityId("");
  }
  async function markMissed(workout: PlannedWorkout) {
    if (!saved) return;
    const stamp = new Date().toISOString();
    const advice = coachAfterWorkout({ planned: workout, missed: true });
    try { await persist(markWorkoutMissed(saved, workout.id, stamp, advice.message, crypto.randomUUID())); }
    catch (actionError) { if (actionError instanceof PekiPlanActionError) setError(tSafe(planActionMessages[actionError.code])); }
  }
  async function undoMissed(workout: PlannedWorkout) {
    if (!saved) return;
    try { await persist(undoWorkoutMissed(saved, workout.id, new Date().toISOString(), crypto.randomUUID())); setNotice(t("The workout is planned again.")); }
    catch (actionError) { if (actionError instanceof PekiPlanActionError) setError(tSafe(planActionMessages[actionError.code])); }
  }
  if (!scope.userId) return <section className="panel peki-box"><h1>{t("CP – Coach Peki")}</h1><p>{c.login}</p></section>;
  if (loading || loadedFor !== uid) return <section className="panel peki-box" role="status">{c.loading}</section>;
  const readiness = saved ? raceReadiness(saved.plan, runs.map((activity) => ({ id: activity.id, date: activity.date, distanceKm: activity.distance, durationMinutes: activity.duration, type: activity.type }))) : null;
  const warnings = pendingPlan?.warnings ?? saved?.plan.warnings ?? [];
  const selectedSummary = selected ? weeklySummary(selected) : null;
  const planWarnings = splitPlanWarnings(warnings);
  /** The one target of a saved session that every view of this page shows. */
  const guideOf = (workout: PlannedWorkout) => workoutGuide(workout, paces, observed, paceChanges(saved?.plan, workout.id));
  const guideView = (workout: PlannedWorkout) => {
    const guide = guideOf(workout);
    const source = workoutPaceSourceKey(guide);
    // A scientific session shows its own ranges in the structure.
    const developed = guide.paceSource === "session";
    if (!guide.rpe && !(guide.pace && guide.zone)) return null;
    return <>
      {guide.rpe ? <span className="peki-workout-guide">{guide.rpe}</span> : null}
      {guide.pace && guide.zone && !developed ? <span className="peki-workout-guide peki-workout-pace" data-testid="peki-workout-pace" data-source={guide.paceSource ?? ""}>{tSafe(zoneLabels[guide.zone])} {formatPaceSeconds(guide.pace.minSecondsPerKm)}–{formatPaceSeconds(guide.pace.maxSecondsPerKm)} {t("min/km")}</span> : null}
      {source && !developed ? <small className="peki-workout-pace-source">{tSafe(source)}</small> : null}
    </>;
  };
  // Phase 9.5d.2: scientific workouts show their segments (time first, CP-RPE per step) and their reason codes.
  // Stage 4: a development plan with a known pace basis shows a range for every part.
  // The kilometres of a saved plan are estimated only where the page already does so (development plans).
  const structureView = (workout: PlannedWorkout, preview?: PekiPlan, dated?: DatedPaces) => {
    const plan = preview ?? saved?.plan, dev = plan?.scientific?.development, table = plan?.scientific && (preview || dev) ? planPaceTable(plan) : undefined, own = pacesAt(dated, workout.date);
    const structure = workoutStructure(workout, { paces: dev && dev.pacing.confidence !== "rough" ? own ?? table : undefined, estimates: table ? { ...table, ...own } : undefined });
    const reasons = reasonLabels(workout.scientific?.reasonCodes);
    return <div className="peki-workout-steps">
      <PekiWorkoutStructure structure={structure} original={workout.scientific ? undefined : localizeWorkoutText(workout.structure, locale)} paceShown={!preview && Boolean(guideOf(workout).pace)} />
      {preview ? null : <PekiActualRun workout={workout} activities={activities} />}
      {reasons.length > 0 && <p className="cp-muted" data-testid="peki-workout-reasons"><b>{tt("why")}:</b> {reasons.join(" · ")}</p>}</div>;
  };
  /** Every week and session of a plan that is only shown (preview): no links, no feedback, no actions. */
  const planWeeks = (plan: PekiPlan, course?: Pick<SimulationView, "pause" | "weeks">) => { const pause = course?.pause, estimate = planEstimate(plan, course?.weeks); return <>{estimate && <PekiPlanTotals plan={plan} estimate={estimate} pause={pause} dated={course?.weeks} />}{plan.weeks.map((week) => <section key={week.number}>
    <h3>{tFormat("Plan week {number}", { number: week.number })} · {phaseName(week.phase, locale)} · {Math.round(week.workouts.reduce((sum, item) => sum + (item.durationMinutes ?? 0), 0))} {t("min")}{pause && week.startsOn >= pause.from && week.startsOn <= pause.to ? " · " + t("Simulation mark pause") : ""}</h3>
    {estimate && <p className="cp-muted" data-testid="peki-week-figures">{weekEstimateOf(estimate, week)}</p>}
    <PekiWeekTags week={weekOverview(week)} />
    <ul>{week.workouts.map((item) => <li key={item.id}><details><summary>{dayLabel(new Date(item.date + "T00:00:00Z").getUTCDay(), locale)} {shortDate(item.date)}: {localizeWorkoutText(item.title, locale)}{item.scientific && item.kind !== "race" ? " · " + workoutLoadText(item, estimate?.unit(item)) : item.durationMinutes ? " · " + item.durationMinutes + " " + t("min") : ""}</summary>
      <p><b>{c.purpose}:</b> {localizeWorkoutText(item.purpose, locale)}</p>{structureView(item, plan, course?.weeks)}</details></li>)}</ul></section>)}</>; };
  // S5 §3 / A-T14: with a stop or hold check-in, today's and future sessions are not offered as a call to action.
  // A plan check-in (warning signs, medical stop, complaints) applies to today's calls to action too: the stricter of
  // the saved profile and today's check-in for this plan wins.
  const nowIso = new Date().toISOString();
  const guard = saved && (saved.plan.scientific || healthState.health) ? healthGuard(healthState.health ?? NO_HEALTH, saved) : undefined;
  const profileSafety = saved && (saved.plan.scientific || guard?.stop || guard?.hold || guard?.returnPhase)
    ? evaluateSafety(saved.plan.scientific ? withReadiness(saved.plan.profile, guardedReadiness(undefined, guard, nowIso)) : { ...saved.plan.profile, readiness: guardedReadiness(undefined, guard, nowIso) }, activities, today, nowIso) : null;
  const todaysCheckIn = checkInSafety && saved?.plan.planId === checkInSafety.planId && checkInSafety.day === today ? checkInSafety.state : null;
  const scientificSafety = profileSafety ? { state: effectiveSafetyState(profileSafety.state, todaysCheckIn), cause: profileSafety.cause } : null;
  // The saved health status could not be read: no call to action for a scientific plan (fail-closed).
  const healthUnknown = Boolean(saved) && healthState.health === null;
  // After a health interruption a demanding session is no call to action either (no automatic return to intensity).
  const returnBlocked = Boolean(guard?.returnPhase && next && isDemandingUnit(next));
  // E7/O4: after a break the careful return is named here as well, not only in an opened plan check. A stop, a hold or an
  // unknown health status comes first. A hint only: the stored plan changes through a confirmed plan check.
  const returnHint = Boolean(saved?.plan.scientific && !pendingStop.pending && !healthUnknown && !(scientificSafety && safetyBlocksTraining(scientificSafety.state)) && returnHintDue(saved, activities, nowIso));
  const closedOn = healthState.health ? healthClosedOn(healthState.health) : undefined;
  // Stage A: a development plan is not continued week by week when the weeks before were not run as planned.
  const reassessment = saved?.plan.scientific?.development ? planReassessment({ state: saved, activities, now: nowIso, ...(closedOn ? { healthClosedOn: closedOn } : {}), ...(guard ? { readiness: guardedReadiness(undefined, guard, nowIso) ?? undefined } : {}) }) : null;
  const ctaNote = pendingStop.pending ? safetyText(pendingStop.pending.warningSigns ? "stopEmergency" : "stopMedical") : scientificSafety && safetyBlocksTraining(scientificSafety.state) ? safetyText(scientificSafety.state, scientificSafety.cause)
    : healthUnknown ? t("Health status unavailable") : returnBlocked ? safetyText("reduced")
      : returnHint && next && isDemandingUnit(next) ? t("Return hint demanding") : reassessment?.required ? t("Reassessment cta") : null;
  // Stage 3: the reason is asked only after a break of at least 14 days; it belongs to this break (its last run).
  const pauseGap = saved?.plan.scientific ? relevantBreak(saved.plan, activities, today) : null;
  const breakKey = saved && pauseGap ? breakAnswerKey(scope, saved.plan, pauseGap) : null;
  const breakReason = pauseGap ? breakKey !== null && breakAnswer?.key === breakKey ? breakAnswer.reason : "unspecified" : undefined;
  const trainingAnalysis = <PekiTrainingAnalysis analysis={analysis} paces={paces} observed={observed} />;
  const legacyPlan = !saved || isLegacyAdaptablePlan(saved.plan);
  const undoablePlanCheck = saved?.plan.scientific && scientificActive ? undoableRevisions(saved.plan)[0] ?? null : null;
  const openPlanCheck = () => { setView("plan"); setScrollTarget({ id: "peki-plan-upgrade", view: "plan" }); };
  const returnCard = (testId: string) => returnHint ? <CpCard className="cp-attention" aria-label={t("Return hint title")} data-testid={testId}>
    <small className="cp-eyebrow">{t("Return hint title")}</small>
    <p>{t("Return hint text")}</p>
    {scientificActive ? <CpButton block onClick={openPlanCheck}>{t("Return hint action")}</CpButton> : null}
  </CpCard> : null;
  const adaptiveCoach = <PekiAdaptivePreview activities={activities} analysis={analysis} plan={saved?.plan} scope={scope} healthGate={healthGate} state={saved} onPersist={persist} onStateUpdated={setSaved}
    onHistory={(rows) => setAdaptationEvents({ generation: scope.generation, rows })} focusEvent={focusEvent}
    planCheckAvailable={scientificActive} undoablePlanCheck={undoablePlanCheck} onOpenPlanCheck={openPlanCheck} />;
  // Phase 9.5f (C5): the newest real plan change for the overview; Coach Peki's message keeps the plain coach notes.
  const lastChange = saved ? latestPlanChange({ plan: saved.plan, events: legacyPlan && adaptationEvents.generation === scope.generation ? adaptationEvents.rows : [],
    legacyAdaptable: legacyPlan, undoablePlanCheck }) : null;
  const openLastChangeUndo = () => {
    if (!lastChange) return;
    if (lastChange.undo === "plan") { openPlanCheck(); return; }
    setView("adaptive");
    if (lastChange.eventId) setFocusEvent({ id: lastChange.eventId, nonce: Date.now() });
  };
  const currentSummary = current ? weeklySummary(current) : null;
  const currentRun = current ? weekOverview(current, { activities }).actual : null;
  const daysToRace = saved ? Math.round((Date.parse(saved.plan.profile.eventDate + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86_400_000) : null;
  const latestAdjustment = saved ? [...saved.plan.adjustments].filter((entry) => !isPlanChangeRecord(entry)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] : undefined;
  // Phase 9.5e: each day shows what happened (done, missed, open, free); today is marked separately.
  const weekDays = current ? weekCalendar(current) : [];
  const dayState = (dayWorkouts: PlannedWorkout[]): WeekDot["state"] => dayWorkouts.some((workout) => workout.status === "completed") ? "done"
    : dayWorkouts.some((workout) => workout.status === "missed" || notDone.has(workout.id)) ? "missed" : dayWorkouts.length ? "planned" : "empty";
  const stateText: Record<WeekDot["state"], string> = { done: t("Done"), missed: t("Missed"), planned: t("Open"), today: t("Open"), empty: c.rests };
  const weekDots: WeekDot[] = weekDays.map((day) => {
    const state = dayState(day.workouts);
    return { key: day.date, label: dayLabel(new Date(day.date + "T00:00:00Z").getUTCDay(), locale), state, today: day.date === today,
      title: `${dateText(day.date, locale)}: ${day.workouts.map((workout) => localizeWorkoutText(workout.title, locale)).join(", ") || c.rests}${state === "empty" ? "" : " · " + stateText[state]}` };
  });
  const shownDay = weekDays.find((day) => day.date === selectedDay) ?? weekDays.find((day) => day.date === today) ?? weekDays.find((day) => day.workouts.length) ?? weekDays[0];
  /** Phase 9.5e: opens one session in the plan: its week, highlighted, details open and scrolled into view. */
  const openWorkout = (workout: PlannedWorkout) => {
    const target = selectCalendarWeek(weeks, workout.date);
    if (target) setSelectedWeekNumber(target.number);
    setFocusedWorkout(workout.id);
    setView("plan");
    setScrollTarget({ id: `peki-workout-${workout.id}`, view: "plan" });
  };
  const statusText = (workout: PlannedWorkout) => workout.status === "completed" ? t("Done") : workout.status === "missed" ? t("Missed") : notDone.has(workout.id) ? t("Not done") : t("Open");
  /** Distance or time as planned; a stored duration is added for distance runs (no new estimate). */
  const savedEstimate = saved?.plan.scientific?.development ? planEstimate(saved.plan) : null;
  const loadOf = (workout: PlannedWorkout) => workoutLoadText(workout, savedEstimate?.unit(workout));
  const rowLoad = (workout: PlannedWorkout) => loadOf(workout) + (workout.distanceKm > 0 && !workout.scientific && workout.durationMinutes ? " · " + formatShortDuration(workout.durationMinutes) : "");
  /**
   * Short pace range for a row, or the stored effort (RPE) when no individual range exists (Phase 9.5f, P3 of 9.5e:
   * also in the collapsed plan row). Nothing is estimated; a session with neither shows no guide.
   */
  const rowPace = (workout: PlannedWorkout) => {
    const guide = guideOf(workout);
    if (guide.paceSource === "session") {
      // A confirmed range already stands next to the time (scientificLoadText).
      return workout.scientific!.paceBand!.source === "performance_reference" ? guide.rpe : paceBandText(workout.scientific!.paceBand!);
    }
    if (!guide.pace && !guide.rpe) { const effort = adjustedEffort(workout); return effort && localizeWorkoutText(effort, locale).split(";")[0].replace(/\.$/, ""); }
    return guide.pace ? `${formatPaceSeconds(guide.pace.minSecondsPerKm)}–${formatPaceSeconds(guide.pace.maxSecondsPerKm)} ${t("min/km")}` : guide.rpe;
  };
  const errorText = error.includes("peki_coach_state") ? c.dbError : error;
  const profile = saved?.plan.profile;
  const goalTime = profile?.goalTimeMinutes ? formatDurationSeconds(profile.goalTimeMinutes * 60) : null;
  // D20 (9.5d.8b.2a): only a legacy plan's race pace is the goal pace (derived from the goal time). A scientific plan's
  // race pace comes from a performance reference and is labelled as such, never as a goal.
  const scientificPlan = Boolean(saved?.plan.scientific);
  const goalPace = saved && !scientificPlan ? formatPace(saved.plan.racePaceSecondsPerKm) : undefined;
  const referencePace = saved && scientificPlan && saved.plan.scientific?.pace.raceReference ? formatPace(saved.plan.racePaceSecondsPerKm) : undefined;
  const peakKm = saved?.plan.loadAssessment?.calculatedPeakKm;
  const savedPeak = savedEstimate?.total().peakWeek, pendingPeak = pendingPlan?.scientific ? planEstimate(pendingPlan)?.total().peakWeek : null;
  // Phase 9.5e: weekly volume per plan week from the stored plan (planned vs. completed sessions; no new estimate).
  // Plans without distances (time-based 2.x sessions) use their stored minutes; without either, no chart is shown.
  const volumeUnit: "km" | "min" = !saved?.plan.scientific && weeks.some((week) => shownWeekKm(week.workouts, week) > 0) ? "km" : "min";
  const volume = weeks.map((week) => {
    if (volumeUnit === "km") return { week, planned: shownWeekKm(week.workouts, week), done: shownWeekKm(week.workouts, week, true) };
    const summary = weeklySummary(week);
    return { week, planned: summary.plannedMinutes, done: summary.completedMinutes };
  });
  const volumeMax = Math.max(0, ...volume.map((item) => item.planned));
  const volumeShown = volumeMax > 0 && weeks.length > 1;
  const volumeText = (value: number) => volumeUnit === "km" ? km(value) : formatShortDuration(value);
  const goToPlan = (target: string) => { setView("plan"); setScrollTarget({ id: target, view: "plan" }); };
  const attention = saved ? [
    ...(matches.suggestions.length > 0 ? [{ key: "match", target: "peki-match-suggestions", label: tFormat("{count} run(s) to link", { count: matches.suggestions.length }) }] : []),
    ...(volumeChecks.length > 0 ? [{ key: "volume", target: "peki-volume-check", label: t("More running than planned") }] : []),
    ...(planWarnings.safety.length > 0 ? [{ key: "safety", target: "peki-safety-notes", label: tFormat("{count} load and safety note(s)", { count: planWarnings.safety.length }) }] : []),
  ] : [];
  const builderBlock = <>
    {!saved && <PekiHealthNotice />}
    {scientific.status && scientific.status.access.mode === "pilot" && scientific.status.access.granted && (!saved || editing) &&
      <PekiPilotCard optedIn={scientific.status.access.optedIn} busy={scientific.busy} onChange={(optIn) => void scientific.setOptIn(optIn)} />}
    {saved && editing && !pendingPlan && <section className="panel peki-current-note"><b>{c.currentPlan}: {saved.plan.profile.eventName}</b><span>{c.saved}</span></section>}

    {(!saved || editing) && <section className="panel peki-box peki-builder" id="peki-builder">
      <div className="peki-builder-head"><div><div className="eyebrow">{c.load}</div><h2>{c.createTitle}</h2></div><span className="peki-step-chip">{c.step} {step + 1} {c.of} 3</span></div>
      <div className="peki-step-track" aria-label={c.step + " " + (step + 1) + " " + c.of + " 3"}><span style={{ width: ((step + 1) * 100 / 3) + "%" }} /></div>
      <form onSubmit={create}>
        {step === 0 && <div className="peki-step-content"><h3>{c.race}</h3><p>{c.raceIntro}</p><div className="peki-grid">
          <label>{c.distance}<select value={form.distanceKm} onChange={(event) => setForm({ ...form, distanceKm: Number(event.target.value) as PekiProfile["distanceKm"] })}><option value="5">{t("5 km")}</option><option value="10">{t("10 km")}</option><option value="21.0975">{t("Half marathon")}</option><option value="42.195">{t("Marathon")}</option></select></label>
          <label>{c.eventDate}<input required type="date" min={new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)} value={form.eventDate} onChange={(event) => setForm({ ...form, eventDate: event.target.value })} /></label>
          <label>{c.goal}<input type="number" min="20" max="1000" step="1" value={form.goalTimeMinutes ?? ""} onChange={(event) => setForm({ ...form, goalTimeMinutes: event.target.value ? Number(event.target.value) : undefined })} /></label>
          <label>{c.eventName}<input required maxLength={100} value={form.eventName} onChange={(event) => setForm({ ...form, eventName: event.target.value })} /></label>
        </div></div>}
        {step === 1 && <div className="peki-step-content"><h3>{c.basics}</h3><p>{c.runningIntro}</p><div className="peki-grid">
          <label>{c.experience}<select value={normalizeExperience(form.experience)} onChange={(event) => setForm({ ...form, experience: event.target.value as PekiProfile["experience"] })}><option value="beginner">{c.beginner}</option><option value="experienced">{c.experienced}</option><option value="pro">{c.pro}</option></select></label>
          <label>{c.weekly}<input type="number" min="0" max="200" step="0.5" value={form.currentWeeklyKm || ""} placeholder={c.unknown} onChange={(event) => setForm({ ...form, currentWeeklyKm: event.target.value ? Number(event.target.value) : 0 })} /></label>
          <label>{c.longest}<input type="number" min="0" max="100" step="0.5" value={form.recentLongestKm || ""} placeholder={c.unknown} onChange={(event) => setForm({ ...form, recentLongestKm: event.target.value ? Number(event.target.value) : 0 })} /></label>
          <label>{c.consistency}<input type="number" min="0" max="52" step="1" value={form.recentConsistencyWeeks ?? ""} onChange={(event) => setForm({ ...form, recentConsistencyWeeks: event.target.value ? Number(event.target.value) : undefined })} /></label>
          <label>{t("Profile training years")}<input type="number" min="0" max="60" step="1" value={form.trainingYears ?? ""} placeholder={c.unknown} onChange={(event) => setForm({ ...form, trainingYears: event.target.value ? Number(event.target.value) : undefined })} /></label>
          <label>{t("Profile race experience")}<select value={form.raceExperience ?? ""} onChange={(event) => setForm({ ...form, raceExperience: event.target.value ? event.target.value as NonNullable<PekiProfile["raceExperience"]> : undefined })}><option value="">{c.unknown}</option><option value="none">{t("Profile race none")}</option><option value="short">{t("Profile race short")}</option><option value="hm">{t("Profile race hm")}</option><option value="marathon">{t("Profile race marathon")}</option></select></label>
        </div>
        <fieldset><legend>{c.benchmarks}</legend><p>{c.benchmarkHint}</p><div className="peki-grid">{benchmarkDistances.map((distanceKm) => {
          const result = resultFor(form, distanceKm);
          const label = distanceKm === 21.0975 ? c.halfMarathon : distanceKm === 42.195 ? c.marathon : distanceKm + " km";
          const updateResult = (patch: Partial<NonNullable<typeof result>>) => {
            const next = { distanceKm, timeMinutes: result?.timeMinutes ?? 0, date: result?.date ?? "", kind: result?.kind ?? "race_best", source: "self_reported" as const, ...patch };
            const rest = (form.performanceResults ?? []).filter((item) => item.distanceKm !== distanceKm);
            setForm({ ...form, performanceResults: [...rest, next] });
          };
          return <div className="peki-benchmark" key={distanceKm}>
            <strong>{label}</strong><small>{c.selfReported}</small>
            <label>{c.resultKind}<select value={result?.kind ?? "race_best"} onChange={(event) => updateResult({ kind: event.target.value as "race_best" | "training_test" })}><option value="race_best">{c.bestTime}</option><option value="training_test">{c.trainingTest}</option></select></label>
            <label>{c.performanceTime}<input type="number" min="3" max="1000" step="0.1" value={result?.timeMinutes || ""} placeholder={c.unknown} onChange={(event) => updateResult({ timeMinutes: event.target.value ? Number(event.target.value) : 0 })} /></label>
            <label>{t("Performance result date")}<input type="date" value={result?.date ?? ""} onChange={(event) => updateResult({ date: event.target.value })} /></label>
          </div>;
        })}</div></fieldset>
        <div className="peki-grid"><label>{c.easyPace}<input type="number" min="3" max="20" step="0.05" value={form.easyPaceSecondsPerKm ? form.easyPaceSecondsPerKm / 60 : ""} placeholder={c.unknown} onChange={(event) => setForm({ ...form, easyPaceSecondsPerKm: event.target.value ? Math.round(Number(event.target.value) * 60) : undefined })} /></label>
          <label>{c.easyPaceDate}<input type="date" value={form.easyPaceDate ?? ""} onChange={(event) => setForm({ ...form, easyPaceDate: event.target.value || undefined })} /></label></div>
        <p className="peki-field-hint">{c.selfReportLimits}</p></div>}
        {step === 2 && <div className="peki-step-content"><h3>{c.schedule}</h3><p>{c.scheduleIntro}</p>
          <fieldset><legend>{c.runDays}</legend><div className="peki-days">{days.map((day) => <label key={day}><input type="checkbox" checked={form.trainingDays.includes(day)} onChange={(event) => toggle("trainingDays", day, event.target.checked)} />{dayLabel(day, locale)}</label>)}</div></fieldset>
          <label className="peki-select-field">{c.longDay}<select value={form.longRunDay ?? ""} onChange={(event) => setForm({ ...form, longRunDay: event.target.value ? Number(event.target.value) : undefined })}><option value="">{t("Choose automatically")}</option>{days.map((day) => <option key={day} value={day}>{dayLabel(day, locale)}</option>)}</select></label>
          <fieldset className="peki-capacity" data-testid="peki-builder-capacity" disabled={scientificActive && saving}><legend>{t("Your load capacity")}</legend>
            <div className="peki-grid"><label>{c.recovery}<select value={form.recoveryBaseline ?? ""} onChange={(event) => changeSafetyInput({ recoveryBaseline: event.target.value ? event.target.value as RecoveryStatus : undefined })}><option value="">{c.unknown}</option><option value="fresh">{c.fresh}</option><option value="normal">{c.normal}</option><option value="tired">{c.tired}</option><option value="very_tired">{c.veryTired}</option></select></label><label>{c.limitation}<input maxLength={160} value={form.limitationNote ?? ""} onChange={(event) => changeSafetyInput({ limitationNote: event.target.value || undefined })} /><small>{c.limitationHint}</small></label></div>
          {scientificActive && <PekiCheckInFields testId="peki-builder-checkin" scope={scope}
            value={{ ...emptyCheckIn, ...(form.readiness?.recovery ? { recovery: form.readiness.recovery } : {}), complaints: form.readiness?.complaints ?? "none", illness: form.readiness?.illness ?? "none", warningSigns: Boolean(form.readiness?.warningSigns), medicalStop: Boolean(form.readiness?.medicalStop) }}
            onChange={(next) => changeSafetyInput({ readiness: { ...form.readiness, reportedAt: "", ...next, recovery: next.recovery || undefined } })} />}
          </fieldset>
        </div>}
        {step === 2 && !scientificActive && <PekiHealthGateNote gate={healthGate} onRetry={() => void healthState.refresh()} />}
        <div className="peki-form-actions">
          {step > 0 && <CpButton variant="secondary" onClick={() => setStep(step - 1)}>{c.back}</CpButton>}
          {step < 2 && <CpButton onClick={() => setStep(step + 1)}>{c.next}</CpButton>}
          {step === 2 && <CpButton type="submit" disabled={locked || (scientificActive ? saving : healthGate !== "clear")}>{c.preview}</CpButton>}
          {(saved || pendingPlan) && <button type="button" className="text-link" onClick={() => { dropPreview(); setEditing(false); setStep(0); }}>{c.cancel}</button>}
        </div>
      </form>
    </section>}

    {pendingPlan && <section className="panel peki-preview" aria-live="polite"><div><div className="eyebrow">{c.previewTitle}</div><h2>{tSafe(pendingPlan.profile.eventName)} · {km(pendingPlan.profile.distanceKm)}</h2><p>{dateText(pendingPlan.profile.eventDate, locale)} · {pendingPlan.weeks.length} {t("plan weeks")}</p></div>
      <div className="peki-preview-stat"><span>{c.peak}</span><strong>{pendingPeak ? formatShortDuration(pendingPeak.minutes) + " · " + estimatedKm(pendingPeak.km) : pendingPlan.loadAssessment?.calculatedPeakKm ? km(pendingPlan.loadAssessment.calculatedPeakKm) : c.timeBasedPlan}</strong><small>{c.evidence}: {pendingPlan.loadAssessment?.confidence === "strong" ? c.confidenceStrong : pendingPlan.loadAssessment?.confidence === "moderate" ? c.confidenceModerate : c.confidenceLimited}</small></div>
      <p className="peki-estimate-note">{c.estimateNote}</p>
      {warnings.length > 0 && <div className="peki-notes"><h3>{c.warnings}</h3>{warnings.map((warning, index) => <p key={index}>{localizeEngine(warning, locale)}</p>)}</div>}
      <PekiRunningOnlyNote />
      {pendingPlan.scientific && <PekiPlanInfluences plan={pendingPlan} />}
      {developmentInfoOf(pendingPlan.scientific?.development)}
      {pendingPlan.scientific && <PekiPlanDataQuality plan={pendingPlan} />}
      {pendingPlan.scientific && <details className="peki-preview-weeks" data-testid="peki-preview-weeks"><summary>{t("Preview all weeks")}</summary>
        <p className="cp-muted">{t("Preview not saved")}</p>
        {planWeeks(pendingPlan)}
      </details>}
      {!pendingRequestId && <PekiHealthGateNote gate={healthGate} onRetry={() => void healthState.refresh()} />}
      <div className="peki-form-actions"><CpButton loading={saving} disabled={locked || (!pendingRequestId && healthGate !== "clear")} onClick={() => void confirmPlan()}>{saving ? (locale === "de" ? "Speichere…" : "Saving…") : c.confirm}</CpButton><CpButton variant="secondary" onClick={() => { dropPreview(); if (saved) setEditing(false); }}>{c.cancel}</CpButton></div>
    </section>}
  </>;
  const tabs: Array<{ value: CpView; label: string; icon: ReactNode }> = [
    { value: "overview", label: t("Overview"), icon: <LayoutDashboard size={17} /> },
    { value: "plan", label: t("Plan"), icon: <CalendarDays size={17} /> },
    { value: "analysis", label: t("Analysis"), icon: <BarChart3 size={17} /> },
    { value: "forecast", label: t("Forecasts"), icon: <Gauge size={17} /> },
    { value: "adaptive", label: t("Adaptive"), icon: <Sparkles size={17} /> },
  ];
  return <div className="peki-page">
    <header className="cp-coach-summary cp-coach-head">
      {saved && !editing ? <div>
        <small>{current ? tFormat("Week {week} of {weeks}", { week: current.number, weeks: weeks.length }) + " · " + phaseName(current.phase, locale) : t("CP – Coach Peki")}</small>
        <h1>{tSafe(saved.plan.profile.eventName)}</h1>
      </div> : <div><small>{c.eyebrow}</small><h1>{t("CP – Coach Peki")}</h1><p className="peki-intro-title">{c.title}</p><p className="cp-muted peki-intro-text">{c.intro}</p></div>}
      {saved && !editing && view !== "overview" && daysToRace !== null && daysToRace >= 0 ? <span className="cp-pill">{tFormat("{days} days", { days: daysToRace })}</span> : null}
    </header>
    <PekiPendingStopNotice pending={pendingStop.pending} delivery={pendingStop.delivery} retry={pendingStop.retry} />
    {healthState.health && <PekiHealthCard health={healthState.health} scope={scope} onChanged={(confirmed) => { if (confirmed) setCheckInSafety(null); void healthState.refresh(); }} />}
    <CpTabs className="cp-area-tabs" idPrefix="peki-view" label={t("CP views")} value={view} onChange={setView} options={tabs} />
    {errorText && <div className="peki-alert" role="alert">{tSafe(errorText)}</div>}
    {notice && <div className="peki-ok" role="status">{tSafe(notice)}</div>}
    <div id="peki-view-panel" role="tabpanel" aria-labelledby={`peki-view-tab-${view}`}>
    <div hidden={view !== "overview"} data-testid="peki-overview" className={"cp-area" + (saved ? " is-dashboard" : "")}>
    {!saved && builderBlock}
    {saved && <>
      <CpCard className="cp-race-card" aria-label={t("Race goal")} data-testid="cp-race-card">
        <div className="cp-race-top">
          <div className="cp-race-goal">
            <small className="cp-eyebrow">{t("Race goal")}</small>
            <b>{km(saved.plan.profile.distanceKm)}</b>
            <span className="cp-muted">{dateText(saved.plan.profile.eventDate, locale)}</span>
          </div>
          <div className="cp-race-countdown" data-testid="cp-race-countdown">
            {daysToRace !== null && daysToRace > 0 ? <><b>{daysToRace}</b><span>{t("days to go")}</span></> :
              daysToRace === 0 ? <b className="is-today">{t("Race day")}</b> : <span>{t("Race date passed")}</span>}
          </div>
        </div>
        {goalTime || goalPace ? <dl className="cp-race-figures is-goal">
          {goalTime ? <div><dt>{t("Goal time")}</dt><dd>{goalTime}</dd></div> : null}
          {goalPace ? <div><dt>{c.goalPace}</dt><dd>{goalPace}</dd></div> : null}
        </dl> : null}
        {referencePace ? <dl className="cp-race-figures" data-testid="cp-reference-pace"><div><dt>{t("Race pace from your result")}</dt><dd>{referencePace}</dd></div></dl> : null}
        <dl className="cp-race-phase">
          <div><dt>{t("Phase")}</dt><dd>{current ? phaseName(current.phase, locale) : "—"}</dd></div>
          <div><dt>{t("Plan week")}</dt><dd>{current ? `${current.number}/${weeks.length}` : "—"}</dd></div>
        </dl>
        {current ? <CpProgress value={current.number} max={Math.max(1, weeks.length)} label={tFormat("Week {week} of {weeks}", { week: current.number, weeks: weeks.length })} /> : null}
      </CpCard>
      {returnCard("cp-return-hint")}
      {next ? <CpCard className="cp-next-session" aria-label={t("Next session")} data-testid="cp-next-session">
        <div className="cp-next-session-main">
          <PekiKindMarker kind={next.kind} />
          <span className="cp-next-text">
            <small className="cp-eyebrow">{t("Next session")} · {dayLabel(new Date(next.date + "T00:00:00Z").getUTCDay(), locale)} {shortDate(next.date)}</small>
            <b>{localizeWorkoutText(next.title, locale)}</b>
          </span>
          <span className="cp-next-figures"><b>{loadOf(next)}</b>{rowPace(next) ? <small>{rowPace(next)}</small> : null}</span>
        </div>
        {ctaNote ? <><p role="alert" data-testid="peki-cta-blocked">{ctaNote}</p>
          {ctaNote === t("Reassessment cta") ? <CpButton block onClick={() => { setView("plan"); setScrollTarget({ id: "peki-personal-plan", view: "plan" }); }}>{t("Return hint check first")}</CpButton> : null}</>
          // Return after a break: the plan check first; the easy session stays reachable on the user's own decision.
          : returnHint && scientificActive ? <div className="peki-form-actions" data-testid="cp-return-gate">
            <p role="status">{t("Return hint before start")}</p>
            <CpButton block onClick={openPlanCheck}>{t("Return hint check first")}</CpButton>
            <CpButton block variant="secondary" onClick={() => openWorkout(next)}>{t("Return hint start anyway")}</CpButton></div>
          : <CpButton block onClick={() => openWorkout(next)}>{tFormat("Let's go · {load}", { load: loadOf(next) })}</CpButton>}
      </CpCard> : <CpCard aria-label={t("Next session")} data-testid="cp-next-session"><p className="cp-muted">{tFormat("No further workout planned for {event}.", { event: tSafe(saved.plan.profile.eventName) })}</p></CpCard>}
      {current && currentSummary ? <CpCard aria-label={t("Week progress")} className="cp-week-card">
        <div className="cp-week-strip-head"><h2>{t("This week")}</h2><span className="cp-muted">{shortDate(current.startsOn)} – {shortDate(current.endsOn)}</span></div>
        <CpWeekDots days={weekDots} label={t("Training days this week")} selected={shownDay?.date} onSelect={setSelectedDay} controls="cp-day-detail" />
        <div className="cp-week-totals">
          <span><b>{currentSummary.completedSessions}/{currentSummary.plannedSessions}</b> {t("Sessions")}</span>
          <span className="is-mint">{savedEstimate ? <><b>{Math.round(currentSummary.completedMinutes)}</b> / {Math.round(currentSummary.plannedMinutes)} {t("min")} · {estimatedKm(savedEstimate.week(current).km)}</> : currentSummary.plannedKm > 0 ? <><b>{km(shownWeekKm(current.workouts, current, true))}</b> / {km(shownWeekKm(current.workouts, current))}</> : <><b>{currentSummary.completedMinutes}</b> / {currentSummary.plannedMinutes} {t("min")}</>}</span>
        </div>
        {currentRun ? <p className="cp-muted" data-testid="cp-week-actual">{tt("actual")}: {runFigures(currentRun.minutes, currentRun.km)}</p> : null}
        <CpProgress value={currentSummary.completedSessions} max={Math.max(1, currentSummary.plannedSessions)} label={t("Weekly goal")} />
        {shownDay ? <div className="cp-day-detail" id="cp-day-detail" data-testid="cp-day-detail" aria-live="polite">
          <p className="cp-day-detail-head"><b>{formatLocaleDate(shownDay.date + "T00:00:00Z", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</b></p>
          {shownDay.workouts.length ? <ul className="cp-day-sessions" aria-label={t("Planned sessions")}>{shownDay.workouts.map((workout) => <li key={workout.id} className={"is-" + workout.status}>
            <button type="button" className="cp-day-session" onClick={() => openWorkout(workout)}>
              <PekiKindMarker kind={workout.kind} />
              <span className="cp-day-session-main"><b>{localizeWorkoutText(workout.title, locale)}</b><small>{[rowLoad(workout), rowPace(workout)].filter(Boolean).join(" · ")}</small></span>
              <span className={"cp-day-state is-" + (workout.status === "planned" ? notDone.has(workout.id) ? "missed" : "planned" : workout.status === "completed" ? "done" : "missed")}>{statusText(workout)}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </li>)}</ul> : <p className="cp-muted cp-day-free">{!shownDay.inPlan ? (shownDay.boundary === "before" ? c.beforePlan : c.afterEvent) : t("Free day: no session planned.")}</p>}
        </div> : null}
      </CpCard> : null}
      <CpCard className={"cp-coach-message" + (latestAdjustment ? " is-adjusted" : "")} aria-label={t("Coach Peki")} data-testid="cp-coach-message">
        <CoachPeki size={44} variant="portrait" />
        <div>
          <b>{latestAdjustment ? t("Coach Peki · plan adjusted") : readiness?.category ? t("Coach Peki") + " · " + localizeEngine(readiness.category, locale) : t("Coach Peki")}</b>
          <CoachText text={latestAdjustment ? localizeEngine(latestAdjustment.change, locale) : readiness?.detail ? localizeEngine(readiness.detail, locale) : localizeEngine(readiness?.category ?? c.noData, locale)} />
          {latestAdjustment ? <small className="cp-muted">{shortDate(latestAdjustment.createdAt.slice(0, 10))}{readiness?.category ? " · " + localizeEngine(readiness.category, locale) : ""}</small> : null}
        </div>
      </CpCard>
      {lastChange ? <CpCard className="cp-last-change" aria-label={t("Latest adjustment")}>
        <PekiPlanChange change={lastChange} testId="cp-last-change" onUndo={lastChange.undo ? openLastChangeUndo : undefined} />
      </CpCard> : null}
      {attention.length > 0 ? <CpCard className="cp-attention" aria-label={t("Needs your attention")} data-testid="cp-attention">
        <small className="cp-eyebrow">{t("Needs your attention")}</small>
        <div className="cp-attention-list">{attention.map((item) => <button type="button" key={item.key} className="cp-attention-item" onClick={() => goToPlan(item.target)}>{item.label} <span aria-hidden="true">→</span></button>)}</div>
      </CpCard> : null}
    </>}
    </div>
    <div hidden={view !== "plan"} data-testid="peki-plan-view" className="cp-area">
    {!saved && <CpCard className="cp-empty-area" aria-label={t("Training plan")}>
      <p className="cp-muted">{t("No training plan yet. Coach Peki builds one with you in three steps.")}</p>
      <CpButton size="lg" block onClick={() => setView("overview")}>{t("Create plan")}</CpButton>
    </CpCard>}
    {saved && builderBlock}
    {saved && !editing && <>
      {returnCard("cp-return-hint-plan")}
      <CpCard aria-label={t("Plan summary")} className="cp-plan-summary" data-testid="cp-plan-summary">
        <dl className="cp-plan-chips">
          <div><dt>{t("Race date")}</dt><dd>{dateText(saved.plan.profile.eventDate, locale)}</dd></div>
          {goalPace ? <div><dt>{c.goalPace}</dt><dd>{goalPace}</dd></div> : null}
          {referencePace ? <div><dt>{t("Race pace from your result")}</dt><dd>{referencePace}</dd></div> : null}
          <div><dt>{t("Peak week")}</dt><dd>{savedPeak ? formatShortDuration(savedPeak.minutes) + " · " + estimatedKm(savedPeak.km) : peakKm ? km(peakKm) : c.timeBasedPlan}</dd></div>
        </dl>
        {volumeShown ? <div className="cp-volume" data-testid="cp-volume-chart">
          <div className="cp-volume-head"><small>{volumeUnit === "km" ? t("Weekly volume in km") : t("Weekly volume in minutes")}</small>
            <small className="cp-volume-legend"><i className="is-done" aria-hidden="true" />{t("Done")} <i className="is-planned" aria-hidden="true" />{t("Planned")}</small></div>
          <ol className="cp-volume-bars" aria-label={t("Weekly volume per plan week")}>{volume.map(({ week, planned, done }) => {
            const isCurrent = week.number === current?.number;
            const isSelected = week.number === selected?.number;
            return <li key={week.number} className={(isCurrent ? "is-current" : "") + (isSelected ? " is-selected" : "")}>
              <button type="button" aria-pressed={isSelected} onClick={() => setSelectedWeekNumber(week.number)}
                aria-label={tFormat("Week {week}: {done} of {planned}", { week: week.number, done: volumeText(done), planned: volumeText(planned) })}>
                <span className="cp-volume-bar" style={{ height: `${Math.max(4, planned / volumeMax * 100)}%` }}>
                  <span className="cp-volume-done" style={{ height: `${planned > 0 ? done / planned * 100 : 0}%` }} />
                </span>
              </button>
              <small aria-hidden="true">{week.number === 1 || isCurrent || isSelected || week.number === weeks.length ? week.number : ""}</small>
            </li>;
          })}</ol>
        </div> : null}
        {planWarnings.other.length > 0 && <details className="peki-notes peki-saved-notes"><summary>{t("More plan notes")} <span>{planWarnings.other.length}</span></summary>{planWarnings.other.map((warning, index) => <p key={index}>{localizeEngine(warning, locale)}</p>)}</details>}
        <PekiRunningOnlyNote />
        {savedEstimate ? <PekiPlanTotals plan={saved.plan} estimate={savedEstimate} /> : null}
        {developmentInfoOf(saved.plan.scientific?.development)}
        <PekiPaceTiles result={paces} observed={observed} />
        {saved.plan.scientific ? <PekiPlanDataQuality plan={saved.plan} /> : null}
        {saved.plan.scientific ? <PekiPackage1Panel plan={saved.plan} scientificActive={scientificActive} /> : null}
      </CpCard>
      {saved && scientific.previewOnly && <PekiReadOnlyPlan plan={saved.plan} scope={scope} renderWeeks={planWeeks} onAccessLost={() => void scientific.refresh()} />}
      {saved && !editing && <PekiPersonalPlanCard state={saved} activities={activities} scope={scope} status={scientific.status} reassessment={reassessment} saving={saving} locked={locked}
        healthGate={healthGate} onHealthRetry={() => void healthState.refresh()} onHealthChange={() => void healthState.refresh()} renderWeeks={planWeeks}
        onConfirm={confirmServerPreview} onReturn={persist} onAccessLost={() => void scientific.refresh()} />}
      {saved && scientificActive && (saved.plan.scientific || scientific.status?.upgradeInPlace) && <PekiPlanUpgradeCard state={saved} scope={scope} saving={saving} locked={locked} onConfirm={confirmServerPreview} onAccessLost={() => void scientific.refresh()}
        onSafetyCheck={(state) => setCheckInSafety({ planId: saved.plan.planId, day: localDay(), state })} onHealthChange={() => void healthState.refresh()}
        breakReason={breakReason} onBreakReason={(reason) => setBreakAnswer(breakKey ? { key: breakKey, reason } : null)} />}
      {saved && scientificActive && saved.plan.scientific ? <PekiPackage2Card breakReason={breakReason} state={saved} scope={scope} saving={saving} locked={locked} onConfirm={confirmServerPreview} onAccessLost={() => void scientific.refresh()} /> : null}
      {saved && scientificActive && saved.plan.scientific ? <PekiProgressionCard state={saved} scope={scope} saving={saving} locked={locked} onConfirm={confirmServerPreview} onAccessLost={() => void scientific.refresh()} onHealthChange={() => void healthState.refresh()} /> : null}
      {saved && scientificActive && saved.plan.scientific ? <PekiPacingCard state={saved} scope={scope} saving={saving} today={localDay()} locked={locked} onConfirm={confirmServerPreview} onAccessLost={() => void scientific.refresh()} onHealthChange={() => void healthState.refresh()} /> : null}
      {planWarnings.safety.length > 0 && <section className="panel peki-notes peki-safety-notes" id="peki-safety-notes" aria-labelledby="peki-safety-title"><h3 id="peki-safety-title">{t("Load and safety notes")}</h3>{planWarnings.safety.map((warning, index) => <p key={index}>{localizeEngine(warning, locale)}</p>)}</section>}
      {volumeChecks.length > 0 && <section className="panel peki-volume-note" id="peki-volume-check" data-testid="peki-volume-check">
        <div className="eyebrow">{t("More running than planned")}</div>
        {volumeChecks.map((item) => <div className="peki-match-row" key={item.weekNumber + item.state}>
          <strong>{tFormat(item.state === "current" ? "This week so far: {actual} km run · {planned} km planned for the whole week" : "Last week: {actual} km run · {planned} km planned", { actual: formatMeasure(item.actualKm), planned: formatMeasure(item.plannedKm) })}</strong>
          <small className="peki-muted">{t(volumeNote[volumeNoteMode(saved?.plan, scientificActive)])} {t("Volume note advice")}</small>
          {!item.hasFeedback && item.askWorkoutId ? <div className="peki-actions"><CpButton variant="secondary" size="sm" onClick={() => openReflection(item.askWorkoutId!)}>{t("Report fatigue or pain")}</CpButton></div> : null}
        </div>)}
        <CpInfo label={t("How is this checked?")}><p>{t("Shown above 25 % over plan, the same product heuristic PEKI uses for single runs; not a scientific limit.")}</p></CpInfo>
      </section>}
      {(matches.suggestions.length > 0 || matches.heldBackDuplicates > 0) && <section className="panel peki-match" id="peki-match-suggestions" data-testid="peki-match-suggestions">
        <div className="eyebrow">{t("Link completed runs")}</div>
        <p className="peki-muted">{t("PEKI found runs that may belong to planned workouts. Nothing is completed until you confirm and give feedback.")}</p>
        {matches.suggestions.map((item) => <div className="peki-match-row" key={item.activityId}>
          <strong>{dateText(item.day, locale)} · {formatMeasure(item.distanceKm)} km · {formatDurationClock(item.durationMinutes)}{item.origin === "garmin_history" ? " · " + t("Garmin history, no EXP") : ""}</strong>
          {item.status === "choose" ? <small className="peki-muted">{t("Several workouts fit; choose the right one.")}</small> : null}
          <div className="peki-actions">{item.candidates.map((candidate) => { const workout = workoutById.get(candidate.workoutId); return workout ? <CpButton variant="secondary" size="sm" key={candidate.workoutId} onClick={() => openReflection(candidate.workoutId, item.activityId)}>{localizeWorkoutText(workout.title, locale)} · {dateText(candidate.workoutDate, locale)} · {workoutLoadText(workout)}</CpButton> : null; })}</div>
        </div>)}
        {matches.heldBackDuplicates > 0 ? <small className="peki-muted">{t("{count} run(s) are held back until a possible duplicate is resolved.").replace("{count}", String(matches.heldBackDuplicates))}</small> : null}
      </section>}
      {selected && selectedSummary && <section className="panel peki-week-view" id="peki-week-view" aria-labelledby="peki-week-title">
        <div className="peki-week-head">
          <div>
            <h2 id="peki-week-title">{c.currentWeek} {selected.number}{selected.number === current?.number ? <span className="cp-pill is-mint">{t("Now")}</span> : null}</h2>
            <p>{phaseName(selected.phase, locale)} · {shortDate(selected.startsOn)} – {shortDate(selected.endsOn)}</p>
          </div>
          <div className="peki-week-nav">
            <button className="cp-icon-button" aria-label={c.prev} disabled={selected.number === 1} onClick={() => { const target = adjacentCalendarWeek(weeks, selected.number, -1); if (target) setSelectedWeekNumber(target.number); }}><ChevronRight size={18} aria-hidden="true" className="is-flipped" /></button>
            <button className="cp-icon-button cp-week-today" aria-label={c.todayWeek} title={c.todayWeek} disabled={selected.number === current?.number} onClick={() => setSelectedWeekNumber(current?.number ?? 1)}><CalendarCheck size={17} aria-hidden="true" /></button>
            <button className="cp-icon-button" aria-label={c.nextWeek} disabled={selected.number === weeks.length} onClick={() => { const target = adjacentCalendarWeek(weeks, selected.number, 1); if (target) setSelectedWeekNumber(target.number); }}><ChevronRight size={18} aria-hidden="true" /></button>
          </div>
        </div>
        <div className="peki-week-summary">
          <CpInfo label={t("Week focus")} className="peki-week-focus"><p>{localizeEngine(selected.objective, locale)}</p><p>{c.noCatchup}</p></CpInfo>
        </div>
        {reassessment?.required && selected.endsOn >= today ? <p role="alert" data-testid="peki-week-reassessment">{t("Reassessment cta")}</p> : null}
        <PekiWeekOverview week={weekOverview(selected, { estimate: savedEstimate, activities, scientific: scientificPlan, notDone })} />
        {selected.workouts.length === 0 && scientificPlan ? <p className="cp-muted" data-testid="peki-empty-week">{t(selected.phase === "taper" || selected.phase === "race" ? "Empty week race" : "Empty week recovery")}</p> : null}
        <div className="peki-calendar">{weekCalendar(selected).map((day) => <article className={"peki-day-card" + (day.workouts.length === 0 ? " is-rest" : "") + (day.date === today ? " is-today" : "")} key={day.date}>
          <div className="peki-day-date"><b>{dayLabel(new Date(day.date + "T00:00:00Z").getUTCDay(), locale)}</b><span>{dayNumber(day.date)}</span></div>
          {day.workouts.length === 0 ? <div className="peki-rest">{!day.inPlan ? (day.boundary === "before" ? c.beforePlan : c.afterEvent) : c.rests}</div> : <div className="peki-day-workouts">{day.workouts.map((workout) => <div className={"peki-day-workout is-" + workout.status + (focusedWorkout === workout.id ? " is-focused" : "")} key={workout.id} id={`peki-workout-${workout.id}`} data-testid={focusedWorkout === workout.id ? "peki-focused-workout" : undefined}>
            <details className="peki-workout-details" open={focusedWorkout === workout.id || undefined}>
              <summary className="peki-workout-row">
                <PekiKindMarker kind={workout.kind} />
                <span className="peki-workout-main"><strong>{localizeWorkoutText(workout.title, locale)}</strong>{rowPace(workout) ? <small className="peki-workout-meta" data-testid="peki-row-guide">{rowPace(workout)}</small> : null}</span>
                <span className="peki-workout-load">{rowLoad(workout)}{workout.scientific?.status === "provisional" ? <small className="peki-provisional" data-testid="peki-workout-provisional">{t("Provisional")}</small> : null}</span>
                {workout.status === "completed" ? <b className="peki-workout-state is-done" title={t("Completed")}>✓<span className="sr-only">{t("Completed")}</span></b> : workout.status === "missed" ? <b className="peki-workout-state is-missed" title={t("Marked as missed")}>✕<span className="sr-only">{t("Marked as missed")}</span></b> : notDone.has(workout.id) ? <b className="peki-workout-state is-missed" data-testid="peki-not-done" title={t("Not done")}>✕<span className="sr-only">{t("Not done")}</span></b> : <b className="peki-workout-state is-open" title={t("Open")}><span className="sr-only">{t("Open")}</span></b>}
              </summary>
              <div className="peki-workout-body">
                <p className="peki-workout-guides">{guideView(workout)}</p>
                {workout.linkedActivityId && <small className="peki-linked">{c.linked}</small>}
                <p><b>{c.purpose}:</b> {localizeWorkoutText(workout.purpose, locale)}</p><p><b>{c.effort}:</b> {localizeWorkoutText(workout.effort, locale)}</p>
                {workout.selfReportedEasyPaceSecondsPerKm ? <p><b>{c.selfReportedPace}:</b> {formatPace(workout.selfReportedEasyPaceSecondsPerKm)} · {c.paceContextOnly}</p> : null}
                {structureView(workout)}
                {workout.feedback ? <p data-testid="peki-workout-feedback"><b>{t("Your feedback")}:</b> {c.rpe} {workout.feedback.rpe}/10 · {c.painLabel}: {painText[workout.feedback.pain]} · {c.recoveryLabel}: {recoveryText[workout.feedback.recovery]}</p> : null}
                <PekiQualityRecognised workout={workout} development={Boolean(saved?.plan.scientific?.development)} activities={activities} />
                {notDone.has(workout.id) && <small className="peki-muted">{t("Not done: no run found. A run you import later can still be linked. Nothing has to be caught up.")}</small>}
                {workout.status === "planned" && <div className="peki-actions"><button className="cp-mini-button" onClick={() => openReflection(workout.id)}>{c.run}</button>{canMarkMissed(workout, today) ? <button className="text-link" onClick={() => void markMissed(workout)}>{c.missed}</button> : null}</div>}
                {workout.status === "missed" && canUndoMissed(workout) && <div className="peki-actions"><small className="peki-muted">{t("Marked as missed")}</small><button className="text-link" data-testid="peki-undo-missed" disabled={saving} onClick={() => void undoMissed(workout)}>{t("Undo missed")}</button></div>}
              </div>
            </details>
          </div>)}</div>}
        </article>)}</div>
        {selected.startsOn <= saved.plan.profile.eventDate && saved.plan.profile.eventDate <= selected.endsOn ? <p className="peki-race-day"><b>{c.raceDay}:</b> {c.raceReminder}</p> : null}
        {saved.plan.scientific ? <PekiWeekExplanation key={selected.number} plan={saved.plan} week={saved.plan.weeks.find((w) => w.startsOn === selected.startsOn) ?? selected} dayLabel={(day) => dayLabel(day, locale)} onAdjust={() => startEdit(2)} /> : null}
      </section>}
      <div className="cp-plan-actions">
        <button className="text-link" onClick={() => startEdit(0)}>{c.edit}</button>
        {saved.history?.length ? <p className="peki-disclaimer">{tFormat(saved.history.length === 1 ? "{count} earlier plan version kept" : "{count} earlier plan versions kept", { count: saved.history.length })}</p> : null}
      </div>
    </>}
    </div>
    <div hidden={view !== "analysis"} data-testid="peki-analysis-view" className="cp-area">
    {trainingAnalysis}
    <footer className="peki-footer">
      <button type="button" className="text-link" aria-expanded={showMethodology} aria-controls="peki-methodology" onClick={() => setShowMethodology((value) => !value)}>{t("Scientific foundations & methodology")} {showMethodology ? "↑" : "→"}</button>
    </footer>
    {showMethodology && <PekiMethodology analysis={analysis} paces={paces} />}
    </div>
    <div hidden={view !== "forecast"} data-testid="peki-forecast-view" className="cp-area">
      <div className="peki-forecast-area">
        <PekiRaceForecastPanel profile={saved?.plan.profile ?? null} analysis={analysis} scope={scope}>
          {saved ? <PekiBenchmarkForm state={saved} onPersist={persist} today={today} /> : null}
        </PekiRaceForecastPanel>
      </div>
      <footer className="peki-footer">
        <button type="button" className="text-link" onClick={() => { setShowMethodology(true); setView("analysis"); setScrollTarget({ id: "peki-methodology", view: "analysis" }); }}>{t("Scientific foundations & methodology")} →</button>
      </footer>
    </div>
    <div hidden={view !== "adaptive"} data-testid="peki-adaptive-view" className="cp-area">
      {adaptiveCoach}
    </div>
    </div>
    {saved && activeWorkout && (() => {
      const workout = weeks.flatMap((week) => week.workouts).find((item) => item.id === activeWorkout);
      if (!workout) return null;
      return <div className="modal-scrim"><form className="activity-modal peki-box" onSubmit={(event) => { event.preventDefault(); void finish(workout); }}>
        <h2>{c.reflect}</h2><p>{c.reflectIntro}</p>
        <label className="field-label">{c.existingRun}<select value={activityId} onChange={(event) => setActivityId(event.target.value)}><option value="">{c.self}</option>{linkableRuns.map((activity) => <option key={activity.id} value={activity.id}>{formatLocaleDate(activity.date, { day: "numeric", month: "short", year: "numeric" })} · {formatMeasure(activity.distance)} km · {formatDurationClock(activity.duration)}{activity.id.startsWith("garmin-import:") ? " · " + t("Garmin history, no EXP") : ""}</option>)}</select></label>
        <fieldset className="peki-chips" data-testid="peki-feedback-rpe"><legend>{c.rpe}{rpe !== null ? ` ${rpe}/10` : ""}</legend>{Array.from({ length: 10 }, (_, index) => index + 1).map((value) => <button type="button" key={value} aria-pressed={rpe === value} className={rpe === value ? "is-on" : ""} onClick={() => setRpe(value)}>{value}</button>)}</fieldset>
        <fieldset className="peki-chips" data-testid="peki-feedback-pain"><legend>{c.painLabel}</legend>{([["none", c.none], ["mild", c.mild], ["affects_workout", c.affects]] as Array<[PainStatus, string]>).map(([value, label]) => <button type="button" key={value} aria-pressed={pain === value} className={pain === value ? "is-on" : ""} onClick={() => setPain(value)}>{label}</button>)}</fieldset>
        <fieldset className="peki-chips" data-testid="peki-feedback-recovery"><legend>{c.recoveryLabel}</legend>{([["fresh", c.fresh], ["normal", c.normal], ["tired", c.tired], ["very_tired", c.veryTired]] as Array<[RecoveryStatus, string]>).map(([value, label]) => <button type="button" key={value} aria-pressed={recovery === value} className={recovery === value ? "is-on" : ""} onClick={() => setRecovery(value)}>{label}</button>)}</fieldset>
        <PekiQualityQuestion workout={workout} development={Boolean(saved.plan.scientific?.development)} value={quality} onChange={setQuality} />
        {(rpe === null || pain === null || recovery === null) ? <small className="peki-muted">{t("Choose effort, pain and recovery; nothing is filled in for you.")}</small> : null}
        <div className="peki-form-actions"><CpButton type="submit" disabled={saving || rpe === null || pain === null || recovery === null}>{c.saveFeedback}</CpButton><CpButton variant="secondary" onClick={() => setActiveWorkout("")}>{c.close}</CpButton></div>
      </form></div>;
    })()}
  </div>;
}
