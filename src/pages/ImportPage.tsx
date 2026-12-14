import { Check, Copy, ImagePlus, Shield, Sparkles, Upload, X } from "lucide-react";
import { type FormEvent, useEffect, useReducer, useRef, useState } from "react";
import type { Activity, ActivityType } from "../../shared/domain/activity/activity.ts";
import { estimateRunningSteps } from "../../shared/domain/activity/stepEstimation.ts";
import { CpSubHeader } from "../components/cp/ui";
import { activityTypes } from "../features/activities/activityXp";
import { canSaveReviewedImport, importReviewReducer, initialImportReviewState, isReviewConfirmed, type ReviewedValues, reviewFieldsNeedingConfirmation } from "../features/import/importReview";
import { monotonicPercent, ocrProgressDisplay } from "../features/import/ocrProgress";
import { findPossibleScreenshotDuplicate, fingerprintScreenshot, OcrCancelledError, parseLocalizedNumber, recognizeScreenshot, type ScreenshotDraft, screenshotFileError, type ScreenshotOcrDiagnostics, type ScreenshotParseReport } from "../features/import/screenshotOcr";
import { formatLocaleDate, formatLocaleNumber, formatMeasure, localizeOcrMessage, t, tFormat, type TranslationKey, tSafe } from "../i18n/i18n";

type ImportDraft = ScreenshotDraft;
type OcrWorkflowStatus = "idle" | "loading" | "recognizing" | "success" | "partial" | "failed" | "manual";
const fieldLabels: Record<string, string> = {
  type: "activity type", date: "activity date", time: "start time", duration: "duration", distance: "distance", sourceApp: "source app",
  pace: "average pace", heartRate: "average heart rate",
};
const MYLVL_APP_VERSION = "0.1.0";
function dateTimeTimeIsFuture(value: Date) { return value.getTime() > Date.now(); }
function uuidFromHex(hex: string) {
  const raw = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  return raw;
}
function validateAndPick(file: File | undefined, pick: (file?: File) => void, setStatus: (value: string) => void) {
  if (!file) return;
  const validationError = screenshotFileError(file);
  if (validationError) {
    setStatus(localizeOcrMessage(validationError));
    return;
  }
  pick(file);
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
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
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
  const pickFile = (picked?: File) => {
    if (!picked) return;
    cancelOcr();
    dispatchReview({ type: "new-session" });
    setFile(picked);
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
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(picked));
  };
  const analyze = async () => {
    if (!file) return;
    setAnalyzing(true);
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
      const result = await recognizeScreenshot(file, (phase, progress, diagnostics) => {
        if (controller.signal.aborted) return;
        setOcrPhase(phase);
        setOcrState(/recogniz|layout|reading/i.test(phase) ? "recognizing" : "loading");
        if (diagnostics) setOcrImageDiagnostics(diagnostics);
        setStatus(phase + " · " + Math.round(progress * 100) + "%");
        setOcrPercent((previous) => monotonicPercent(previous, ocrProgressDisplay(phase, progress)));
      }, { signal: controller.signal });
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
  const reviewedValues: ReviewedValues | null = draft ? {
    type: draft.type, date: draft.date, time: draft.time, duration: draft.duration, distance: draft.distance,
    calories: draft.calories, steps: displayedSteps, stepSource: effectiveStepSource ?? "",
  } : null;
  const reviewConfirmed = reviewedValues !== null && isReviewConfirmed(review, reviewedValues);
  const reviewSatisfied = reviewedValues !== null && canSaveReviewedImport(review, reviewedValues, expReviewFields);
  const saveImport = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft || !file) return;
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
    const durationValue = parseLocalizedNumber(draft.duration);
    const distanceValue = parseLocalizedNumber(draft.distance);
    const calorieValue = parseLocalizedNumber(draft.calories);
    const stepsValue = effectiveStepSource === "measured" || effectiveStepSource === "manual"
      ? parseLocalizedNumber(draft.steps) : stepEstimate?.steps ?? parseLocalizedNumber(draft.steps);
    if (durationValue === undefined || durationValue <= 0 || ((draft.type === "Running" || draft.type === "Cycling" || draft.type === "Swimming") && (distanceValue === undefined || distanceValue <= 0))) {
      setStatus(t("Enter a valid duration and, for distance activities, a valid distance."));
      return;
    }
    const duplicate = possibleDuplicate ?? findPossibleScreenshotDuplicate(activities, draft, dateTime);
    if (duplicate) {
      setPossibleDuplicate(duplicate);
      setStatus(t("This looks very similar to an activity already saved. Check your Activities page before importing it again."));
      return;
    }
    const canonical = [draft.type.toLowerCase(), dateTime.toISOString(), durationValue, distanceValue?.toFixed(3) ?? ""].join("|");
    const key = await fingerprintScreenshot(file, userId, canonical);
    const sourceKey = `screenshot:${key}`;
    const activity: Activity = {
      id: uuidFromHex(key.slice(0, 32)),
      type: draft.type,
      date: dateTime.toISOString(),
      duration: durationValue,
      distance: distanceValue,
      calories: calorieValue,
      steps: stepsValue,
      xp: 0,
      source: "screenshot",
      sourceKey,
      validationStatus: "user_confirmed",
      notes: [draft.sourceApp !== "Unknown" ? "Screenshot source: " + draft.sourceApp : t("Screenshot import"), draft.pace ? "Pace " + draft.pace : "", draft.heartRate ? "Average heart rate " + draft.heartRate + " bpm" : "",
        stepsValue !== undefined ? effectiveStepSource === "measured" ? t("Steps source: measured") : effectiveStepSource === "estimated" ? "Steps source: estimated (" + (stepEstimate?.method ?? "pace") + (stepEstimate?.stepLengthMeters ? ", step length " + stepEstimate.stepLengthMeters + " m" : "") + ")" : t("Steps source: manually entered") : "",
        draft.notes].filter(Boolean).join(" · ").slice(0, 500),
    };
    if (await addActivity(activity)) {
      setStatus(t("Activity confirmed and sent securely. MYLVL has refreshed your progression."));
      setOcrState("idle");
      setFile(null);
      setDraft(null);
      setStepSource(null);
      URL.revokeObjectURL(preview);
      setPreview("");
    }
  };
  const update = (key: keyof Omit<ImportDraft, "uncertain">, value: string) =>
    setDraft((current) => (current ? { ...current, [key]: value } : current));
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
  return (
    <>
      <CpSubHeader title={t("Screenshot import")} eyebrow={t("BRING IT ALL TOGETHER")} detail={<><b>{t("Your effort, imported.")}</b> <span>{t("Connect a fitness app or bring in a screenshot.")}</span></>} back="/activities" backLabel={t("Back to activities")} />
      <div className="import-layout">
        <div className="import-main">
          <section className="panel import-panel">
            <div className="import-panel-heading">
              <div>
                <div className="eyebrow">{t("SCREENSHOT IMPORT")}</div>
                <h2>{t("From screenshot to XP.")}</h2>
                <p>{t("We’ll help read the details. You’re always in control.")}</p>
              </div>
              <div className="upload-ornament">
                <ImagePlus size={22} />
              </div>
            </div>
            {!file ? (
              <label
                className="upload-zone"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  validateAndPick(event.dataTransfer.files[0], pickFile, setStatus);
                }}
              >
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) => validateAndPick(event.target.files?.[0], pickFile, setStatus)}
                />
                <div className="upload-circle">
                  <Upload size={19} />
                </div>
                <b>{t("Drop a screenshot here")}</b>
                <span>
                  {t("or")} <i>{t("choose a file")}</i> {t("from your device")}
                </span>
                <small>{t("PNG, JPG, JPEG or WEBP · max. 15 MB")}</small>
              </label>
            ) : (
              <div className="selected-file">
                <div className="preview-image">
                  {preview && (
                    <img src={preview} alt={t("Uploaded activity screenshot")} />
                  )}
                </div>
                <div className="file-info">
                  <b>{file.name}</b>
                  <span>
                    {formatLocaleNumber(file.size / 1024 / 1024, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MB · {t("Ready to review")}
                  </span>
                  {draft && (
                    <div className="analyzed-note">
                      <Check size={13} /> {ocrState === "manual"
                        ? t("Manual entry mode — enter the activity details below.")
                        : ocrState === "success"
                          ? t("Extraction successful — review every field before confirming.")
                          : t("Partial extraction — review highlighted fields or enter missing values.")}
                    </div>
                  )}
                </div>
                <button
                  className="icon-button"
                  aria-label={t("Remove image")}
                  onClick={() => {
                    cancelOcr();
                    setFile(null);
                    setDraft(null);
                    setOcrState("idle");
                    setOcrError("");
                    setOcrPhase("");
                    setOcrConfidence(null);
                    setOcrRawText("");
                    setOcrLanguages("");
                    setOcrReport(null);
                    setOcrImageDiagnostics(null);
                    setOcrCopyStatus("");
                    URL.revokeObjectURL(preview);
                    setPreview("");
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            )}
            {file && !draft && (
              <button
                className="primary-button analyze-button"
                onClick={analyze}
                disabled={analyzing}
              >
                {analyzing ? (
                  <>
                    <span className="spinner" /> {ocrPhase || t("Loading OCR engine")}…{ocrPercent !== null ? ` ${ocrPercent}%` : ""}
                  </>
                ) : (
                  <>
                    <Sparkles size={16} /> {ocrState === "failed" ? t("Retry OCR") : t("Analyze screenshot")}
                  </>
                )}
              </button>
            )}
            {analyzing && (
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
            )}
            {analyzing && (
              <button className="secondary-button cancel-ocr" type="button" onClick={cancelOcr}>
                <X size={16} /> {t("Cancel OCR")}
              </button>
            )}
            {ocrState === "failed" && (
              <div className="ocr-failure" role="alert">
                <b>{t("OCR failed.")}</b> {tSafe(ocrError || t("The screenshot could not be analyzed."))}
                {file && !draft && (
                  <button className="secondary-button" type="button" onClick={() => {
                    setDraft({ type: "Other", date: "", time: "", duration: "", distance: "", pace: "", heartRate: "", calories: "", elevation: "", steps: "", sourceApp: "Unknown", notes: "", uncertain: ["type", "date", "time", "duration", "distance", "sourceApp"] });
                    setStepSource(null);
                    dispatchReview({ type: "new-session" });
                    setOcrState("manual");
                    setOcrError("");
                  }}>
                    {t("Enter details manually")}
                  </button>
                )}
              </div>
            )}
            {ocrState === "loading" && <p className="ocr-phase" role="status">{t("Loading OCR engine…")}</p>}
            {ocrState === "recognizing" && <p className="ocr-phase" role="status">{t("Recognizing screenshot…")}</p>}
            {ocrState === "partial" && <p className="ocr-partial" role="status">{t("Partial extraction — review the fields below. Missing values have not been filled in.")}</p>}
            {ocrState === "success" && <p className="ocr-success" role="status">{t("Extraction successful. Review every field before confirming.")}</p>}
            {file && (
              <details className="ocr-diagnostics">
                <summary>{tFormat("Mobile OCR diagnostics · {status}", { status: tSafe(ocrState === "failed" ? "failed" : ocrReport?.languageEstimate ?? t("not analyzed")) })}</summary>
                <div className="ocr-diagnostics-content">
                  <p><b>{t("App version / commit:")}</b> {MYLVL_APP_VERSION} / {__MYLVL_BUILD_COMMIT__}</p>
                  <p><b>{t("Browser / platform:")}</b> {(navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || t("Unknown")}</p>
                  <p><b>{t("User agent:")}</b> {navigator.userAgent || "Unavailable"}</p>
                  <p><b>{t("Installed PWA:")}</b> {window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone)) ? t("Yes") : t("No")}</p>
                  <p><b>{t("OCR initialization / status:")}</b> {ocrState === "failed" ? tFormat("failed · {phase}", { phase: tSafe(ocrPhase || t("unknown phase")) }) : ocrLanguages ? t("worker ready") : tSafe(ocrPhase || t("not started"))}</p>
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
            {status && (
              <p
                className={`inline-status${status.startsWith(tSafe("Activity confirmed and sent securely. MYLVL has refreshed your progression.")) ? " success" : ""}`}
              >
                {tSafe(status)}
              </p>
            )}
            {draft && (
              <form className="import-form" onSubmit={saveImport}>
                <div className="form-heading">
                  <div>
                    <b>{t("Review the details")}</b>
                    <span>{t("Make any edits before confirming.")}</span>
                  </div>
                  <span className="xp-preview">{t("Server calculates XP")}</span>
                </div>
                {draft.uncertain.length > 0 && <p className="ocr-warning">{tFormat("Review warnings: {warnings}", { warnings: draft.uncertain.map((field) => tSafe(fieldLabels[field] ?? field)).join(", ") })}</p>}
                {ocrConfidence !== null && <p className="ocr-confidence">{tFormat("Local OCR confidence: {percent}% · Screenshot stays on this device.", { percent: Math.round(ocrConfidence) })}</p>}
                {possibleDuplicate && <p className="ocr-warning">{tFormat("Similar saved activity: {type}, {distance} km, {date}. Duplicate import is blocked.", { type: tSafe(possibleDuplicate.type), distance: possibleDuplicate.distance === undefined ? "?" : formatMeasure(possibleDuplicate.distance), date: formatLocaleDate(possibleDuplicate.date) })}</p>}
                <div className="form-grid">
                  <label className="field-label">
                    {t("Activity")}
                    <select
                      value={draft.type}
                      onChange={(e) => update("type", e.target.value as ActivityType)}
                    >
                      {activityTypes.map((type) => (
                        <option key={type} value={type}>{t(type as TranslationKey)}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field-label">
                    {t("Date")}
                    <input
                      type="date"
                      required
                      value={draft.date}
                      onChange={(e) => update("date", e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    {t("Start time")}
                    <input type="time" required value={draft.time} onChange={(e) => update("time", e.target.value)} />
                  </label>
                  <label className="field-label">
                    {t("Duration (min)")}
                    <input
                      type="number"
                      min="1"
                      required
                      value={draft.duration}
                      onChange={(e) => update("duration", e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    {t("Distance (km)")}
                    <input
                      type="text"
                      inputMode="decimal"
                      required={draft.type === "Running" || draft.type === "Cycling" || draft.type === "Swimming"}
                      value={draft.distance}
                      onChange={(e) => update("distance", e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    {t("Calories")}
                    <input
                      type="text"
                      inputMode="decimal"
                      min="0"
                      value={draft.calories}
                      onChange={(e) => update("calories", e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    {effectiveStepSource === "measured" ? t("Measured steps") : effectiveStepSource === "estimated" ? t("Estimated steps") : "Steps"}
                    <input
                      type="number"
                      min="0"
                      value={displayedSteps}
                      onChange={(e) => {
                        update("steps", e.target.value);
                        if (effectiveStepSource === "estimated") setStepSource("manual");
                      }}
                    />
                    {effectiveStepSource === "estimated" && <small>{tFormat("Estimated steps are informational only and add no EXP. Method: {method}{length}", { method: tSafe(stepEstimate?.method === "cadence" ? t("cadence × moving time") : stepEstimate?.method === "personalized" ? t("your verified runs") : t("distance ÷ estimated step length")), length: stepEstimate?.stepLengthMeters ? ` · ${formatLocaleNumber(stepEstimate.stepLengthMeters, { maximumFractionDigits: 2 })} m per step` : "" })}</small>}
                    {effectiveStepSource === "manual" && <small>{t("Entered or adjusted manually; running steps add no walking EXP.")}</small>}
                  </label>
                  <label className="field-label">
                    {t("Average pace")}
                    <input value={draft.pace} onChange={(e) => update("pace", e.target.value)} placeholder={t("6:30 min/km")} />
                  </label>
                  <label className="field-label">
                    {t("Average heart rate (bpm)")}
                    <input type="number" min="30" max="240" value={draft.heartRate} onChange={(e) => update("heartRate", e.target.value)} />
                  </label>
                  <label className="field-label">
                    {t("Screenshot app")}
                    <select value={draft.sourceApp} onChange={(e) => update("sourceApp", e.target.value)}>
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
                <button className="primary-button confirm-import" type="submit" disabled={!userId || !reviewSatisfied}>
                  <Check size={16} /> {userId ? t("Confirm activity") : t("Sign in to confirm activity")}
                </button>
              </form>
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
          <section className="panel providers-card">
            <div className="eyebrow">{t("CONNECTED APPS")}</div>
            <h3>{t("Your fitness toolkit")}</h3>
            <p>
              {t("Direct connections are on the roadmap. They’re not active yet.")}
            </p>
            {[
              {
                name: t("Apple Health"),
                mark: "♥",
                sub: t("iOS native bridge · planned"),
              },
              { name: "Strava", mark: "⌁", sub: "Activity sync · planned" },
              {
                name: t("Garmin Connect"),
                mark: "◌",
                sub: t("Health API · planned"),
              },
            ].map((provider) => (
              <div className="provider-row" key={provider.name}>
                <span className="provider-mark">{provider.mark}</span>
                <span>
                  <b>{provider.name}</b>
                  <small>{provider.sub}</small>
                </span>
                <span className="soon-pill">{t("COMING SOON")}</span>
              </div>
            ))}
          </section>
          <section className="import-tip">
            <Sparkles size={16} />
            <p>
              <b>{t("Good to know")}</b>
              <br />
              {t("Browser apps can’t read HealthKit or Health Connect directly. A native companion can bridge that gap later.")}
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
