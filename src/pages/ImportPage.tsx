import { Check, ChevronRight, Copy, ImagePlus, Link2, ListChecks, PartyPopper, PencilLine, RotateCcw, ScanText, Shield, TriangleAlert, Upload, Watch, X } from "lucide-react";
import { Link } from "react-router-dom";
import { type FormEvent, useEffect, useReducer, useRef, useState } from "react";
import type { Activity, ActivityType } from "../../shared/domain/activity/activity.ts";
import { estimateRunningSteps } from "../../shared/domain/activity/stepEstimation.ts";
import { CpInfo, CpSubHeader } from "../components/cp/ui";
import { EffortField } from "../components/EffortField";
import { activityIcon } from "../features/activities/activityFormat";
import { activityTypes } from "../features/activities/activityXp";
import "../features/import/import.css";
import { confirmedImportMetrics } from "../features/import/confirmedImportMetrics";
import { canSaveReviewedImport, importReviewReducer, initialImportReviewState, isReviewConfirmed, type ReviewedValues, reviewFieldsNeedingConfirmation } from "../features/import/importReview";
import { monotonicPercent, ocrProgressDisplay } from "../features/import/ocrProgress";
import { fingerprintScreenshot, OcrCancelledError, parseLocalizedNumber, type ScreenshotDraft, screenshotFileError, type ScreenshotOcrDiagnostics, type ScreenshotParseReport } from "../features/import/screenshotOcr";
import { locked, provenance } from "../features/import/evidenceReview";
import { getActiveLocale, formatLocaleDate, formatLocaleNumber, formatMeasure, localizeOcrMessage, t, tFormat, type TranslationKey, tSafe } from "../i18n/i18n";

import { analyzeFiles, fitNotes, isDetail } from "../features/import/screenshotBundle";
import { importRunDetails } from "../features/import/importRunDetails.ts";

type ImportDraft = ScreenshotDraft;
type OcrWorkflowStatus = "idle" | "loading" | "recognizing" | "success" | "partial" | "failed" | "manual";
const fieldLabels: Record<string, string> = {
  type: "activity type", date: "activity date", time: "start time", duration: "duration", distance: "distance", sourceApp: "source app",
  pace: "average pace", heartRate: "average heart rate",
};
const conflictLabels: Record<string, [string, string]> = {
  type: ["Trainingsart", "Activity type"], date: ["Datum", "Date"], time: ["Startzeit", "Start time"], endTime: ["Endzeit", "End time"],
  duration: ["Dauer", "Duration"], movingDurationMinutes: ["Bewegungszeit (min)", "Moving time (min)"], distance: ["Distanz (km)", "Distance (km)"],
  pace: ["Durchschnittspace", "Average pace"], speedKmh: ["Tempo (km/h)", "Speed (km/h)"], heartRate: ["Durchschnittspuls", "Average heart rate"],
  maxHeartRate: ["Maximalpuls", "Maximum heart rate"], steps: ["Schritte", "Steps"], elevation: ["Höhenmeter", "Elevation gain (m)"],
  calories: ["Kalorien", "Calories"], activeCalories: ["Aktive Kalorien", "Active calories"], totalCalories: ["Gesamtkalorien", "Total calories"],
  restingCalories: ["Ruhekalorien", "Resting calories"], sourceApp: ["Quelle", "Source app"], cadence: ["Schrittfrequenz", "Cadence"],
  trainingType: ["Trainingstyp", "Workout type"], powerWatts: ["Leistung (W)", "Power (W)"], exertionScore: ["Anstrengung", "Effort"],
};
function conflictValue(field: string, value: string) {
  if (field === "type") return t(value as TranslationKey);
  if (field !== "duration" || !value.endsWith(" s")) return value;
  const seconds = parseInt(value, 10), two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}
const MYLVL_APP_VERSION = "0.1.0";
function dateTimeTimeIsFuture(value: Date) { return value.getTime() > Date.now(); }
function uuidFromHex(hex: string) {
  const raw = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  return raw;
}
function Thumbnail({image}: {image:File}) {
  const [url,setUrl] = useState("");
  useEffect(() => {
    const src = URL.createObjectURL(image);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  },[image]);
  return url ? <img src={url} alt={t("Uploaded activity screenshot")} /> : null;
}
/** Phase 8.4d: readable names for technical OCR phases (display only; the phase values themselves are unchanged). */
function ocrPhaseLabel(phase: string): string {
  const pass = /^Recognizing screenshot \((\d+)\/(\d+)\)$/.exec(phase);
  if (pass) return tFormat("Reading text · pass {pass} of {total}", { pass: pass[1], total: pass[2] });
  const known: Record<string, TranslationKey> = {
    "Preparing screenshot": "Preparing screenshot",
    "Loading OCR engine": "Loading OCR engine",
    "Starting OCR worker": "Starting text recognition",
    "Matching labels and values": "Matching labels and values",
    "Reading text": "Reading text",
  };
  if (known[phase]) return t(known[phase]);
  return /tesseract|api|lang|initializ|load/i.test(phase) ? t("Preparing text recognition") : /recogniz/i.test(phase) ? t("Reading text") : tSafe(phase);
}

export function ImportPage({
  addActivity,
  userId,
  activities,
  heightCm,
}: {
  addActivity: (activity: Activity) => Promise<boolean>;
  userId: string | null;
  activities: Activity[];
  heightCm?: number;
}) {
  const [files,setFiles] = useState<File[]>([]);
  const file = files[0];
  const [batch,setBatch] = useState<Awaited<ReturnType<typeof analyzeFiles>> | null>(null);
  const [resolved,setResolved] = useState<Record<string,string>>({});
  const [same,setSame] = useState(false);
  const [saving,setSaving] = useState(false);
  const needsChoice = (files.length>1 && !same) || batch?.conflicts.some(c=>!resolved[c.field]);
  const replace = useRef<number | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = picker.current;
    const reset = () => { replace.current=null; };
    input?.addEventListener("cancel",reset);
    return () => input?.removeEventListener("cancel",reset);
  },[]);
  const [analyzing, setAnalyzing] = useState(false);
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  // OCR flagged an EXP-relevant field as uncertain: the user must confirm the
  // reviewed values. The confirmation is bound to those exact values and to the
  // OCR session (see importReview.ts), so any later edit or new image/run voids it.
  const [review, dispatchReview] = useReducer(importReviewReducer, initialImportReviewState);
  // Cancels a running OCR (new image, image removed, cancel button or page left).
  const ocrAbort = useRef<AbortController | null>(null);
  const cancelOcr = () => { ocrAbort.current?.abort(); ocrAbort.current = null; };
  useEffect(() => () => ocrAbort.current?.abort(), []);
  const [ocrState, setOcrState] = useState<OcrWorkflowStatus>("idle");
  const [ocrError, setOcrError] = useState("");
  const [ocrPhase, setOcrPhase] = useState("");
  const [status, setStatus] = useState("");
  const [ocrPercent, setOcrPercent] = useState<number | null>(null);
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [ocrRawText, setOcrRawText] = useState("");
  const [ocrLanguages, setOcrLanguages] = useState("");
  const [ocrReport, setOcrReport] = useState<ScreenshotParseReport | null>(null);
  const [ocrImageDiagnostics, setOcrImageDiagnostics] = useState<ScreenshotOcrDiagnostics | null>(null);
  const [ocrCopyStatus, setOcrCopyStatus] = useState("");
  const de = getActiveLocale().startsWith("de");
  const [target, setTarget] = useState("");
  const [correcting, setCorrecting] = useState(false);
  const [effort, setEffort] = useState("");
  const [possibleDuplicate, setPossibleDuplicate] = useState<Activity | null>(null);
  const [stepSource, setStepSource] = useState<"measured" | "estimated" | "manual" | null>(null);
  const stepEstimate = draft ? estimateRunningSteps({
    type: draft.type, distanceKm: parseLocalizedNumber(draft.distance), pace: draft.pace, heightCm,
    measuredSteps: stepSource === "measured" ? parseLocalizedNumber(draft.steps) : undefined,
    cadence: parseLocalizedNumber(draft.cadence ?? ""), cadenceUnit: draft.cadenceUnit,
    movingDurationMinutes: parseLocalizedNumber(draft.movingDurationMinutes ?? ""), activities,
  }) : null;
  const displayedSteps = draft ? stepSource === "measured" || stepSource === "manual" ? draft.steps : String(stepEstimate?.steps ?? draft.steps ?? "") : "";
  const effectiveStepSource = stepSource ?? (stepEstimate?.steps !== null && stepEstimate?.steps !== undefined ? "estimated" : null);
  const select = (incoming:File[], index:number|null=null) => {
    if (saving || !incoming.length) return;
    if (index!==null && incoming.length!==1) return setStatus(de ? "Zum Ersetzen ein Bild auswählen." : "Choose one replacement.");
    const next = [...files];
    next.splice(index ?? next.length,index===null ? 0 : 1,...incoming);
    if (next.length>5) return setStatus(de ? "Maximal fünf Bilder pro Training." : "Up to five images per activity.");
    for (const image of incoming) {
      const error = screenshotFileError(image);
      if (error) return setStatus(localizeOcrMessage(error));
    }
    changeFiles(next);
  };
  const changeFiles = (next:File[]) => {
    setBatch(null); setSame(false); setResolved({}); setFiles(next); setEffort("");
    cancelOcr();
    dispatchReview({ type: "new-session" });

    setTarget(""); setCorrecting(false);
    setDraft(null);
    setStepSource(null);
    setOcrState("idle");
    setOcrError("");
    setOcrPhase("");
    setOcrConfidence(null);
    setOcrRawText("");
    setOcrLanguages("");
    setOcrReport(null);
    setOcrImageDiagnostics(null);
    setOcrCopyStatus("");
    setPossibleDuplicate(null);
    setStatus("");
  };
  const analyze = async () => {
    if (!file) return;
    setAnalyzing(true);
    setTarget(""); setCorrecting(false);
    setDraft(null);
    setStepSource(null);
    setOcrReport(null);
    setOcrRawText("");
    setOcrConfidence(null);
    setOcrError("");
    setOcrState("loading");
    setOcrPhase(t("Loading OCR engine"));
    setOcrPercent(null);
    setStatus("");
    cancelOcr();
    dispatchReview({ type: "new-session" });
    const controller = new AbortController();
    ocrAbort.current = controller;
    try {
      const bundle = await analyzeFiles(files, (phase, progress, diagnostics) => {
        if (controller.signal.aborted) return;
        setOcrPhase(phase);
        setOcrState(/recogniz|layout|reading/i.test(phase) ? "recognizing" : "loading");
        if (diagnostics) setOcrImageDiagnostics(diagnostics);
        setStatus(phase + " · " + Math.round(progress * 100) + "%");
        setOcrPercent((previous) => monotonicPercent(previous, ocrProgressDisplay(phase, progress)));
      }, controller.signal);
      if (controller.signal.aborted) return;
      setBatch(bundle);
      const result = bundle.result;
      const parsedSteps = parseLocalizedNumber(result.draft.steps);
      const initialEstimate = estimateRunningSteps({
        type: result.draft.type, distanceKm: parseLocalizedNumber(result.draft.distance), pace: result.draft.pace,
        heightCm, measuredSteps: parsedSteps, cadence: parseLocalizedNumber(result.draft.cadence ?? ""),
        cadenceUnit: result.draft.cadenceUnit, movingDurationMinutes: parseLocalizedNumber(result.draft.movingDurationMinutes ?? ""), activities,
      });
      setStepSource(parsedSteps !== undefined ? "measured" : initialEstimate.steps !== null ? "estimated" : null);
      setDraft(result.draft);
      dispatchReview({ type: "new-session" });
      setOcrConfidence(result.confidence);
      setOcrRawText(result.rawText);
      setOcrLanguages(result.languages);
      setOcrReport(result.report);
      setOcrImageDiagnostics(result.diagnostics);
      const hasRequiredFields = Boolean(result.draft.date && result.draft.time && result.draft.duration
        && (!["Running", "Cycling", "Swimming"].includes(result.draft.type) || result.draft.distance));
      const complete = hasRequiredFields && result.draft.uncertain.length === 0
        && result.confidence >= 60 && result.rawText.trim().length > 0;
      setOcrState(complete ? "success" : "partial");
      setStatus("");
    } catch (error) {
      if (error instanceof OcrCancelledError || controller.signal.aborted) {
        if (ocrAbort.current === null || ocrAbort.current === controller) { setOcrState("idle"); setStatus(t("OCR was cancelled.")); }
        return;
      }
      setOcrError(localizeOcrMessage(error instanceof Error ? error.message : t("The OCR engine could not read this image.")));
      setOcrState("failed");
      setStatus("");
      setOcrRawText("");
      setOcrLanguages("");
      setOcrReport(null);
    } finally {
      if (ocrAbort.current === controller) ocrAbort.current = null;
      setAnalyzing(false);
    }
  };
  // Manual entry is typed by the user; only OCR-filled uncertain values need the extra confirmation.
  const expReviewFields = draft ? reviewFieldsNeedingConfirmation(draft.uncertain, ocrState === "manual") : [];
  const needsExpReview = expReviewFields.length > 0;
  const candidates = draft ? activities.filter(a => {
    const when = new Date(a.date);
    const local = new Date(when.getTime() - when.getTimezoneOffset()*60000).toISOString().slice(0,10);
    const km = parseLocalizedNumber(draft.distance);
    return a.source === "manual" && a.validationStatus === "unverified" && !a.demo && !a.xp
      && a.type === draft.type && local === draft.date
      && Math.abs(a.duration - (confirmedImportMetrics(draft).duration ?? Infinity)) <= 2
      && (km === undefined || (a.distance !== undefined && Math.abs(km - a.distance) <= 0.05));
  }) : [];
  const originOf = (key: keyof ImportDraft) => draft
    ? provenance(ocrReport?.draft, draft, key, key === "steps" && effectiveStepSource === "estimated")
    : "missing";
  const labels = de ? { recognized:"Automatisch erkannt", uncertain:"Unsicher erkannt", calculated:"Automatisch berechnet",
    manual:"Manuell ergänzt", corrected:"Manuell korrigiert", missing:"Nicht vorhanden" }
    : { recognized:"Detected", uncertain:"Uncertain", calculated:"Calculated", manual:"Added manually", corrected:"Corrected", missing:"Missing" };
  const lock = (key: keyof ImportDraft) => locked(originOf(key), correcting)
    ? { disabled:true, style:{ opacity:0.65, filter:"grayscale(1)" }, title:labels[originOf(key)] } : {};
  const reviewedValues: ReviewedValues | null = draft ? {
    type: draft.type, date: draft.date, time: draft.time, duration: draft.duration, distance: draft.distance,
    restingCalories: draft.restingCalories, target, durationSeconds: draft.durationSeconds,
    calories: draft.calories, activeCalories: draft.activeCalories ?? "", totalCalories: draft.totalCalories ?? "", steps: displayedSteps, stepSource: effectiveStepSource ?? "",
  } : null;
  const reviewConfirmed = reviewedValues !== null && isReviewConfirmed(review, reviewedValues);
  const reviewSatisfied = reviewedValues !== null && canSaveReviewedImport(review, reviewedValues, expReviewFields);
  const saveImport = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft || !file || saving || needsChoice) return;
    if (!reviewSatisfied) {
      setStatus(t("Confirm that you checked the highlighted values before saving."));
      return;
    }
    if (!userId) {
      setStatus(t("Sign in first to save a screenshot activity to your account."));
      return;
    }
    const dateTimeLocal = `${draft.date}T${draft.time}`;
    const dateTime = new Date(dateTimeLocal);
    if (Number.isNaN(dateTime.getTime()) || dateTimeTimeIsFuture(dateTime)) {
      setStatus(t("Please enter a valid activity date and time in the past."));
      return;
    }
    const metrics = confirmedImportMetrics(draft);
    const durationValue = metrics.duration;
    const distanceValue = metrics.distance;
    const stepsValue = effectiveStepSource === "measured" || effectiveStepSource === "manual"
      ? parseLocalizedNumber(draft.steps) : stepEstimate?.steps ?? parseLocalizedNumber(draft.steps);
    if (durationValue === undefined || durationValue <= 0 || ((draft.type === "Running" || draft.type === "Cycling" || draft.type === "Swimming") && (distanceValue === undefined || distanceValue <= 0))) {
      setStatus(t("Enter a valid duration and, for distance activities, a valid distance."));
      return;
    }
    if (candidates.length && target !== "new" && !candidates.some(a => a.id === target)) return;
    setSaving(true);
    try {
      const hashes = batch?.hashes ?? [];
      if (!batch) for (const image of files) hashes.push(await fingerprintScreenshot(image));
      const unique = [...new Set(hashes)].sort();
      const key = unique[0];
      const sourceKey = `screenshot:v2:${key}`;
      const activity: Activity = {
        ...(unique.length>1 ? {proofDigests:unique} : {proofDigest:key}),
        proofDetails: { selection:target === "new" ? "separate" : undefined, pace:draft.pace, heartRate:draft.heartRate, maxHeartRate:draft.maxHeartRate,
          speedKmh:draft.speedKmh, sourceApp:draft.sourceApp },
        targetId: candidates.find(a => a.id === target)?.id,
        reviewOrigin: Object.fromEntries(Object.keys(draft).filter(k => k !== "uncertain").map(k => [k, originOf(k as keyof ImportDraft)])),
        ...importRunDetails(draft, [...(batch?.lines ?? []), ...Object.entries(resolved).filter(([k])=>isDetail(k)).map(([k,v])=>k+" "+v)], k => originOf(k), effort),
        restingCalories: metrics.restingCalories,
        durationSeconds: draft.durationSeconds,
        id: uuidFromHex(key.slice(0, 32)),
        type: draft.type,
        date: dateTime.toISOString(),
        duration: durationValue,
        distance: distanceValue,
        distanceMeters: metrics.distanceMeters,
        calories: metrics.calories,
        activeCalories: metrics.activeCalories,
        steps: stepsValue,
        xp: 0,
        source: "screenshot",
        sourceKey,
        validationStatus: "user_confirmed",
        notes: fitNotes([draft.sourceApp !== "Unknown" ? "Screenshot source: " + draft.sourceApp : t("Screenshot import"), draft.pace ? "Pace " + draft.pace : "", draft.heartRate ? "Average heart rate " + draft.heartRate + " bpm" : "",
          stepsValue !== undefined ? effectiveStepSource === "measured" ? t("Steps source: measured") : effectiveStepSource === "estimated" ? "Steps source: estimated (" + (stepEstimate?.method ?? "pace") + (stepEstimate?.stepLengthMeters ? ", step length " + stepEstimate.stepLengthMeters + " m" : "") + ")" : t("Steps source: manually entered") : "",
          draft.maxHeartRate ? "Max HR "+draft.maxHeartRate+" bpm" : "", draft.notes],
          [...(batch?.lines ?? []), ...Object.entries(resolved).filter(([k])=>isDetail(k)).map(([k,v])=>k+" "+v)]),
      };
      if (await addActivity(activity)) {
        setStatus(t("Activity confirmed and sent securely. MYLVL has refreshed your progression."));
        setOcrState("idle");
        setFiles([]); setBatch(null); setSame(false); setResolved({});
        setTarget(""); setCorrecting(false); setDraft(null); setStepSource(null); setEffort("");
      }
    } catch { setStatus(de ? "Import fehlgeschlagen. Bitte erneut versuchen." : "Import failed. Please retry."); }
    finally { setSaving(false); }
  };
  const update = (key: keyof Omit<ImportDraft, "uncertain">, value: string) =>
    setDraft((current) => (current ? { ...current, ...(key === "duration" ? { durationSeconds:undefined } : {}), [key]: value } : current));
  const copyOcrDiagnostics = async () => {
    const userAgent = navigator.userAgent || "Unknown";
    const extendedNavigator = navigator as Navigator & { userAgentData?: { platform?: string; mobile?: boolean } };
    const platform = extendedNavigator.userAgentData?.platform
      ? `${extendedNavigator.userAgentData.platform}${extendedNavigator.userAgentData.mobile ? t(" (mobile)") : ""}`
      : navigator.platform || "Unknown";
    const estimatedStepText = effectiveStepSource === "estimated" && displayedSteps
      ? `${displayedSteps} (estimated; ${stepEstimate?.method ?? "distance/pace"})` : t("Not available");
    const report = [
      `MYLVL ${MYLVL_APP_VERSION} · commit ${__MYLVL_BUILD_COMMIT__}`,
      `Platform: ${platform}`,
      `User agent: ${userAgent}`,
      `Installed PWA: ${window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone))}`,
      `OCR initialization/execution: ${ocrState === "failed" ? `failed at ${ocrPhase || "unknown phase"}` : ocrState === "success" ? "complete" : ocrState === "partial" ? "complete; review required" : ocrState === "manual" ? "failed; manual entry selected" : ocrPhase || "not started"}`,
      `OCR languages: ${ocrLanguages || "not loaded"}`,
      `Image dimensions: source ${ocrImageDiagnostics ? `${ocrImageDiagnostics.sourceDimensions.width}x${ocrImageDiagnostics.sourceDimensions.height}` : "unavailable"}; processed ${ocrImageDiagnostics ? `${ocrImageDiagnostics.processedDimensions.width}x${ocrImageDiagnostics.processedDimensions.height}` : "unavailable"}`,
      `Preprocessing: ${ocrImageDiagnostics?.preprocessing || "not completed"}`,
      `High-resolution OCR tile dimensions: ${ocrImageDiagnostics?.ocrTileDimensions.length ? ocrImageDiagnostics.ocrTileDimensions.map(({ width, height }) => `${width}x${height}`).join(", ") : "not used"}`,
      `Extracted date: ${draft?.date || "missing / manual review required"}`,
      `Extracted distance: ${draft?.distance ? `${draft.distance} km` : "missing / manual review required"}`,
      `Measured steps: ${draft?.steps || "not detected"}`,
      `Estimated steps: ${estimatedStepText}`,
      `Warnings: ${ocrReport?.warnings.join(" | ") || "none"}`,
      `Error: ${ocrError || "none"}`,
      "Raw OCR text:", ocrRawText || "(no text returned)",
    ].join("\n");
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(report);
      else {
        const textarea = document.createElement("textarea");
        textarea.value = report;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand("copy");
        textarea.remove();
        if (!copied) throw new Error(t("Clipboard access was unavailable."));
      }
      setOcrCopyStatus(t("Diagnostics copied. The report contains no authentication tokens."));
    } catch {
      setOcrCopyStatus(t("Could not copy automatically. You can select and copy the diagnostics text below."));
    }
  };
  const removeImage = () => changeFiles([]);
  const saved = !file && status === t("Activity confirmed and sent securely. MYLVL has refreshed your progression.");
  const step = draft ? 3 : file ? 2 : saved ? 4 : 1;
  const uncertain = new Set(draft?.uncertain ?? []);
  const fieldClass = (field: string) => `field-label${uncertain.has(field) ? " is-uncertain" : ""}`;
  const missing = t("Missing");
  const previewFigures: Array<{ key: string; label: string; value: string; unit?: string }> = draft ? [
    { key: "distance", label: t("Distance"), value: draft.distance ? formatMeasure(parseLocalizedNumber(draft.distance) ?? Number.NaN, draft.distance) : missing, unit: draft.distance ? "km" : undefined },
    { key: "duration", label: t("Duration"), value: draft.duration || missing, unit: draft.duration ? "min" : undefined },
    { key: "pace", label: t("Average pace"), value: draft.pace || "—" },
    { key: "heartRate", label: t("Heart rate"), value: draft.heartRate || "—", unit: draft.heartRate ? "bpm" : undefined },
  ] : [];
  const steps: Array<{ label: string; icon: typeof ImagePlus }> = [
    { label: t("Screenshot"), icon: ImagePlus },
    { label: t("Recognize"), icon: ScanText },
    { label: t("Check & confirm"), icon: ListChecks },
  ];
  return (
    <>
      <CpSubHeader title={t("Screenshot import")} detail={<span>{t("We’ll help read the details. You’re always in control.")}</span>} back="/activities" backLabel={t("Back to activities")} />
      <ol className="cp-import-steps" aria-label={t("Import steps")}>
        {steps.map((item, index) => {
          const number = index + 1;
          const state = step > number ? "done" : step === number ? "current" : "next";
          return (
            <li key={item.label} className={`is-${state}`} aria-current={state === "current" ? "step" : undefined}>
              <span className="cp-import-step-icon">{state === "done" ? <Check size={16} /> : <item.icon size={16} />}</span>
              <span>{item.label}</span>
            </li>
          );
        })}
      </ol>
      <div className="import-layout cp-import">
        <div className="import-main">
          <section className="panel import-panel cp-import-card" aria-label={t("Screenshot import")}>
            {saved && (
              <div className="cp-import-done" role="status">
                <span className="cp-icon-tile"><PartyPopper size={22} /></span>
                <div>
                  <b>{t("Activity imported")}</b>
                  <span>{tSafe(status)}</span>
                </div>
                <Link to="/activities" className="secondary-button cp-import-done-link">{t("View activities")} <ChevronRight size={16} /></Link>
              </div>
            )}
            <p>{de ? "Je mehr relevante Trainingsdaten du bereitstellst, desto präziser kann Coach Peki dein Training beurteilen. Bei Screenshot-Daten können die Trainingsanpassungen weniger genau sein als bei einer direkten Geräteintegration." : "The more relevant training data you provide, the more precisely Coach Peki can assess your training. Adjustments based on screenshots may be less accurate than with a connected device."}</p>
            <strong>{files.length}/5</strong>
              <label
                className="upload-zone cp-upload-zone"
                onClick={event=>{if (event.target!==picker.current) replace.current=null;}} onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  select(Array.from(event.dataTransfer.files));
                }}
              >
                <input
                  type="file" multiple ref={picker} disabled={saving}
                  className="cp-file-input"
                  aria-label={t("Choose screenshot")}
                  accept="image/png,image/jpeg,image/webp"
                  onChange={event => {
                    select(Array.from(event.target.files ?? []),replace.current);
                    event.target.value = "";
                    replace.current = null;
                  }}
                />
                <div className="upload-circle">
                  <Upload size={22} />
                </div>
                <b>{file ? (de ? "Weitere Bilder hinzufügen" : "Add screenshots") : t("Drop a screenshot here")}</b>
                <span>
                  {t("or")} <i>{t("choose a file")}</i> {t("from your device")}
                </span>
                <small>{t("PNG, JPG, JPEG or WEBP · max. 15 MB")}</small>
              </label>
            {files.map((file,index) => (
              <div className="selected-file cp-selected-file" key={index}>
                <div className="preview-image"><Thumbnail image={file}/></div>
                <div className="file-info">
                  <b>{file.name}</b>
                  <button type="button" disabled={saving} className="secondary-button" onClick={()=>{replace.current=index; picker.current?.click();}}>{de ? "Ersetzen" : "Replace"}</button>
                  <span>
                    {formatLocaleNumber(file.size / 1024 / 1024, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MB · {t("Ready to review")}
                  </span>
                  {draft && index===0 && (
                    <div className={`analyzed-note${ocrState === "success" ? "" : " is-partial"}`}>
                      {ocrState === "success" ? <Check size={13} /> : <TriangleAlert size={13} />} {ocrState === "manual"
                        ? t("Manual entry mode — enter the activity details below.")
                        : ocrState === "success"
                          ? t("Extraction successful — review every field before confirming.")
                          : t("Partial extraction — review highlighted fields or enter missing values.")}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t("Remove image")}
                  disabled={saving} onClick={()=>changeFiles(files.filter((_,i)=>i!==index))}
                >
                  <X size={16} />
                </button>
              </div>
            ))}
            {file && !draft && (
              <button
                className="primary-button analyze-button"
                onClick={analyze}
                disabled={analyzing}
              >
                {analyzing ? (
                  <>
                    <span className="spinner" /> {ocrState === "recognizing" ? t("Recognizing screenshot…") : t("Loading OCR engine…")}
                  </>
                ) : (
                  <>
                    {ocrState === "failed" ? <RotateCcw size={16} /> : <ScanText size={16} />} {ocrState === "failed" ? t("Retry OCR") : t("Analyze screenshot")}
                  </>
                )}
              </button>
            )}
            {analyzing && (
              <div className="cp-ocr-progress">
                <div
                  className={ocrPercent === null ? "ocr-progress indeterminate" : "ocr-progress"}
                  role="progressbar"
                  aria-label={t("OCR progress")}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={ocrPercent ?? undefined}
                  aria-valuetext={ocrPercent === null ? tSafe(ocrPhase || t("Loading OCR engine")) : `${ocrPercent}%`}
                >
                  <span style={ocrPercent === null ? undefined : { width: `${ocrPercent}%` }} />
                </div>
                <div className="cp-ocr-progress-row">
                  <span className="ocr-phase" role="status">{ocrState === "recognizing" ? t("Recognizing screenshot…") : t("Loading OCR engine…")}</span>
                  <b>{ocrPercent !== null ? `${ocrPercent}%` : ""}</b>
                </div>
                <button className="secondary-button cancel-ocr" type="button" onClick={cancelOcr}>
                  <X size={16} /> {t("Cancel OCR")}
                </button>
              </div>
            )}
            {ocrState === "failed" && (
              <div className="ocr-failure cp-ocr-failure" role="alert">
                <TriangleAlert size={18} aria-hidden="true" />
                <div>
                  <b>{t("OCR failed.")}</b> {tSafe(ocrError || t("The screenshot could not be analyzed."))}
                </div>
                {file && !draft && (
                  <button className="secondary-button" type="button" onClick={() => {
                    setDraft({ type: "Other", date: "", time: "", duration: "", distance: "", pace: "", heartRate: "", calories: "", elevation: "", steps: "", sourceApp: "Unknown", notes: "", uncertain: ["type", "date", "time", "duration", "distance", "sourceApp"] });
                    setStepSource(null);
                    dispatchReview({ type: "new-session" });
                    setOcrState("manual");
                    setOcrError("");
                  }}>
                    <PencilLine size={16} /> {t("Enter details manually")}
                  </button>
                )}
              </div>
            )}
            {status && !saved && !analyzing && (
              <p className="inline-status" role="status">
                {tSafe(status)}
              </p>
            )}
            {draft && (
              <form className="import-form cp-import-form" onSubmit={saveImport}>
                {!!batch?.skipped.length && <p role="alert">{de ? "Keine verwertbaren Werte erkannt" : "No usable values recognized"} · {batch.skipped.join(", ")}</p>}
                {!!batch?.duplicates.length && <p>{de ? "Doppelte Bilder nur einmal berücksichtigt" : "Repeated images counted once"} · {batch.duplicates.join(", ")}</p>}
                {!!batch?.lines.length && <p>{batch.lines.join(" · ")}</p>}
                {!!batch?.conflicts.length && <div role="alert">
                  <b>{de ? "Abweichende Werte prüfen. Entferne Bilder anderer Trainings." : "Resolve conflicting values. Remove images from other sessions."}</b>
                  {batch.conflicts.map(({field,values})=><label key={field} className="field-label">
                    {conflictLabels[field]?.[de ? 0 : 1] ?? field}
                    <select required value={resolved[field] ?? ""} onChange={e=>{
                      const value=e.target.value;
                      setResolved(prev=>({...prev,[field]:value}));
                      dispatchReview({type:"revoke"});
                      if (isDetail(field)) return;
                      if (field==="steps") setStepSource("measured");
                      if (field==="duration" && value.endsWith(" s")) {
                        const seconds=parseInt(value,10);
                        setDraft({...draft,durationSeconds:seconds,duration:String(Math.round(seconds/60))});
                      } else update(field as keyof Omit<ImportDraft,"uncertain">,value);
                    }}>
                      <option disabled value="">{de ? "Wert wählen" : "Choose value"}</option>
                      {values.map(v=><option key={v} value={v}>{conflictValue(field,v)}</option>)}
                    </select>
                  </label>)}
                </div>}
                {files.length>1 && <label><input type="checkbox" checked={same} onChange={e=>setSame(e.target.checked)} /> {de ? "Alle Bilder gehören zu einem einzigen Training." : "All images belong to one session."}</label>}
                <p role="note">{de ? "Das Bild bleibt auf deinem Gerät. Nach Bestätigung werden plausible Trainings automatisch gebucht. Ähnliche Einträge erfordern eine Auswahl." : "The image stays on this device. Eligible sessions earn EXP on confirmation. Similar entries require a choice."}</p>
                {ocrReport && <button type="button" className="secondary-button" onClick={() => setCorrecting(!correcting)}>
                  {correcting ? (de ? "Korrektur beenden" : "Finish correction") : (de ? "Erkennung korrigieren" : "Correct detected values")}
                </button>}
                {candidates.length > 0 && <label className="field-label">
                  {de ? "Welches Training belegt der Screenshot?" : "Which session does this screenshot verify?"}
                  <select required value={target} onChange={e => setTarget(e.target.value)}>
                    <option value="">{de ? "Bitte auswählen" : "Choose a session"}</option>
                    {candidates.map(a => <option key={a.id} value={a.id}>{tSafe(a.type)} · {new Date(a.date).toLocaleString()} · {a.duration} min {a.distance ? "· "+a.distance+" km" : ""}</option>)}
                    <option value="new">{de ? "Separates Training · vorerst ohne EXP" : "Separate session · no EXP for now"}</option>
                  </select>
                </label>}
                {ocrState !== "manual" && (
                  <div className="cp-import-preview" aria-label={t("Recognized values")}>
                    <div className="cp-import-preview-head">
                      <span className="cp-icon-tile">{activityIcon(draft.type, 20)}</span>
                      <div>
                        <b>{t(draft.type as TranslationKey)}</b>
                        <small>{draft.date ? `${formatLocaleDate(`${draft.date}T12:00:00`)}${draft.time ? ` · ${draft.time}` : ""}` : t("Date missing")}{draft.sourceApp && draft.sourceApp !== "Unknown" ? ` · ${draft.sourceApp}` : ""}</small>
                      </div>
                      {ocrConfidence !== null && <span className={`cp-pill${ocrConfidence >= 60 ? "" : " is-coral"}`}>{tFormat("OCR {percent}%", { percent: Math.round(ocrConfidence) })}</span>}
                    </div>
                    <dl className="cp-import-figures">
                      {previewFigures.map((figure) => (
                        <div key={figure.key} className={uncertain.has(figure.key) ? "is-uncertain" : undefined}>
                          <dt>{figure.label}</dt>
                          <dd>{figure.value}{figure.unit ? <small> {figure.unit}</small> : null}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
                {draft.uncertain.length > 0 && <p className="ocr-warning cp-import-warning"><TriangleAlert size={15} aria-hidden="true" /> {tFormat("Review warnings: {warnings}", { warnings: draft.uncertain.map((field) => tSafe(fieldLabels[field] ?? field)).join(", ") })}</p>}
                {possibleDuplicate && <p className="ocr-warning cp-import-warning" role="alert"><Copy size={15} aria-hidden="true" /> {tFormat("Similar saved activity: {type}, {distance} km, {date}. Duplicate import is blocked.", { type: tSafe(possibleDuplicate.type), distance: possibleDuplicate.distance === undefined ? "?" : formatMeasure(possibleDuplicate.distance), date: formatLocaleDate(possibleDuplicate.date) })}</p>}
                <div className="form-heading">
                  <div>
                    <b>{ocrState === "manual" ? t("Enter the details") : t("Correct if needed")}</b>
                    {ocrConfidence !== null && <span>{tFormat("Local OCR confidence: {percent}% · Screenshot stays on this device.", { percent: Math.round(ocrConfidence) })}</span>}
                  </div>
                  <span className="xp-preview">{t("Server calculates XP")}</span>
                </div>
                <div className="form-grid">
                  <label className={fieldClass("type")}>
                    {t("Activity")}
                    <small>{labels[originOf("type")]}</small>
                    <select
                      {...lock("type")} value={draft.type}
                      onChange={(e) => update("type", e.target.value as ActivityType)}
                    >
                      {activityTypes.map((type) => (
                        <option key={type} value={type}>{t(type as TranslationKey)}</option>
                      ))}
                    </select>
                  </label>
                  <label className={fieldClass("date")}>
                    {t("Date")}
                    <small>{labels[originOf("date")]}</small>
                    <input
                      type="date"
                      required
                      {...lock("date")} value={draft.date}
                      onChange={(e) => update("date", e.target.value)}
                    />
                  </label>
                  <label className={fieldClass("time")}>
                    {t("Start time")}
                    <small>{labels[originOf("time")]}</small>
                    <input type="time" required {...lock("time")} value={draft.time} onChange={(e) => update("time", e.target.value)} />
                  </label>
                  <label className={fieldClass("duration")}>
                    {t("Duration (min)")}
                    <small>{labels[originOf("duration")]}{draft.durationSeconds ? " · "+Math.floor(draft.durationSeconds/60)+":"+String(draft.durationSeconds%60).padStart(2,"0") : ""}</small>
                    <input
                      type="number"
                      min="1" step="any"
                      required
                      {...lock("duration")} value={draft.duration}
                      onChange={(e) => update("duration", e.target.value)}
                    />
                  </label>
                  <label className={fieldClass("distance")}>
                    {t("Distance (km)")}
                    <small>{labels[originOf("distance")]}</small>
                    <input
                      type="text"
                      inputMode="decimal"
                      required={draft.type === "Running" || draft.type === "Cycling" || draft.type === "Swimming"}
                      {...lock("distance")} value={draft.distance}
                      onChange={(e) => update("distance", e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    {t("Active calories (kcal)")}
                    <small>{labels[originOf("activeCalories")]}</small>
                    <input type="text" inputMode="decimal"
                      {...lock("activeCalories")} value={draft.activeCalories ?? (draft.caloriesBasis === "active" ? draft.calories : "")}
                      onChange={(e) => update("activeCalories", e.target.value)} />
                  </label>
                  <label className="field-label">
                    {de ? "Ruhekalorien (kcal)" : "Resting calories (kcal)"}
                    <small>{labels[originOf("restingCalories")]}</small>
                    <input type="number" min="0" {...lock("restingCalories")} value={draft.restingCalories ?? ""} onChange={e => update("restingCalories",e.target.value)} />
                  </label>
                  <label className="field-label">
                    {t("Total calories (kcal)")}
                    <small>{labels[originOf("totalCalories")]}</small>
                    <input type="text" inputMode="decimal"
                      {...lock("totalCalories")} value={draft.totalCalories ?? (draft.caloriesBasis === "total" ? draft.calories : "")}
                      onChange={(e) => update("totalCalories", e.target.value)} />
                  </label>
                  <label className="field-label">
                    {effectiveStepSource === "measured" ? t("Measured steps") : effectiveStepSource === "estimated" ? t("Estimated steps") : t("Steps")}
                    <small>{labels[originOf("steps")]}</small>
                    <input
                      type="number"
                      min="0"
                      {...lock("steps")} value={displayedSteps}
                      onChange={(e) => {
                        update("steps", e.target.value);
                        if (effectiveStepSource === "estimated") setStepSource("manual");
                      }}
                    />
                    {effectiveStepSource === "estimated" && <small>{tFormat("Estimated steps are informational only and add no EXP. Method: {method}{length}", { method: tSafe(stepEstimate?.method === "cadence" ? t("cadence × moving time") : stepEstimate?.method === "personalized" ? t("your verified runs") : t("distance ÷ estimated step length")), length: stepEstimate?.stepLengthMeters ? ` · ${formatLocaleNumber(stepEstimate.stepLengthMeters, { maximumFractionDigits: 2 })} m per step` : "" })}</small>}
                    {effectiveStepSource === "manual" && <small>{t("Entered or adjusted manually; running steps add no walking EXP.")}</small>}
                  </label>
                  <label className={fieldClass("pace")}>
                    {t("Average pace")}
                    <small>{labels[originOf("pace")]}</small>
                    <input {...lock("pace")} value={draft.pace} onChange={(e) => update("pace", e.target.value)} placeholder={t("6:30 min/km")} />
                  </label>
                  <label className={fieldClass("heartRate")}>
                    {t("Average heart rate (bpm)")}
                    <small>{labels[originOf("heartRate")]}</small>
                    <input type="number" min="30" max="240" {...lock("heartRate")} value={draft.heartRate} onChange={(e) => update("heartRate", e.target.value)} />
                  </label>
                  {(["speedKmh", "maxHeartRate"] as const).map(key => (
                    <label className={fieldClass(key)} key={key}>
                      {key === "speedKmh" ? (de ? "Geschwindigkeit (km/h)" : "Speed (km/h)") : (de ? "Maximalpuls" : "Maximum heart rate")}
                      <small>{labels[originOf(key)]}</small>
                      <input inputMode="decimal" {...lock(key)} value={draft[key] ?? ""} onChange={e => update(key,e.target.value)} />
                    </label>
                  ))}
                  {draft.type === "Running" && <EffortField value={effort} onChange={setEffort} />}
                  <label className={fieldClass("sourceApp")}>
                    {t("Screenshot app")}
                    <small>{labels[originOf("sourceApp")]}</small>
                    <select {...lock("sourceApp")} value={draft.sourceApp} onChange={(e) => update("sourceApp", e.target.value)}>
                      {["Unknown", "Garmin", "Strava", "Runna", t("Apple Fitness / Health"), "Other"].map((source) => <option key={source}>{source}</option>)}
                    </select>
                  </label>
                  <label className="field-label full-field">
                    {t("Notes")}
                    <input
                      value={draft.notes}
                      onChange={(e) => update("notes", e.target.value)}
                      placeholder={t("Anything you’d like to remember")}
                    />
                  </label>
                </div>
                {needsExpReview && (
                  <label className="review-confirmation">
                    <input type="checkbox" name="review-confirmation" checked={reviewConfirmed}
                      onChange={(e) => dispatchReview(e.target.checked && reviewedValues ? { type: "confirm", values: reviewedValues } : { type: "revoke" })} />
                    {tFormat("I checked these uncertain values against the screenshot: {fields}", { fields: expReviewFields.map((field) => tSafe(fieldLabels[field] ?? field)).join(", ") })}
                  </label>
                )}
                <div className="cp-import-actions">
                  <button className="primary-button confirm-import" type="submit" disabled={saving || needsChoice || !userId || !reviewSatisfied || (candidates.length > 0 && target !== "new" && !candidates.some(a => a.id === target))}>
                    <Check size={16} /> {userId ? t("Confirm activity") : t("Sign in to confirm activity")}
                  </button>
                  <button className="secondary-button" type="button" disabled={saving} onClick={removeImage}>
                    <X size={16} /> {t("Cancel import")}
                  </button>
                </div>
              </form>
            )}
            {file && (
              <details className="ocr-diagnostics">
                <summary>{tFormat("Mobile OCR diagnostics · {status}", { status: tSafe(ocrState === "failed" ? "failed" : ocrReport?.languageEstimate ?? t("not analyzed")) })}</summary>
                <div className="ocr-diagnostics-content">
                  <p><b>{t("App version / commit:")}</b> {MYLVL_APP_VERSION} / {__MYLVL_BUILD_COMMIT__}</p>
                  <p><b>{t("Browser / platform:")}</b> {(navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || t("Unknown")}</p>
                  <p><b>{t("User agent:")}</b> {navigator.userAgent || "Unavailable"}</p>
                  <p><b>{t("Installed PWA:")}</b> {window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone)) ? t("Yes") : t("No")}</p>
                  <p><b>{t("OCR initialization / status:")}</b> {ocrState === "failed" ? tFormat("failed · {phase}", { phase: ocrPhase ? ocrPhaseLabel(ocrPhase) : t("unknown phase") }) : ocrLanguages ? t("Text recognition ready") : ocrPhase ? ocrPhaseLabel(ocrPhase) : t("not started")}</p>
                  <p><b>{t("OCR languages:")}</b> {ocrLanguages || t("English (eng) + German (deu), not loaded yet")}</p>
                  <p><b>{t("Image dimensions:")}</b> {t("source")} {ocrImageDiagnostics ? `${ocrImageDiagnostics.sourceDimensions.width} × ${ocrImageDiagnostics.sourceDimensions.height}` : t("not decoded")}; {t("processed")} {ocrImageDiagnostics ? `${ocrImageDiagnostics.processedDimensions.width} × ${ocrImageDiagnostics.processedDimensions.height}` : t("not prepared")}</p>
                  <p><b>{t("Preprocessing:")}</b> {ocrImageDiagnostics?.preprocessing || t("not completed")}</p>
                  <p><b>{t("High-resolution OCR regions:")}</b> {ocrImageDiagnostics?.ocrTileDimensions.length ? ocrImageDiagnostics.ocrTileDimensions.map(({ width, height }) => `${width} × ${height}`).join(", ") : t("not used")}</p>
                  <ul className="ocr-confidence-list">
                    {([
                      [t("Date"), draft?.date || t("Missing; manual review required")],
                      [t("Distance"), draft?.distance ? `${formatMeasure(Number(draft.distance), draft.distance)} km` : t("Missing; manual review required")],
                      [effectiveStepSource === "measured" ? t("Measured steps") : effectiveStepSource === "estimated" ? t("Estimated steps") : t("Steps"), displayedSteps || t("Unavailable")],
                    ] as const).map(([label, value]) => <li key={label}><span>{label}</span><span>{value}</span></li>)}
                  </ul>
                  {ocrReport?.warnings.length ? <><b>{t("Warnings")}</b><ul>{ocrReport.warnings.map((warning) => <li key={warning}>{localizeOcrMessage(warning)}</li>)}</ul></> : null}
                  {effectiveStepSource === "estimated" && ocrReport?.draft.uncertain.includes("distance") && <p className="ocr-warning">{t("Estimated steps use an uncertain distance; review the distance and estimate.")}</p>}
                  {ocrError && <p role="alert"><b>{t("OCR error:")}</b> {tSafe(ocrError)}</p>}
                  <b>{t("Raw recognized text")}</b>
                  <pre>{ocrRawText || t("No text recognized yet.")}</pre>
                  <button className="secondary-button diagnostics-copy" type="button" onClick={() => void copyOcrDiagnostics()}><Copy size={15} /> {t("Copy diagnostics")}</button>
                  {ocrCopyStatus && <p role="status">{tSafe(ocrCopyStatus)}</p>}
                </div>
              </details>
            )}
          </section>
          <div className="privacy-note">
            <Shield size={16} />
            <span>
              <b>{t("Your data stays yours.")}</b> {t("Screenshots are only used to identify your activity details.")}
            </span>
          </div>
        </div>
        <aside className="import-side">
          <section className="panel providers-card cp-providers" aria-labelledby="import-providers-title">
            <div className="cp-providers-head">
              <h3 id="import-providers-title">{t("Connected apps")}</h3>
              {/* Phase 9.5g (I3): the browser limitation is one tap away instead of a paragraph. */}
              <CpInfo label={t("Why only Garmin for now?")}>{t("Browser apps can’t read HealthKit or Health Connect directly. A native companion can bridge that gap later.")}</CpInfo>
            </div>
            <Link to="/settings#garmin" className="provider-row is-available">
              <span className="cp-icon-tile"><Watch size={18} /></span>
              <span>
                <b>{t("Garmin Connect")} <span className="cp-pill">{t("Available")}</span></b>
                <small>{t("Personal connection · sync and import in Settings")}</small>
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
            {/* Phase 9.5h (I3): planned integrations share one compact row; no action, no connection state. */}
            <div className="provider-row cp-providers-soon" role="group" aria-labelledby="import-providers-soon">
              <span className="cp-icon-tile is-indigo"><Link2 size={18} aria-hidden="true" /></span>
              <span>
                <b id="import-providers-soon">{t("More apps")}</b>
                <ul className="cp-soon-list">
                  {[t("Apple Health"), "Strava"].map((name) => (
                    <li key={name} data-testid="provider-soon">{name} <span className="soon-pill">{t("Coming soon")}</span></li>
                  ))}
                </ul>
              </span>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
