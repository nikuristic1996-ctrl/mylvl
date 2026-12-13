import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import type { Activity } from "../../../shared/domain/activity/activity.ts";
import { supabase } from "../../services/supabase";
import { coachAfterWorkout, formatPace, generatePekiPlan, normalizeExperience, raceReadiness, weekCalendar, weeklySummary, normalizePlanCalendar, selectCalendarWeek, adjacentCalendarWeek, type PekiPlan, type PekiProfile, type PekiPerformanceResult, type PlannedWorkout, type RecoveryStatus, type PainStatus } from "../../../shared/domain/peki/pekiEngine.ts";
import { decodePekiState, type SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { t, tSafe, tFormat, pekiCopy as copy, formatLocaleDate, formatMeasure, formatDurationClock, localizePekiEngineText as localizeEngine, localizePekiPhase as phaseName, localizePekiWorkoutText as localizeWorkoutText } from "../../i18n/i18n";
import { useLanguage } from "../../i18n/i18nProvider";
import { PekiTrainingAnalysis } from "./PekiTrainingAnalysis";
import { PekiMethodology } from "./PekiMethodology";
import { analyzePekiTraining } from "../../../shared/domain/peki/pekiAnalysis.ts";
import { recommendPekiPaces } from "../../../shared/domain/peki/pekiPace.ts";
import { observePekiPaces } from "../../../shared/domain/peki/pekiObservedPace.ts";
import { classifyPekiRun, pekiAddDays, pekiMondayOf, selectPekiRuns } from "../../../shared/domain/peki/pekiRunEligibility.ts";
import { formatPaceSeconds, formatKm, formatPlannedKm, shownWeekKm, splitPlanWarnings, workoutGuide, workoutPaceSourceKey } from "./pekiDisplay";
import { zoneLabels } from "./PekiTrainingPaces";
import { canLinkRun, linkedActivityIds, suggestWorkoutMatches } from "../../../shared/domain/peki/pekiWorkoutMatching.ts";
import { checkWeeklyVolume } from "../../../shared/domain/peki/pekiVolumeCheck.ts";
import { canMarkMissed, canUndoMissed, checkStatusTransitions, markWorkoutMissed, undoWorkoutMissed, PekiPlanActionError } from "../../../shared/domain/peki/pekiPlanActions.ts";

type Saved = SavedPekiState;
const planActionMessages: Record<string, string> = {
  not_found: "This workout is no longer in the plan.",
  not_planned: "Only a planned workout can be marked as missed.",
  not_missed: "This workout is not marked as missed.",
  future_workout: "A future workout cannot be marked as missed.",
  linked_or_reviewed: "Completed or linked workouts cannot be changed this way.",
  invalid_time: "The date could not be determined.",
  plan_identity_changed: "This change would turn the plan into a different plan. Create a new plan instead.",
};
type Props = { session: Session | null; activities: Activity[] };
type Locale = "de" | "en";
const days = [1, 2, 3, 4, 5, 6, 0];
const blank: PekiProfile = { eventName: "", eventDate: "", distanceKm: 10, currentWeeklyKm: 0, recentLongestKm: 0, experience: "beginner", trainingDays: [], footballDays: [], otherSportDays: [], performanceResults: [], longRunDay: undefined, recoveryBaseline: undefined, automaticAdaptationEnabled: false };
const km = formatKm;
const benchmarkDistances: PekiProfile["distanceKm"][] = [5, 10, 21.0975, 42.195];
function deriveObservedTraining(activities: Activity[], today: string): PekiProfile["observedTraining"] {
  // Same eligibility and deduplication as the analysis and the Edge Function.
  const runs = selectPekiRuns(activities, { from: pekiAddDays(today, -42), to: today }).used;
  const weeks = new Set(runs.map(({ day }) => pekiMondayOf(day)));
  if (runs.length < 4 || weeks.size < 3) return undefined;
  return { weeklyKm: Math.round(runs.reduce((sum, run) => sum + (run.activity.distance ?? 0), 0) / 6 * 10) / 10,
    longestKm: Math.max(...runs.map((run) => run.activity.distance ?? 0)), runCount: runs.length, distinctWeeks: weeks.size, asOf: today, quality: "trusted" };
}
function resultFor(form: PekiProfile, distanceKm: PekiProfile["distanceKm"]) {
  const existing = form.performanceResults?.find((item) => item.distanceKm === distanceKm);
  if (existing) return existing;
  if (form.performanceDistanceKm === distanceKm && form.performanceTimeMinutes && form.performanceDate) {
    return { distanceKm, timeMinutes: form.performanceTimeMinutes, date: form.performanceDate, kind: "race_best" as const, source: "self_reported" as const };
  }
  return undefined;
}
function workoutLoadText(workout: PlannedWorkout) {
  if (workout.distanceKm > 0) return formatPlannedKm(workout);
  return workout.durationMinutes ? workout.durationMinutes + " " + t("min") : t("Time-based session");
}
function weeklyLoadText(week: PekiPlan["weeks"][number]) {
  const shown = shownWeekKm(week.workouts, week);
  return shown > 0 ? km(shown) : t("Time-based sessions");
}
const localDay = () => {
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Zurich" }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return p.year + "-" + p.month + "-" + p.day;
};
const dayLabel = (day: number, locale: Locale) => new Intl.DateTimeFormat(locale === "de" ? "de-CH" : "en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + day)));

const dateText = (date: string, _locale: Locale) => formatLocaleDate(date + "T00:00:00Z", { day: "numeric", month: "short", year: "numeric" });

export function PekiPage({ session, activities }: Props) {
  const uid = session?.user.id;
  const { locale: appLocale } = useLanguage();
  const locale: Locale = appLocale === "de-CH" ? "de" : "en";
  const c = copy[locale];
  const [saved, setSaved] = useState<Saved | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<PekiProfile>(blank);
  const [step, setStep] = useState(0);
  const [pendingPlan, setPendingPlan] = useState<PekiPlan | null>(null);
  const [selectedWeekNumber, setSelectedWeekNumber] = useState<number | null>(null);
  const [loading, setLoading] = useState(Boolean(uid));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeWorkout, setActiveWorkout] = useState("");
  const [activityId, setActivityId] = useState("");
  // Feedback starts empty: nothing is saved until the user chose each value (Phase 6.16).
  const [rpe, setRpe] = useState<number | null>(null);
  const [recovery, setRecovery] = useState<RecoveryStatus | null>(null);
  const [pain, setPain] = useState<PainStatus | null>(null);
  const [showMethodology, setShowMethodology] = useState(false);
  useEffect(() => {
    if (!uid || !supabase) { setLoading(false); setLoadedFor(null); setSaved(null); return; }
    let live = true;
    setLoading(true); setLoadedFor(null); setSaved(null); setError("");
    void (async () => {
      try {
        const { data, error: readError } = await supabase.from("peki_coach_state").select("state").eq("user_id", uid).maybeSingle();
        if (!live) return;
        if (readError) throw readError;
        const row = decodePekiState(data?.state);
        if (row) {
          const oldProfile = row.plan.profile;
          setSaved(row);
          setForm({ ...blank, ...oldProfile, performanceResults: oldProfile.performanceResults ?? [], experience: normalizeExperience(oldProfile.experience) });
        }
        setLoadedFor(uid); setLoading(false);
      } catch (readError) {
        if (!live) return;
        setError(readError instanceof Error ? readError.message : t("PEKI could not be loaded."));
        setLoadedFor(uid); setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [uid]);
  async function persist(next: Saved) {
    if (!uid || !supabase) throw Error(c.login);
    // Save-path guard (Phase 6.17): no new future "missed", no damage to completed workouts.
    const blocked = checkStatusTransitions(saved, next, new Date().toISOString());
    if (blocked) { const message = tSafe(planActionMessages[blocked]); setError(message); throw Error(message); }
    setSaving(true); setError("");
    try {
      const { data, error: writeError } = await supabase.rpc("peki_save_coach_state", {
        p_state: next,
        p_expected_state: saved,
      });
      if (writeError) throw writeError;
      const returned = decodePekiState(data?.state);
      if (!returned) throw Error(t("The server returned an invalid PEKI state document."));
      setSaved(returned); setEditing(false); setPendingPlan(null); setNotice(c.savedNotice);
    } catch (writeError) {
      setError(writeError instanceof Error ? writeError.message : t("Could not save the plan."));
      throw writeError;
    } finally { setSaving(false); }
  }
  function toggle(field: "trainingDays" | "footballDays" | "otherSportDays", day: number, on: boolean) {
    const values = form[field] ?? [];
    setForm({ ...form, [field]: on ? [...values, day] : values.filter((value) => value !== day) });
  }
  function create(event: FormEvent) {
    event.preventDefault(); setError("");
    try {
      const today = localDay();
      const results = benchmarkDistances.map((distanceKm) => resultFor(form, distanceKm)).filter((item): item is PekiPerformanceResult => Boolean(item && item.timeMinutes > 0 && item.date));
      const mostRecent = [...results].sort((a, b) => b.date.localeCompare(a.date))[0];
      const observedTraining = deriveObservedTraining(activities, today);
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
    const next: Saved = { schemaVersion: 1, plan: pendingPlan, history: saved ? [...(saved.history ?? []), saved.plan] : [] };
    try { await persist(next); } catch { /* error displayed */ }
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
  const linked = linkedActivityIds(saved?.plan);
  // Linkable runs come from the shared eligibility selection: unresolved or possible
  // duplicates are never offered, and Garmin history imports without EXP are included.
  const linkableRuns = useMemo(() => selectPekiRuns(activities, { from: pekiAddDays(today, -42), to: today }).used
    .map(({ activity }) => activity).filter((activity) => !linked.has(activity.id))
    .sort((a, b) => b.date.localeCompare(a.date)), [activities, today, saved?.plan]);
  const matches = useMemo(() => suggestWorkoutMatches(saved?.plan, activities, today), [saved?.plan, activities, today]);
  const volumeChecks = useMemo(() => checkWeeklyVolume(saved?.plan, activities, today).filter((item) => item.clearlyOver), [saved?.plan, activities, today]);
  const workoutById = new Map(storedWeeks.flatMap((week) => week.workouts).map((workout) => [workout.id, workout]));
  function openReflection(workoutId: string, runId = "") {
    setActiveWorkout(workoutId); setActivityId(runId); setRpe(null); setRecovery(null); setPain(null);
  }
  const next = storedWeeks.flatMap((week) => week.workouts).find((workout) => workout.status === "planned" && workout.date >= today && workout.kind !== "race");
  async function finish(workout: PlannedWorkout) {
    if (!saved || rpe === null || recovery === null || pain === null) return;
    const run = activityId ? linkableRuns.find((activity) => activity.id === activityId) : undefined;
    if (activityId && (!run || !canLinkRun(saved.plan, activities, activityId, workout.id, today))) {
      setError(t("Could not securely link the run.")); return;
    }
    const isGarminHistory = Boolean(run?.id.startsWith("garmin-import:"));
    const stamp = new Date().toISOString();
    const advice = coachAfterWorkout({ planned: workout, activity: run ? { id: run.id, date: run.date, distanceKm: run.distance, durationMinutes: run.duration, type: run.type } : undefined, rpe, recovery, pain });
    const nextPlan: PekiPlan = { ...saved.plan, weeks: storedWeeks.map((week) => ({ ...week, workouts: week.workouts.map((item) => item.id === workout.id ? { ...item, status: "completed" as const, linkedActivityId: run?.id, feedback: { rpe, recovery, pain, savedAt: stamp } } : item) })), adjustments: [...saved.plan.adjustments, { id: crypto.randomUUID(), createdAt: stamp, reason: advice.action, change: advice.message }] };
    const nextState: Saved = { schemaVersion: 1, plan: nextPlan, history: saved.history ?? [] };
    if (run && !isGarminHistory && supabase) {
      // A MYLVL activity: the locked server RPC records the link (unique per activity and workout).
      setSaving(true);
      try {
        const { data, error: rpcError } = await supabase.rpc("peki_complete_linked_workout", { p_activity_id: run.id, p_workout_id: workout.id, p_feedback: { rpe, recovery, pain } });
        if (rpcError) throw rpcError;
        const updatedState = decodePekiState(data);
        if (!updatedState) throw Error(t("The server returned an invalid PEKI state document."));
        setSaved(updatedState);
        setNotice(t("Run linked · no additional EXP."));
      } catch (rpcError) { setError(rpcError instanceof Error ? rpcError.message : t("Could not securely link the run.")); }
      finally { setSaving(false); }
    } else {
      // Self-reported, or a Garmin history import (no MYLVL activity row, never EXP): saved in the
      // user's own plan document with the existing version check against concurrent changes.
      try { await persist(nextState); if (isGarminHistory) setNotice(t("Run linked · no additional EXP.")); } catch { /* error displayed */ }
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
  if (!session) return <section className="panel peki-box"><h1>{t("PEKI")}</h1><p>{c.login}</p></section>;
  if (loading || loadedFor !== uid) return <section className="panel peki-box" role="status">{c.loading}</section>;
  const readiness = saved ? raceReadiness(saved.plan, runs.map((activity) => ({ id: activity.id, date: activity.date, distanceKm: activity.distance, durationMinutes: activity.duration, type: activity.type }))) : null;
  const warnings = pendingPlan?.warnings ?? saved?.plan.warnings ?? [];
  const selectedSummary = selected ? weeklySummary(selected) : null;
  const planWarnings = splitPlanWarnings(warnings);
  const guideView = (workout: PlannedWorkout) => {
    const guide = workoutGuide(workout, paces, observed);
    const source = workoutPaceSourceKey(guide);
    if (!guide.rpe && !(guide.pace && guide.zone)) return null;
    return <>
      {guide.rpe ? <span className="peki-workout-guide">{guide.rpe}</span> : null}
      {guide.pace && guide.zone ? <span className="peki-workout-guide peki-workout-pace" data-testid="peki-workout-pace" data-source={guide.paceSource ?? ""}>{tSafe(zoneLabels[guide.zone])} {formatPaceSeconds(guide.pace.minSecondsPerKm)}–{formatPaceSeconds(guide.pace.maxSecondsPerKm)} {t("min/km")}</span> : null}
      {source ? <small className="peki-workout-pace-source">{tSafe(source)}</small> : null}
    </>;
  };
  const trainingAnalysis = <PekiTrainingAnalysis activities={activities} plan={saved?.plan} analysis={analysis} paces={paces} observed={observed} today={today} session={session} state={saved} onPersist={persist} onStateUpdated={setSaved} />;
  const errorText = error.includes("peki_coach_state") ? c.dbError : error;
  return <div className="peki-page">
    <header className="peki-header">
      <div><div className="eyebrow">{c.eyebrow}</div><h1>{c.title}</h1><p>{c.intro}</p></div>
      {saved && !editing && <div className="peki-header-meta"><span>{km(saved.plan.profile.distanceKm)}</span><strong>{dateText(saved.plan.profile.eventDate, locale)}</strong></div>}
    </header>
    {errorText && <div className="peki-alert" role="alert">{tSafe(errorText)}</div>}
    {notice && <div className="peki-ok" role="status">{tSafe(notice)}</div>}
    {saved && editing && !pendingPlan && <section className="panel peki-current-note"><b>{c.currentPlan}: {saved.plan.profile.eventName}</b><span>{c.saved}</span></section>}

    {(!saved || editing) && <section className="panel peki-box peki-builder">
      <div className="peki-builder-head"><div><div className="eyebrow">{c.load}</div><h2>{c.createTitle}</h2></div><span className="peki-step-chip">{c.step} {step + 1} {c.of} 3</span></div>
      <div className="peki-step-track" aria-label={c.step + " " + (step + 1) + " " + c.of + " 3"}><span style={{ width: ((step + 1) * 100 / 3) + "%" }} /></div>
      <form onSubmit={create}>
        {step === 0 && <div className="peki-step-content"><h3>{c.race}</h3><p>{c.raceIntro}</p><div className="peki-grid">
          <label>{c.eventName}<input required maxLength={100} value={form.eventName} onChange={(event) => setForm({ ...form, eventName: event.target.value })} /></label>
          <label>{c.eventDate}<input required type="date" min={new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)} value={form.eventDate} onChange={(event) => setForm({ ...form, eventDate: event.target.value })} /></label>
          <label>{c.distance}<select value={form.distanceKm} onChange={(event) => setForm({ ...form, distanceKm: Number(event.target.value) as PekiProfile["distanceKm"] })}><option value="5">{t("5 km")}</option><option value="10">{t("10 km")}</option><option value="21.0975">{t("Half marathon")}</option><option value="42.195">{t("Marathon")}</option></select></label>
          <label>{c.goal}<input type="number" min="20" max="1000" step="1" value={form.goalTimeMinutes ?? ""} onChange={(event) => setForm({ ...form, goalTimeMinutes: event.target.value ? Number(event.target.value) : undefined })} /></label>
        </div></div>}
        {step === 1 && <div className="peki-step-content"><h3>{c.basics}</h3><p>{c.runningIntro}</p><div className="peki-grid">
          <label>{c.experience}<select value={normalizeExperience(form.experience)} onChange={(event) => setForm({ ...form, experience: event.target.value as PekiProfile["experience"] })}><option value="beginner">{c.beginner}</option><option value="experienced">{c.experienced}</option><option value="pro">{c.pro}</option></select></label>
          <label>{c.weekly}<input type="number" min="0" max="200" step="0.5" value={form.currentWeeklyKm || ""} placeholder={c.unknown} onChange={(event) => setForm({ ...form, currentWeeklyKm: event.target.value ? Number(event.target.value) : 0 })} /></label>
          <label>{c.longest}<input type="number" min="0" max="100" step="0.5" value={form.recentLongestKm || ""} placeholder={c.unknown} onChange={(event) => setForm({ ...form, recentLongestKm: event.target.value ? Number(event.target.value) : 0 })} /></label>
          <label>{c.consistency}<input type="number" min="0" max="52" step="1" value={form.recentConsistencyWeeks ?? ""} onChange={(event) => setForm({ ...form, recentConsistencyWeeks: event.target.value ? Number(event.target.value) : undefined })} /></label>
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
          <fieldset><legend>{c.sports}</legend><div className="peki-days">{days.map((day) => <label key={day}><input type="checkbox" checked={form.footballDays.includes(day)} onChange={(event) => toggle("footballDays", day, event.target.checked)} />{dayLabel(day, locale)}</label>)}</div></fieldset>
          <fieldset><legend>{c.otherSports}</legend><label>{c.otherSportName}<input maxLength={80} value={form.otherSportLabel ?? ""} onChange={(event) => setForm({ ...form, otherSportLabel: event.target.value || undefined })} /></label><div className="peki-days">{days.map((day) => <label key={day}><input type="checkbox" checked={(form.otherSportDays ?? []).includes(day)} onChange={(event) => toggle("otherSportDays", day, event.target.checked)} />{dayLabel(day, locale)}</label>)}</div></fieldset>
          <div className="peki-grid"><label>{c.recovery}<select value={form.recoveryBaseline ?? ""} onChange={(event) => setForm({ ...form, recoveryBaseline: event.target.value ? event.target.value as RecoveryStatus : undefined })}><option value="">{c.unknown}</option><option value="fresh">{c.fresh}</option><option value="normal">{c.normal}</option><option value="tired">{c.tired}</option><option value="very_tired">{c.veryTired}</option></select></label><label>{c.limitation}<input maxLength={160} value={form.limitationNote ?? ""} onChange={(event) => setForm({ ...form, limitationNote: event.target.value || undefined })} /><small>{c.limitationHint}</small></label></div>
        </div>}
        <div className="peki-form-actions">
          {step > 0 && <button type="button" className="secondary-button" onClick={() => setStep(step - 1)}>{c.back}</button>}
          {step < 2 && <button type="button" className="primary-button" onClick={() => setStep(step + 1)}>{c.next}</button>}
          {step === 2 && <button type="submit" className="primary-button">{c.preview}</button>}
          {(saved || pendingPlan) && <button type="button" className="text-link" onClick={() => { setPendingPlan(null); setEditing(false); setStep(0); }}>{c.cancel}</button>}
        </div>
      </form>
    </section>}

    {pendingPlan && <section className="panel peki-preview" aria-live="polite"><div><div className="eyebrow">{c.previewTitle}</div><h2>{tSafe(pendingPlan.profile.eventName)} · {km(pendingPlan.profile.distanceKm)}</h2><p>{dateText(pendingPlan.profile.eventDate, locale)} · {pendingPlan.weeks.length} {t("plan weeks")}</p></div>
      <div className="peki-preview-stat"><span>{c.peak}</span><strong>{pendingPlan.loadAssessment?.calculatedPeakKm ? km(pendingPlan.loadAssessment.calculatedPeakKm) : c.timeBasedPlan}</strong><small>{c.evidence}: {pendingPlan.loadAssessment?.confidence === "strong" ? c.confidenceStrong : pendingPlan.loadAssessment?.confidence === "moderate" ? c.confidenceModerate : c.confidenceLimited}</small></div>
      <p className="peki-estimate-note">{c.estimateNote}</p>
      {warnings.length > 0 && <div className="peki-notes"><h3>{c.warnings}</h3>{warnings.map((warning, index) => <p key={index}>{localizeEngine(warning, locale)}</p>)}</div>}
      <div className="peki-form-actions"><button className="primary-button" disabled={saving} onClick={() => void confirmPlan()}>{saving ? (locale === "de" ? "Speichere…" : "Saving…") : c.confirm}</button><button className="secondary-button" onClick={() => { setPendingPlan(null); if (saved) setEditing(false); }}>{c.cancel}</button></div>
    </section>}

    {!saved && trainingAnalysis}
    {saved && !editing && <>
      <section className="panel peki-hero"><div><div className="eyebrow">{c.yourEvent}</div><h2>{tSafe(saved.plan.profile.eventName)}</h2><p>{km(saved.plan.profile.distanceKm)} · {dateText(saved.plan.profile.eventDate, locale)}</p><div className="peki-hero-stats"><div><span>{c.goalPace}</span><b>{formatPace(saved.plan.racePaceSecondsPerKm) ?? (t("Not set"))}</b></div><div><span>{c.currentWeek}</span><b>{current?.number ?? "—"} / {weeks.length}</b></div><div><span>{t("Peak volume")}</span><b>{saved.plan.loadAssessment?.calculatedPeakKm ? km(saved.plan.loadAssessment.calculatedPeakKm) + " / wk" : c.timeBasedPlan}</b></div></div></div>
        <div className="peki-coach-note"><div className="eyebrow">{c.insight}</div><h3>{localizeEngine(readiness?.category ?? c.noData, locale)}</h3><p>{localizeEngine(readiness?.detail ?? "", locale)}</p></div>
      </section>
      {next && <section className="panel peki-next"><div><div className="eyebrow">{t("UP NEXT")} · {dateText(next.date, locale)}</div><h2>{localizeWorkoutText(next.title, locale)} · {workoutLoadText(next)}</h2><p>{localizeWorkoutText(next.purpose, locale)}</p></div><button className="primary-button" onClick={() => { const target = selectCalendarWeek(weeks, next.date); if (target) setSelectedWeekNumber(target.number); }}>{t("View week")}</button></section>}
      {planWarnings.safety.length > 0 && <section className="panel peki-notes peki-safety-notes" aria-labelledby="peki-safety-title"><h3 id="peki-safety-title">{t("Load and safety notes")}</h3>{planWarnings.safety.map((warning, index) => <p key={index}>{localizeEngine(warning, locale)}</p>)}</section>}
      {planWarnings.other.length > 0 && <details className="panel peki-notes peki-saved-notes"><summary>{t("More plan notes")} <span>{planWarnings.other.length}</span></summary>{planWarnings.other.map((warning, index) => <p key={index}>{localizeEngine(warning, locale)}</p>)}</details>}
      {volumeChecks.length > 0 && <section className="panel peki-volume-note" data-testid="peki-volume-check">
        <div className="eyebrow">{t("More running than planned")}</div>
        {volumeChecks.map((item) => <div className="peki-match-row" key={item.weekNumber + item.state}>
          <strong>{tFormat(item.state === "current" ? "This week so far: {actual} km run · {planned} km planned for the whole week" : "Last week: {actual} km run · {planned} km planned", { actual: formatMeasure(item.actualKm), planned: formatMeasure(item.plannedKm) })}</strong>
          <small className="peki-muted">{t("PEKI does not change your plan because of this. If you feel unusually tired or notice pain, tell PEKI; otherwise keep the next runs easy as planned.")}</small>
          {!item.hasFeedback && item.askWorkoutId ? <div className="peki-actions"><button type="button" className="secondary-button" onClick={() => openReflection(item.askWorkoutId!)}>{t("Report fatigue or pain")}</button></div> : null}
        </div>)}
        <small className="peki-muted">{t("Shown above 25 % over plan, the same product heuristic PEKI uses for single runs; not a scientific limit.")}</small>
      </section>}
      {(matches.suggestions.length > 0 || matches.heldBackDuplicates > 0) && <section className="panel peki-match" data-testid="peki-match-suggestions">
        <div className="eyebrow">{t("Link completed runs")}</div>
        <p className="peki-muted">{t("PEKI found runs that may belong to planned workouts. Nothing is completed until you confirm and give feedback.")}</p>
        {matches.suggestions.map((item) => <div className="peki-match-row" key={item.activityId}>
          <strong>{dateText(item.day, locale)} · {formatMeasure(item.distanceKm)} km · {formatDurationClock(item.durationMinutes)}{item.origin === "garmin_history" ? " · " + t("Garmin history, no EXP") : ""}</strong>
          {item.status === "choose" ? <small className="peki-muted">{t("Several workouts fit; choose the right one.")}</small> : null}
          <div className="peki-actions">{item.candidates.map((candidate) => { const workout = workoutById.get(candidate.workoutId); return workout ? <button type="button" className="secondary-button" key={candidate.workoutId} onClick={() => openReflection(candidate.workoutId, item.activityId)}>{localizeWorkoutText(workout.title, locale)} · {dateText(candidate.workoutDate, locale)} · {workoutLoadText(workout)}</button> : null; })}</div>
        </div>)}
        {matches.heldBackDuplicates > 0 ? <small className="peki-muted">{t("{count} run(s) are held back until a possible duplicate is resolved.").replace("{count}", String(matches.heldBackDuplicates))}</small> : null}
      </section>}
      {selected && selectedSummary && <section className="panel peki-week-view">
        <div className="peki-week-head"><div><div className="eyebrow">{c.thisWeek} · {phaseName(selected.phase, locale)}</div><h2>{c.currentWeek} {selected.number}</h2><p>{dateText(selected.startsOn, locale)} – {dateText(selected.endsOn, locale)} · {weeklyLoadText(selected)}</p></div>
          <div className="peki-week-nav"><button className="secondary-button" aria-label={c.prev} disabled={selected.number === 1} onClick={() => { const target = adjacentCalendarWeek(weeks, selected.number, -1); if (target) setSelectedWeekNumber(target.number); }}>←</button><button className="secondary-button" onClick={() => setSelectedWeekNumber(current?.number ?? 1)}>{c.todayWeek}</button><button className="secondary-button" aria-label={c.nextWeek} disabled={selected.number === weeks.length} onClick={() => { const target = adjacentCalendarWeek(weeks, selected.number, 1); if (target) setSelectedWeekNumber(target.number); }}>→</button></div>
        </div>
        <p className="peki-week-objective">{localizeEngine(selected.objective, locale)}</p>
        <div className="peki-week-summary"><strong>{selectedSummary.completedSessions}/{selectedSummary.plannedSessions}</strong><span>{c.complete} · {selectedSummary.plannedKm > 0 ? km(shownWeekKm(selected.workouts, selected, true)) + " / " + km(shownWeekKm(selected.workouts, selected)) : selectedSummary.completedMinutes + " / " + selectedSummary.plannedMinutes + " " + t("min") + " · " + selectedSummary.plannedSessions + " " + t("Time-based sessions")}</span><small>{c.noCatchup}</small></div>
        <div className="peki-calendar">{weekCalendar(selected).map((day) => <article className={"peki-day-card" + (day.rest ? " is-rest" : "")} key={day.date}>
          <div className="peki-day-date"><b>{dayLabel(new Date(day.date + "T00:00:00Z").getUTCDay(), locale)}</b><span>{dateText(day.date, locale)}</span></div>
          {day.workouts.length === 0 ? (!day.inPlan ? <div className="peki-rest"><span aria-hidden="true">·</span>{day.boundary === "before" ? c.beforePlan : c.afterEvent}</div> : <div className="peki-rest"><span aria-hidden="true">·</span>{c.rests}</div>) : day.workouts.map((workout) => <div className="peki-day-workout" key={workout.id}>
            <div className="peki-workout-top"><span className={"peki-kind-dot kind-" + workout.kind} /><div><strong>{localizeWorkoutText(workout.title, locale)}</strong><span>{workoutLoadText(workout)} · {phaseName(selected.phase, locale)}</span>{guideView(workout)}</div><b>{workout.status === "completed" ? "✓" : ""}</b></div>
            <details className="peki-workout-details"><summary>{c.detail}</summary><p><b>{c.purpose}:</b> {localizeWorkoutText(workout.purpose, locale)}</p><p><b>{c.effort}:</b> {localizeWorkoutText(workout.effort, locale)}</p>{workout.selfReportedEasyPaceSecondsPerKm ? <p><b>{c.selfReportedPace}:</b> {formatPace(workout.selfReportedEasyPaceSecondsPerKm)} · {c.paceContextOnly}</p> : null}<p><b>{c.structure}:</b> {localizeWorkoutText(workout.structure, locale)}</p></details>
            {workout.linkedActivityId && <small className="peki-linked">{c.linked}</small>}
            {workout.status === "planned" && <div className="peki-actions"><button className="secondary-button" onClick={() => openReflection(workout.id)}>{c.run}</button>{canMarkMissed(workout, today) ? <button className="text-link" onClick={() => void markMissed(workout)}>{c.missed}</button> : null}</div>}
            {workout.status === "missed" && canUndoMissed(workout) && <div className="peki-actions"><small className="peki-muted">{t("Marked as missed")}</small><button className="text-link" data-testid="peki-undo-missed" disabled={saving} onClick={() => void undoMissed(workout)}>{t("Undo missed")}</button></div>}
          </div>)}
        </article>)}</div>
      </section>}
      {activeWorkout && (() => {
        const workout = weeks.flatMap((week) => week.workouts).find((item) => item.id === activeWorkout);
        if (!workout) return null;
        return <div className="modal-scrim"><form className="activity-modal peki-box" onSubmit={(event) => { event.preventDefault(); void finish(workout); }}>
          <h2>{c.reflect}</h2><p>{c.reflectIntro}</p>
          <label className="field-label">{c.existingRun}<select value={activityId} onChange={(event) => setActivityId(event.target.value)}><option value="">{c.self}</option>{linkableRuns.map((activity) => <option key={activity.id} value={activity.id}>{formatLocaleDate(activity.date, { day: "numeric", month: "short", year: "numeric" })} · {formatMeasure(activity.distance)} km · {formatDurationClock(activity.duration)}{activity.id.startsWith("garmin-import:") ? " · " + t("Garmin history, no EXP") : ""}</option>)}</select></label>
          <fieldset className="peki-chips" data-testid="peki-feedback-rpe"><legend>{c.rpe}{rpe !== null ? ` ${rpe}/10` : ""}</legend>{Array.from({ length: 10 }, (_, index) => index + 1).map((value) => <button type="button" key={value} aria-pressed={rpe === value} className={rpe === value ? "is-on" : ""} onClick={() => setRpe(value)}>{value}</button>)}</fieldset>
          <fieldset className="peki-chips" data-testid="peki-feedback-pain"><legend>{c.painLabel}</legend>{([["none", c.none], ["mild", c.mild], ["affects_workout", c.affects]] as Array<[PainStatus, string]>).map(([value, label]) => <button type="button" key={value} aria-pressed={pain === value} className={pain === value ? "is-on" : ""} onClick={() => setPain(value)}>{label}</button>)}</fieldset>
          <fieldset className="peki-chips" data-testid="peki-feedback-recovery"><legend>{c.recoveryLabel}</legend>{([["fresh", c.fresh], ["normal", c.normal], ["tired", c.tired], ["very_tired", c.veryTired]] as Array<[RecoveryStatus, string]>).map(([value, label]) => <button type="button" key={value} aria-pressed={recovery === value} className={recovery === value ? "is-on" : ""} onClick={() => setRecovery(value)}>{label}</button>)}</fieldset>
          {(rpe === null || pain === null || recovery === null) ? <small className="peki-muted">{t("Choose effort, pain and recovery; nothing is filled in for you.")}</small> : null}
          <div className="peki-form-actions"><button className="primary-button" disabled={saving || rpe === null || pain === null || recovery === null}>{c.saveFeedback}</button><button type="button" className="secondary-button" onClick={() => setActiveWorkout("")}>{c.close}</button></div>
        </form></div>;
      })()}
      {trainingAnalysis}
      <section className="panel peki-race-day"><div className="eyebrow">{c.raceDay}</div><p>{c.raceReminder}</p></section>
      <button className="secondary-button" onClick={() => { setEditing(true); setStep(0); setPendingPlan(null); }}>{c.edit}</button>
      <p className="peki-disclaimer">{saved.history?.length ?? 0} {c.history}</p>
    </>}
    <footer className="peki-footer">
      <button type="button" className="text-link" aria-expanded={showMethodology} aria-controls="peki-methodology" onClick={() => setShowMethodology((value) => !value)}>{t("Scientific foundations & methodology")} {showMethodology ? "↑" : "→"}</button>
    </footer>
    {showMethodology && <PekiMethodology analysis={analysis} paces={paces} />}
  </div>;
}
