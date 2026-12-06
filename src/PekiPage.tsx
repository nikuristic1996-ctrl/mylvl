import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import type { Activity } from "./domain";
import { supabase } from "./supabase";
import { coachAfterWorkout, formatPace, generatePekiPlan, normalizeExperience, raceReadiness, weekCalendar, weeklySummary, normalizePlanCalendar, selectCalendarWeek, adjacentCalendarWeek, type PekiPlan, type PekiProfile, type PlannedWorkout, type RecoveryStatus, type PainStatus } from "./pekiEngine";
import { decodePekiState, type SavedPekiState } from "./pekiState";
import { PekiKnowledgePanel } from "./PekiKnowledgePanel";

type Saved = SavedPekiState;
type Props = { session: Session | null; activities: Activity[] };
type Locale = "de" | "en";
const days = [1, 2, 3, 4, 5, 6, 0];
const blank: PekiProfile = { eventName: "", eventDate: "", distanceKm: 10, currentWeeklyKm: 0, recentLongestKm: 0, experience: "beginner", trainingDays: [2, 4, 0], footballDays: [], longRunDay: 0, recoveryBaseline: "normal" };
const km = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 1 }) + " km";
const localDay = () => {
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return p.year + "-" + p.month + "-" + p.day;
};
const dayLabel = (day: number, locale: Locale) => new Intl.DateTimeFormat(locale === "de" ? "de-CH" : "en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + day)));

const copy = {
  en: {
    eyebrow: "PEKI · YOUR RUNNING COACH", title: "A plan that fits your real life.", intro: "Clear weekly guidance shaped by your running, schedule and recovery.", load: "Plan and progress",
    saved: "Your current plan stays active until you review and confirm a replacement.", step: "Step", of: "of", race: "Your event", basics: "Your running", schedule: "Your schedule",
    raceIntro: "Start with the event. A goal time is optional and never treated as current fitness.", eventName: "Event name", eventDate: "Race date", distance: "Distance", goal: "Goal finish time (minutes, optional)",
    runningIntro: "Use recent, representative information. Unknown history stays unknown.", experience: "Experience", beginner: "Beginner", experienced: "Experienced", pro: "Pro",
    weekly: "Current running per week (km)", longest: "Longest run in last 30 days (km)", consistency: "Recent consistent training weeks (optional)", performanceDistance: "Recent race or benchmark distance (km, optional)", performanceTime: "Its time in minutes (optional)",
    scheduleIntro: "Choose days you can usually train. Extra sports count as workload, not running distance.", runDays: "Available running days", longDay: "Preferred long-run day", sports: "Football / demanding other-sport days", recovery: "How has recovery felt lately?",
    fresh: "Fresh", normal: "Normal", tired: "Often tired", veryTired: "Very tired", limitation: "Training limitation (optional)", limitationHint: "Keep it brief; this is not a medical assessment.",
    back: "Back", next: "Continue", preview: "Preview my plan", currentPlan: "Current plan", previewTitle: "Plan preview", peak: "Calculated peak weekly volume", evidence: "Estimate confidence", confidenceLimited: "Limited", confidenceModerate: "Moderate", confidenceStrong: "Stronger history",
    confirm: "Confirm and save plan", cancel: "Cancel preview", savedNotice: "New plan saved. Your previous version remains in history.", estimateNote: "This is a transparent planning heuristic, not a validated safety limit or a promise of race performance.",
    yourEvent: "YOUR EVENT", goalPace: "Goal pace (arithmetic only)", currentWeek: "Week", insight: "COACH NOTE", thisWeek: "THIS WEEK", sessions: "sessions", complete: "completed", planned: "planned", noCatchup: "Missed training does not need to be caught up.",
    prev: "Previous week", nextWeek: "Next week", todayWeek: "Current week", rests: "Rest day", detail: "Workout details", purpose: "Purpose", effort: "Effort", structure: "Session",
    run: "Start reflection", missed: "Mark missed", linked: "Linked to an existing run · no extra EXP.", remaining: "YOUR PLAN", warnings: "Review notes", raceDay: "Race day", raceReminder: "Follow the event organizer's safety guidance. PEKI cannot promise a finish time.",
    history: "previous plan version(s) kept", edit: "Edit event / preview a replacement", reflect: "Reflect on workout", reflectIntro: "Optionally link a run already saved in MYLVL. This never creates an activity or EXP.", existingRun: "Saved running activity", self: "Self-reported", rpe: "Effort", recoveryLabel: "Recovery", painLabel: "Pain / discomfort", none: "None", mild: "Mild", affects: "Affected the workout", saveFeedback: "Save reflection", close: "Close",
    noData: "Not enough data yet", login: "Sign in to keep your private training plan saved.", loading: "Loading your plan…", createTitle: "Create your training plan", dbError: "PEKI storage is not ready. The owner-approved additive database migration must be applied first.",
    beforePlan: "Plan starts later", afterEvent: "After the event",
    phase: { base: "Foundation", build: "Build", specific: "Race-specific", peak: "Peak", taper: "Taper", race: "Race week" } as Record<string, string>,
  },
  de: {
    eyebrow: "PEKI · DEIN LAUFCOACH", title: "Ein Plan für deinen Alltag.", intro: "Klare Wochenübersicht, abgestimmt auf deine Läufe, Zeit und Erholung.", load: "Plan und Fortschritt",
    saved: "Dein aktueller Plan bleibt bestehen, bis du einen Ersatz prüfst und bestätigst.", step: "Schritt", of: "von", race: "Dein Event", basics: "Dein Lauftraining", schedule: "Deine Woche",
    raceIntro: "Zuerst das Event. Die Zielzeit ist optional und gilt nicht als aktuelle Fitness.", eventName: "Eventname", eventDate: "Renntag", distance: "Distanz", goal: "Zielzeit in Minuten (optional)",
    runningIntro: "Nutze aktuelle, typische Angaben. Unbekannte Trainingshistorie bleibt unbekannt.", experience: "Erfahrung", beginner: "Einsteiger/in", experienced: "Erfahren", pro: "Profi",
    weekly: "Aktuelle Laufkilometer pro Woche", longest: "Längster Lauf in den letzten 30 Tagen (km)", consistency: "Regelmässige Trainingswochen (optional)", performanceDistance: "Letzter Wettkampf oder Testlauf (km, optional)", performanceTime: "Dessen Zeit in Minuten (optional)",
    scheduleIntro: "Wähle deine üblichen Lauftage. Andere Sportarten zählen als Belastung, nicht als Laufkilometer.", runDays: "Mögliche Lauftage", longDay: "Bevorzugter langer Lauf", sports: "Fussball / andere intensive Sporttage", recovery: "Wie fühlte sich deine Erholung zuletzt an?",
    fresh: "Erholt", normal: "Normal", tired: "Oft müde", veryTired: "Sehr müde", limitation: "Trainingshinweis (optional)", limitationHint: "Kurz halten; dies ist keine medizinische Beurteilung.",
    back: "Zurück", next: "Weiter", preview: "Planvorschau erstellen", currentPlan: "Aktueller Plan", previewTitle: "Planvorschau", peak: "Berechneter Wochenhöhepunkt", evidence: "Vertrauen in die Schätzung", confidenceLimited: "Begrenzt", confidenceModerate: "Mittel", confidenceStrong: "Bessere Datenlage",
    confirm: "Plan bestätigen und speichern", cancel: "Vorschau abbrechen", savedNotice: "Neuer Plan gespeichert. Die vorherige Version bleibt im Verlauf.", estimateNote: "Eine nachvollziehbare Planungsheuristik, keine validierte Sicherheitsgrenze und kein Leistungsversprechen.",
    yourEvent: "DEIN EVENT", goalPace: "Zielpace (nur rechnerisch)", currentWeek: "Woche", insight: "COACH-HINWEIS", thisWeek: "DIESE WOCHE", sessions: "Einheiten", complete: "erledigt", planned: "geplant", noCatchup: "Ausgefallenes Training musst du nicht nachholen.",
    prev: "Vorherige Woche", nextWeek: "Nächste Woche", todayWeek: "Aktuelle Woche", rests: "Ruhetag", detail: "Details", purpose: "Zweck", effort: "Belastung", structure: "Einheit",
    run: "Rückmeldung", missed: "Als ausgefallen markieren", linked: "Mit vorhandenem Lauf verknüpft · keine zusätzliche EXP.", remaining: "DEIN PLAN", warnings: "Hinweise", raceDay: "Renntag", raceReminder: "Folge den Sicherheitshinweisen des Veranstalters. PEKI verspricht keine Zielzeit.",
    history: "frühere Planversion(en) gespeichert", edit: "Event ändern / Ersatz vorschauen", reflect: "Training reflektieren", reflectIntro: "Optional einen bereits in MYLVL gespeicherten Lauf verknüpfen. Es entstehen keine Aktivität und keine EXP.", existingRun: "Gespeicherter Lauf", self: "Selbst gemeldet", rpe: "Anstrengung", recoveryLabel: "Erholung", painLabel: "Schmerz / Beschwerden", none: "Keine", mild: "Leicht", affects: "Training beeinträchtigt", saveFeedback: "Rückmeldung speichern", close: "Schliessen",
    noData: "Noch zu wenig Daten", login: "Melde dich an, damit dein Trainingsplan privat gespeichert wird.", loading: "Dein Plan wird geladen…", createTitle: "Trainingsplan erstellen", dbError: "Der PEKI-Speicher ist noch nicht eingerichtet. Zuerst muss die freigegebene additive Datenbankmigration angewendet werden.",
    beforePlan: "Plan beginnt später", afterEvent: "Nach dem Event",
    phase: { base: "Grundlage", build: "Aufbau", specific: "Eventspezifisch", peak: "Spitze", taper: "Taper", race: "Renntag" } as Record<string, string>,
  },
};
function localizeEngine(text: string, locale: Locale) {
  if (locale === "en") {
    const map: [string, string][] = [
      ["Du hast Schmerzen angegeben, die das Training beeinflussen.", "You reported pain that affects training. Pause automatic progression and seek professional advice for persistent or worsening symptoms. PEKI does not diagnose."],
      ["Die Einheit war außergewöhnlich belastend.", "That session felt unusually demanding. Prioritize recovery; replace the next hard session with an easy run or rest for now."],
      ["Ein verpasster Lauf wird nicht nachgeholt", "A missed run is not made up or stacked onto the next day. The rest of the plan stays unchanged for now."],
      ["Kein Nachholen nötig", "No need to make up missed training — recovery is part of the plan."],
      ["Plan wie vorgesehen fortsetzen", "Continue the plan as written."],
      ["Noch nicht genug Daten", "Not enough data yet"],
      ["PEKI braucht mehrere aktuelle Läufe", "PEKI needs several recent runs before it can describe your preparation."],
      ["Die Vorbereitung geht in die Entlastung.", "Training is tapering. Do not make up missed sessions."],
      ["Die geplanten längeren und kontrollierten Einheiten", "Planned long and controlled sessions are building event-specific preparation gradually."],
    ];
    return map.find(([from]) => text.startsWith(from))?.[1] ?? text;
  }
  const map: [string, string][] = [
    ["Training history is limited.", "Die Trainingshistorie ist begrenzt. Die ersten Wochen sind bewusst vorsichtig geplant."],
    ["Your longest recent run is high", "Dein längster Lauf ist im Verhältnis zum Wochenumfang hoch. Bitte prüfe beide Angaben."],
    ["Preparation time is short", "Die Vorbereitung ist für diese Distanz kurz. Fehlende Vorbereitung lässt sich nicht nachholen."],
    ["Reported running volume is low", "Der gemeldete Laufumfang ist für diese Distanz niedrig. Das ist ein Planungshinweis, keine Prognose."],
    ["Goal pace is arithmetic only.", "Die Zielpace ist nur rechnerisch und wird weder als Fitness noch als Trainingstempo verwendet."],
    ["Football and other demanding sports", "Fussball und andere intensive Sportarten zählen als zusätzliche Belastung."],
    ["Recent week-to-week consistency is unknown.", "Die Regelmässigkeit der letzten Trainingswochen ist unbekannt. Die Schätzung nutzt deshalb einen vorsichtigen Standardwert."],
    ["No recent performance result was supplied.", "Es wurde kein aktueller Wettkampf oder Testlauf angegeben. Die Einheiten nutzen Belastungshinweise statt erfundener Tempi."],
    ["You entered a training limitation.", "Du hast einen Trainingshinweis eingetragen. Bei anhaltenden oder stärkeren Beschwerden hole fachlichen Rat ein."],
  ];
  return map.find(([from]) => text.startsWith(from))?.[1] ?? text;
}
const phaseName = (phase: string, locale: Locale) => copy[locale].phase[phase] ?? phase;
function localizeWorkoutText(text: string, locale: Locale) {
  if (locale === "en") return text;
  const replacements: [string, string][] = [
    ["Long easy run", "Langer lockerer Lauf"], ["Easy run", "Lockerer Lauf"], ["Controlled quality session", "Kontrollierte Tempoeinheit"], ["Race day", "Renntag"],
    ["Build endurance while keeping the effort relaxed; shorten it if recovery is poor.", "Ausdauer locker aufbauen; bei ungenügender Erholung verkürzen."],
    ["Practice controlled sustained effort; this is not an all-out test.", "Kontrollierte Belastung üben; kein Maximaltest."], ["Build repeatable easy training and leave room to recover.", "Lockere, regelmässige Läufe aufbauen und Erholung einplanen."],
    ["Controlled, RPE 6–7; finish with control", "Kontrolliert, RPE 6–7; mit Reserven beenden"], ["Easy, conversational effort, RPE 3–4", "Locker, Gesprächstempo, RPE 3–4"],
    ["Continuous relaxed running. Use the talk test; pace targets are omitted unless current fitness data supports them.", "Durchgehend locker laufen. Gesprächstest nutzen; Tempi gibt es nur bei ausreichenden Fitnessdaten."],
    ["Continuous relaxed running. Fuel and hydrate appropriately for your duration; slow down or shorten if effort rises unusually.", "Durchgehend locker laufen. Verpflegung der Dauer anpassen; bei ungewöhnlicher Belastung Tempo reduzieren oder verkürzen."],
    ["Follow the event's own safety, pacing and fueling guidance. Start controlled; no result is guaranteed.", "Sicherheits-, Tempo- und Verpflegungshinweise des Veranstalters beachten. Kontrolliert starten; ein Ergebnis ist nicht garantiert."],
    ["User-paced event effort; the plan does not prescribe goal pace as current fitness.", "Selbst eingeteilte Eventbelastung; die Zielpace gilt nicht als aktuelle Fitness."],
  ];
  return replacements.reduce((value, [from, to]) => value.replace(from, to), text);
}
const dateText = (date: string, locale: Locale) => new Intl.DateTimeFormat(locale === "de" ? "de-CH" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));

export function PekiPage({ session, activities }: Props) {
  const uid = session?.user.id;
  const locale: Locale = typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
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
  const [rpe, setRpe] = useState(5);
  const [recovery, setRecovery] = useState<RecoveryStatus>("normal");
  const [pain, setPain] = useState<PainStatus>("none");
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
          setForm({ ...blank, ...oldProfile, experience: normalizeExperience(oldProfile.experience) });
        }
        setLoadedFor(uid); setLoading(false);
      } catch (readError) {
        if (!live) return;
        setError(readError instanceof Error ? readError.message : "PEKI could not be loaded.");
        setLoadedFor(uid); setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [uid]);
  async function persist(next: Saved) {
    if (!uid || !supabase) throw Error(c.login);
    setSaving(true); setError("");
    try {
      const { error: writeError } = await supabase.from("peki_coach_state").upsert({ user_id: uid, state: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      if (writeError) throw writeError;
      setSaved(next); setEditing(false); setPendingPlan(null); setNotice(c.savedNotice);
    } catch (writeError) {
      setError(writeError instanceof Error ? writeError.message : "Could not save the plan.");
      throw writeError;
    } finally { setSaving(false); }
  }
  function toggle(field: "trainingDays" | "footballDays", day: number, on: boolean) {
    const values = form[field];
    setForm({ ...form, [field]: on ? [...values, day] : values.filter((value) => value !== day) });
  }
  function create(event: FormEvent) {
    event.preventDefault(); setError("");
    try { setPendingPlan(generatePekiPlan({ ...form, today: localDay() })); }
    catch (generationError) { setError(generationError instanceof Error ? generationError.message : "Could not build a plan."); }
  }
  async function confirmPlan() {
    if (!pendingPlan) return;
    const next: Saved = { schemaVersion: 1, plan: pendingPlan, history: saved ? [...(saved.history ?? []), saved.plan] : [] };
    try { await persist(next); } catch { /* error displayed */ }
  }
  const runs = useMemo(() => activities.filter((activity) => activity.type.toLowerCase() === "running" && !activity.demo && activity.validationStatus !== "rejected" && activity.providerDetails?.awardStatus !== "duplicate_review" && !(activity.providerDetails?.possibleDuplicateCount ?? 0)), [activities]);
  const storedWeeks = saved?.plan.weeks ?? [];
  const linkableRuns = runs.filter((activity) => !activity.id.startsWith("garmin-import:"));
  const weeks = useMemo(() => normalizePlanCalendar(storedWeeks), [storedWeeks]);
  const today = localDay();
  const current = selectCalendarWeek(weeks, today);
  const selected = selectCalendarWeek(weeks, today, selectedWeekNumber);
  useEffect(() => { if (current && (selectedWeekNumber === null || !weeks.some((week) => week.number === selectedWeekNumber))) setSelectedWeekNumber(current.number); }, [current?.number, selectedWeekNumber, weeks.length]);
  const linked = new Set(storedWeeks.flatMap((week) => week.workouts.map((workout) => workout.linkedActivityId).filter((id): id is string => Boolean(id))));
  const next = storedWeeks.flatMap((week) => week.workouts).find((workout) => workout.status === "planned" && workout.date >= today && workout.kind !== "race");
  async function finish(workout: PlannedWorkout) {
    if (!saved) return;
    const candidateRun = runs.find((activity) => activity.id === activityId);
    const run = candidateRun && !candidateRun.id.startsWith("garmin-import:") ? candidateRun : undefined;
    const stamp = new Date().toISOString();
    const advice = coachAfterWorkout({ planned: workout, activity: run ? { id: run.id, date: run.date, distanceKm: run.distance, durationMinutes: run.duration, type: run.type } : undefined, rpe, recovery, pain });
    const nextPlan: PekiPlan = { ...saved.plan, weeks: storedWeeks.map((week) => ({ ...week, workouts: week.workouts.map((item) => item.id === workout.id ? { ...item, status: "completed" as const, linkedActivityId: run?.id, feedback: { rpe, recovery, pain, savedAt: stamp } } : item) })), adjustments: [...saved.plan.adjustments, { id: crypto.randomUUID(), createdAt: stamp, reason: advice.action, change: advice.message }] };
    const nextState: Saved = { schemaVersion: 1, plan: nextPlan, history: saved.history ?? [] };
    if (run && supabase) {
      setSaving(true);
      try {
        const { data, error: rpcError } = await supabase.rpc("peki_complete_linked_workout", { p_activity_id: run.id, p_workout_id: workout.id, p_feedback: { rpe, recovery, pain } });
        if (rpcError) throw rpcError;
        const updatedState = decodePekiState(data);
        if (!updatedState) throw Error("The server returned an invalid PEKI state document.");
        setSaved(updatedState);
        setNotice(locale === "de" ? "Lauf verknüpft · keine zusätzliche EXP." : "Run linked · no additional EXP.");
      } catch (rpcError) { setError(rpcError instanceof Error ? rpcError.message : "Could not securely link the run."); }
      finally { setSaving(false); }
    } else {
      try { await persist(nextState); } catch { /* error displayed */ }
    }
    setActiveWorkout(""); setActivityId("");
  }
  async function markMissed(workout: PlannedWorkout) {
    if (!saved) return;
    const stamp = new Date().toISOString();
    const advice = coachAfterWorkout({ planned: workout, missed: true });
    const nextPlan: PekiPlan = { ...saved.plan, weeks: storedWeeks.map((week) => ({ ...week, workouts: week.workouts.map((item) => item.id === workout.id ? { ...item, status: "missed" as const } : item) })), adjustments: [...saved.plan.adjustments, { id: crypto.randomUUID(), createdAt: stamp, reason: "missed", change: advice.message }] };
    try { await persist({ schemaVersion: 1, plan: nextPlan, history: saved.history ?? [] }); } catch { /* error displayed */ }
  }
  if (!session) return <section className="panel peki-box"><h1>PEKI</h1><p>{c.login}</p></section>;
  if (loading || loadedFor !== uid) return <section className="panel peki-box" role="status">{c.loading}</section>;
  const readiness = saved ? raceReadiness(saved.plan, runs.map((activity) => ({ id: activity.id, date: activity.date, distanceKm: activity.distance, durationMinutes: activity.duration, type: activity.type }))) : null;
  const warnings = pendingPlan?.warnings ?? saved?.plan.warnings ?? [];
  const selectedSummary = selected ? weeklySummary(selected) : null;
  const errorText = error.includes("peki_coach_state") ? c.dbError : error;
  return <div className="peki-page">
    <header className="peki-header">
      <div><div className="eyebrow">{c.eyebrow}</div><h1>{c.title}</h1><p>{c.intro}</p></div>
      {saved && !editing && <div className="peki-header-meta"><span>{saved.plan.profile.distanceKm} km</span><strong>{dateText(saved.plan.profile.eventDate, locale)}</strong></div>}
    </header>
    <PekiKnowledgePanel locale={locale} />
    {errorText && <div className="peki-alert" role="alert">{errorText}</div>}
    {notice && <div className="peki-ok" role="status">{notice}</div>}
    {saved && editing && !pendingPlan && <section className="panel peki-current-note"><b>{c.currentPlan}: {saved.plan.profile.eventName}</b><span>{c.saved}</span></section>}

    {(!saved || editing) && <section className="panel peki-box peki-builder">
      <div className="peki-builder-head"><div><div className="eyebrow">{c.load}</div><h2>{c.createTitle}</h2></div><span className="peki-step-chip">{c.step} {step + 1} {c.of} 3</span></div>
      <div className="peki-step-track" aria-label={c.step + " " + (step + 1) + " " + c.of + " 3"}><span style={{ width: ((step + 1) * 100 / 3) + "%" }} /></div>
      <form onSubmit={create}>
        {step === 0 && <div className="peki-step-content"><h3>{c.race}</h3><p>{c.raceIntro}</p><div className="peki-grid">
          <label>{c.eventName}<input required maxLength={100} value={form.eventName} onChange={(event) => setForm({ ...form, eventName: event.target.value })} /></label>
          <label>{c.eventDate}<input required type="date" min={new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)} value={form.eventDate} onChange={(event) => setForm({ ...form, eventDate: event.target.value })} /></label>
          <label>{c.distance}<select value={form.distanceKm} onChange={(event) => setForm({ ...form, distanceKm: Number(event.target.value) as PekiProfile["distanceKm"] })}><option value="5">5 km</option><option value="10">10 km</option><option value="21.0975">Half marathon</option><option value="42.195">Marathon</option></select></label>
          <label>{c.goal}<input type="number" min="20" max="1000" step="1" value={form.goalTimeMinutes ?? ""} onChange={(event) => setForm({ ...form, goalTimeMinutes: event.target.value ? Number(event.target.value) : undefined })} /></label>
        </div></div>}
        {step === 1 && <div className="peki-step-content"><h3>{c.basics}</h3><p>{c.runningIntro}</p><div className="peki-grid">
          <label>{c.experience}<select value={normalizeExperience(form.experience)} onChange={(event) => setForm({ ...form, experience: event.target.value as PekiProfile["experience"] })}><option value="beginner">{c.beginner}</option><option value="experienced">{c.experienced}</option><option value="pro">{c.pro}</option></select></label>
          <label>{c.weekly}<input required type="number" min="0" max="200" step="0.5" value={form.currentWeeklyKm} onChange={(event) => setForm({ ...form, currentWeeklyKm: Number(event.target.value) })} /></label>
          <label>{c.longest}<input required type="number" min="0" max="100" step="0.5" value={form.recentLongestKm} onChange={(event) => setForm({ ...form, recentLongestKm: Number(event.target.value) })} /></label>
          <label>{c.consistency}<input type="number" min="0" max="52" step="1" value={form.recentConsistencyWeeks ?? ""} onChange={(event) => setForm({ ...form, recentConsistencyWeeks: event.target.value ? Number(event.target.value) : undefined })} /></label>
          <label>{c.performanceDistance}<input type="number" min="1" max="100" step="0.1" value={form.performanceDistanceKm ?? ""} onChange={(event) => setForm({ ...form, performanceDistanceKm: event.target.value ? Number(event.target.value) : undefined })} /></label>
          <label>{c.performanceTime}<input type="number" min="3" max="1000" step="0.1" value={form.performanceTimeMinutes ?? ""} onChange={(event) => setForm({ ...form, performanceTimeMinutes: event.target.value ? Number(event.target.value) : undefined })} /></label>
        </div><p className="peki-field-hint">{locale === "de" ? "Wettkampf und Zeit gemeinsam ausfüllen oder beide leer lassen." : "Enter both benchmark distance and time, or leave both blank."}</p></div>}
        {step === 2 && <div className="peki-step-content"><h3>{c.schedule}</h3><p>{c.scheduleIntro}</p>
          <fieldset><legend>{c.runDays}</legend><div className="peki-days">{days.map((day) => <label key={day}><input type="checkbox" checked={form.trainingDays.includes(day)} onChange={(event) => toggle("trainingDays", day, event.target.checked)} />{dayLabel(day, locale)}</label>)}</div></fieldset>
          <label className="peki-select-field">{c.longDay}<select value={form.longRunDay ?? ""} onChange={(event) => setForm({ ...form, longRunDay: event.target.value ? Number(event.target.value) : undefined })}><option value="">{locale === "de" ? "Automatisch wählen" : "Choose automatically"}</option>{days.map((day) => <option key={day} value={day}>{dayLabel(day, locale)}</option>)}</select></label>
          <fieldset><legend>{c.sports}</legend><div className="peki-days">{days.map((day) => <label key={day}><input type="checkbox" checked={form.footballDays.includes(day)} onChange={(event) => toggle("footballDays", day, event.target.checked)} />{dayLabel(day, locale)}</label>)}</div></fieldset>
          <div className="peki-grid"><label>{c.recovery}<select value={form.recoveryBaseline ?? "normal"} onChange={(event) => setForm({ ...form, recoveryBaseline: event.target.value as RecoveryStatus })}><option value="fresh">{c.fresh}</option><option value="normal">{c.normal}</option><option value="tired">{c.tired}</option><option value="very_tired">{c.veryTired}</option></select></label><label>{c.limitation}<input maxLength={160} value={form.limitationNote ?? ""} onChange={(event) => setForm({ ...form, limitationNote: event.target.value || undefined })} /><small>{c.limitationHint}</small></label></div>
        </div>}
        <div className="peki-form-actions">
          {step > 0 && <button type="button" className="secondary-button" onClick={() => setStep(step - 1)}>{c.back}</button>}
          {step < 2 && <button type="button" className="primary-button" onClick={() => setStep(step + 1)}>{c.next}</button>}
          {step === 2 && <button type="submit" className="primary-button">{c.preview}</button>}
          {(saved || pendingPlan) && <button type="button" className="text-link" onClick={() => { setPendingPlan(null); setEditing(false); setStep(0); }}>{c.cancel}</button>}
        </div>
      </form>
    </section>}

    {pendingPlan && <section className="panel peki-preview" aria-live="polite"><div><div className="eyebrow">{c.previewTitle}</div><h2>{pendingPlan.profile.eventName} · {pendingPlan.profile.distanceKm} km</h2><p>{dateText(pendingPlan.profile.eventDate, locale)} · {pendingPlan.weeks.length} {locale === "de" ? "Planwochen" : "plan weeks"}</p></div>
      <div className="peki-preview-stat"><span>{c.peak}</span><strong>{km(pendingPlan.loadAssessment?.calculatedPeakKm ?? 0)}</strong><small>{c.evidence}: {pendingPlan.loadAssessment?.confidence === "strong" ? c.confidenceStrong : pendingPlan.loadAssessment?.confidence === "moderate" ? c.confidenceModerate : c.confidenceLimited}</small></div>
      <p className="peki-estimate-note">{c.estimateNote}</p>
      {warnings.length > 0 && <div className="peki-notes"><h3>{c.warnings}</h3>{warnings.map((warning, index) => <p key={index}>{localizeEngine(warning, locale)}</p>)}</div>}
      <div className="peki-form-actions"><button className="primary-button" disabled={saving} onClick={() => void confirmPlan()}>{saving ? (locale === "de" ? "Speichere…" : "Saving…") : c.confirm}</button><button className="secondary-button" onClick={() => { setPendingPlan(null); if (saved) setEditing(false); }}>{c.cancel}</button></div>
    </section>}

    {saved && !editing && <>
      <section className="panel peki-hero"><div><div className="eyebrow">{c.yourEvent}</div><h2>{saved.plan.profile.eventName}</h2><p>{saved.plan.profile.distanceKm} km · {dateText(saved.plan.profile.eventDate, locale)}</p><div className="peki-hero-stats"><div><span>{c.goalPace}</span><b>{formatPace(saved.plan.racePaceSecondsPerKm) ?? (locale === "de" ? "Nicht gesetzt" : "Not set")}</b></div><div><span>{c.currentWeek}</span><b>{current?.number ?? "—"} / {weeks.length}</b></div><div><span>{locale === "de" ? "Spitzenumfang" : "Peak volume"}</span><b>{km(saved.plan.loadAssessment?.calculatedPeakKm ?? 0)} / wk</b></div></div></div>
        <div className="peki-coach-note"><div className="eyebrow">{c.insight}</div><h3>{localizeEngine(readiness?.category ?? c.noData, locale)}</h3><p>{localizeEngine(readiness?.detail ?? "", locale)}</p></div>
      </section>
      {next && <section className="panel peki-next"><div><div className="eyebrow">{locale === "de" ? "ALS NÄCHSTES" : "UP NEXT"} · {dateText(next.date, locale)}</div><h2>{localizeWorkoutText(next.title, locale)} · {km(next.distanceKm)}</h2><p>{localizeWorkoutText(next.purpose, locale)}</p></div><button className="primary-button" onClick={() => { const target = selectCalendarWeek(weeks, next.date); if (target) setSelectedWeekNumber(target.number); }}>{locale === "de" ? "Woche ansehen" : "View week"}</button></section>}
      {warnings.length > 0 && <details className="panel peki-notes peki-saved-notes"><summary>{c.warnings} <span>{warnings.length}</span></summary>{warnings.map((warning, index) => <p key={index}>{localizeEngine(warning, locale)}</p>)}</details>}
      {selected && selectedSummary && <section className="panel peki-week-view">
        <div className="peki-week-head"><div><div className="eyebrow">{c.thisWeek} · {phaseName(selected.phase, locale)}</div><h2>{c.currentWeek} {selected.number}</h2><p>{dateText(selected.startsOn, locale)} – {dateText(selected.endsOn, locale)} · {km(selected.plannedKm)}</p></div>
          <div className="peki-week-nav"><button className="secondary-button" aria-label={c.prev} disabled={selected.number === 1} onClick={() => { const target = adjacentCalendarWeek(weeks, selected.number, -1); if (target) setSelectedWeekNumber(target.number); }}>←</button><button className="secondary-button" onClick={() => setSelectedWeekNumber(current?.number ?? 1)}>{c.todayWeek}</button><button className="secondary-button" aria-label={c.nextWeek} disabled={selected.number === weeks.length} onClick={() => { const target = adjacentCalendarWeek(weeks, selected.number, 1); if (target) setSelectedWeekNumber(target.number); }}>→</button></div>
        </div>
        <p className="peki-week-objective">{selected.objective}</p>
        <div className="peki-week-summary"><strong>{selectedSummary.completedSessions}/{selectedSummary.plannedSessions}</strong><span>{c.complete} · {km(selectedSummary.completedKm)} / {km(selectedSummary.plannedKm)}</span><small>{c.noCatchup}</small></div>
        <div className="peki-calendar">{weekCalendar(selected).map((day) => <article className={"peki-day-card" + (day.rest ? " is-rest" : "")} key={day.date}>
          <div className="peki-day-date"><b>{dayLabel(new Date(day.date + "T00:00:00Z").getUTCDay(), locale)}</b><span>{dateText(day.date, locale)}</span></div>
          {day.workouts.length === 0 ? (!day.inPlan ? <div className="peki-rest"><span aria-hidden="true">·</span>{day.boundary === "before" ? c.beforePlan : c.afterEvent}</div> : <div className="peki-rest"><span aria-hidden="true">·</span>{c.rests}</div>) : day.workouts.map((workout) => <div className="peki-day-workout" key={workout.id}>
            <div className="peki-workout-top"><span className={"peki-kind-dot kind-" + workout.kind} /><div><strong>{localizeWorkoutText(workout.title, locale)}</strong><span>{km(workout.distanceKm)} · {phaseName(selected.phase, locale)}</span></div><b>{workout.status === "completed" ? "✓" : ""}</b></div>
            <details className="peki-workout-details"><summary>{c.detail}</summary><p><b>{c.purpose}:</b> {localizeWorkoutText(workout.purpose, locale)}</p><p><b>{c.effort}:</b> {localizeWorkoutText(workout.effort, locale)}</p><p><b>{c.structure}:</b> {localizeWorkoutText(workout.structure, locale)}</p></details>
            {workout.linkedActivityId && <small className="peki-linked">{c.linked}</small>}
            {workout.status === "planned" && <div className="peki-actions"><button className="secondary-button" onClick={() => { setActiveWorkout(workout.id); setActivityId(""); }}>{c.run}</button><button className="text-link" onClick={() => void markMissed(workout)}>{c.missed}</button></div>}
          </div>)}
        </article>)}</div>
      </section>}
      {activeWorkout && (() => {
        const workout = weeks.flatMap((week) => week.workouts).find((item) => item.id === activeWorkout);
        if (!workout) return null;
        return <div className="modal-scrim"><form className="activity-modal peki-box" onSubmit={(event) => { event.preventDefault(); void finish(workout); }}>
          <h2>{c.reflect}</h2><p>{c.reflectIntro}</p>
          <label className="field-label">{c.existingRun}<select value={activityId} onChange={(event) => setActivityId(event.target.value)}><option value="">{c.self}</option>{linkableRuns.filter((activity) => !linked.has(activity.id)).map((activity) => <option key={activity.id} value={activity.id}>{activity.date.slice(0, 10)} · {activity.distance ?? "—"} km · {activity.duration} min</option>)}</select></label>
          <label className="field-label">{c.rpe} {rpe}/10<input type="range" min="1" max="10" value={rpe} onChange={(event) => setRpe(Number(event.target.value))} /></label>
          <label className="field-label">{c.recoveryLabel}<select value={recovery} onChange={(event) => setRecovery(event.target.value as RecoveryStatus)}><option value="fresh">{c.fresh}</option><option value="normal">{c.normal}</option><option value="tired">{c.tired}</option><option value="very_tired">{c.veryTired}</option></select></label>
          <label className="field-label">{c.painLabel}<select value={pain} onChange={(event) => setPain(event.target.value as PainStatus)}><option value="none">{c.none}</option><option value="mild">{c.mild}</option><option value="affects_workout">{c.affects}</option></select></label>
          <div className="peki-form-actions"><button className="primary-button" disabled={saving}>{c.saveFeedback}</button><button type="button" className="secondary-button" onClick={() => setActiveWorkout("")}>{c.close}</button></div>
        </form></div>;
      })()}
      <section className="panel peki-race-day"><div className="eyebrow">{c.raceDay}</div><p>{c.raceReminder}</p></section>
      <button className="secondary-button" onClick={() => { setEditing(true); setStep(0); setPendingPlan(null); }}>{c.edit}</button>
      <p className="peki-disclaimer">{saved.history?.length ?? 0} {c.history}</p>
    </>}
  </div>;
}
