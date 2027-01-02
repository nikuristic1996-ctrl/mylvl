import { Check, Hand, Video, X, Zap } from "lucide-react";
import { type FormEvent, type ReactNode, Suspense, useState } from "react";
import type { Activity, ActivityType } from "../../shared/domain/activity/activity.ts";
import { manualRunDetails } from "../features/import/importRunDetails.ts";
import { activityIcon } from "../features/activities/activityFormat";
import { activityTypes, activityXpPreview } from "../features/activities/activityXp";
import type { ExerciseKind } from "../features/camera/poseRecognition";
import { importChunk } from "../app/importChunk";
import { lazyRoute } from "../app/lazyRoute";
import { t, tFormat, type TranslationKey } from "../i18n/i18n";
import { PageErrorBoundary } from "./PageErrorBoundary";
import { EffortField } from "./EffortField";
import { CpButton } from "./cp/ui";
import { PageLoading } from "./PageLoading";

// Camera recognition and the nose counter are code-split (Phase 7.2c): their code is downloaded only when
// one of them is opened (pointer/focus on the entry button starts the download a moment earlier).
const ExerciseCamera = lazyRoute(() => importChunk("ExerciseCamera", () => import("../features/camera/ExerciseCamera")).then((module) => module.ExerciseCamera));
const NoseCounter = lazyRoute(() => importChunk("NoseCounter", () => import("../features/camera/NoseCounter")).then((module) => module.NoseCounter));

/** Dialog frame shown while a counter's code loads or when it could not be loaded. */
function CounterFrame({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-scrim camera-scrim" role="presentation">
      <section className="activity-modal exercise-camera" role="dialog" aria-modal="true" aria-label={t("Camera workout")}>
        <header className="modal-head">
          <div />
          <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close")}><X size={18} /></button>
        </header>
        {children}
      </section>
    </div>
  );
}

const cameraExercises: Array<{ kind: ExerciseKind; label: ActivityType }> = [
  { kind: "pushups", label: "Push-ups" },
  { kind: "squats", label: "Squats" },
  { kind: "situps", label: "Sit-ups" },
  { kind: "plank", label: "Plank" },
];

/**
 * "Aktivität erfassen" (Phase 8.2, Stitch "Aktivität erfassen"): camera tracking for the four supported
 * exercises, the camera-free nose counter and manual entry for the manual activity types. The form, the EXP
 * preview and the save path are unchanged; manual logs stay without EXP.
 */
export function ActivityModal({
  onClose,
  onSave,
  cameraAvailable,
}: {
  onClose: () => void;
  onSave: (activity: Activity) => Promise<boolean> | boolean;
  cameraAvailable: boolean;
}) {
  const [cameraExercise, setCameraExercise] = useState<ExerciseKind | null>(null);
  const [noseCounterMode, setNoseCounterMode] = useState(false);
  const [type, setType] = useState<ActivityType>("Running");
  const [duration, setDuration] = useState("30");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [distance, setDistance] = useState("");
  const [calories, setCalories] = useState("");
  const [notes, setNotes] = useState("");
  // Voluntary values of a run. They are stored with the account, so they are only offered when signed in (like the camera).
  const [averageHr, setAverageHr] = useState(""), [maximumHr, setMaximumHr] = useState(""), [effort, setEffort] = useState("");
  const withRunDetails = cameraAvailable && type === "Running";
  if (cameraExercise || noseCounterMode) {
    const closeCounter = () => { setCameraExercise(null); setNoseCounterMode(false); };
    return (
      <PageErrorBoundary resetKey={cameraExercise ? "camera" : "nose-counter"} wrap={(notice) => <CounterFrame onClose={closeCounter}>{notice}</CounterFrame>}>
        <Suspense fallback={<CounterFrame onClose={closeCounter}><PageLoading /></CounterFrame>}>
          {cameraExercise ? <ExerciseCamera onClose={closeCounter} onSave={onSave} initialExercise={cameraExercise} /> : <NoseCounter onClose={closeCounter} onSave={onSave} />}
        </Suspense>
      </PageErrorBoundary>
    );
  }
  const save = (event: FormEvent) => {
    event.preventDefault();
    const extra = withRunDetails ? manualRunDetails(type, averageHr, maximumHr, effort) : {};
    if (!extra) return; // the message is shown next to the fields
    void onSave({
      ...extra,
      id: crypto.randomUUID(),
      type,
      date: new Date(`${date}T12:00:00`).toISOString(),
      duration: Number(duration),
      distance: Number(distance) || undefined,
      calories: Number(calories) || undefined,
      notes,
      xp: activityXpPreview({
        type,
        duration: Number(duration) || 0,
        distance: Number(distance) || undefined,
        source: "manual",
      }),
      source: "manual",
      validationStatus: "unverified",
    });
  };
  return (
    <div
      className="modal-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form className="activity-modal cp-capture" onSubmit={save} aria-labelledby="capture-title">
        <div className="modal-head">
          <div>
            <h2 id="capture-title">{t("Log an activity")}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label={t("Close")}
          >
            <X size={18} />
          </button>
        </div>
        <section className="cp-capture-group" aria-labelledby="capture-camera-title">
          <h3 id="capture-camera-title"><Video size={18} color="var(--cp-secondary)" /> {t("Camera tracking")}</h3>
          {cameraAvailable ? (
            <div className="cp-capture-grid">
              {cameraExercises.map((item) => (
                <button
                  type="button"
                  key={item.kind}
                  className="cp-capture-tile is-camera camera-entry-button"
                  aria-label={tFormat("{exercise} with camera", { exercise: t(item.label) })}
                  onPointerEnter={() => void ExerciseCamera.preload()}
                  onFocus={() => void ExerciseCamera.preload()}
                  onClick={() => setCameraExercise(item.kind)}
                >
                  <span className="cp-icon-tile">{activityIcon(item.label, 18)}</span>
                  <span className="cp-capture-label">{t(item.label)}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="cp-muted cp-small">{t("Sign in to record exercises with the camera.")}</p>
          )}
          <button type="button" className="cp-capture-tile is-wide nose-counter-entry-button" onPointerEnter={() => void NoseCounter.preload()} onFocus={() => void NoseCounter.preload()} onClick={() => setNoseCounterMode(true)}>
            <span className="cp-icon-tile is-coral"><Hand size={18} aria-hidden="true" /></span>
            <span className="cp-capture-label">{t("Push-ups · Nose counter (no camera)")}</span>
          </button>
        </section>
        {/* Phase 9.5d: the tiles are the only type choice, a native radio group (arrow keys, one tab stop, read as
            «Activity type» by screen readers); the duplicate «Activity type» select is gone. */}
        <fieldset className="cp-capture-group cp-capture-types">
          <legend><h3 id="capture-manual-title">{t("Endurance & strength")}</h3><span className="sr-only">{t("Activity type")}</span></legend>
          <div className="cp-capture-grid is-small">
            {activityTypes.map((item) => (
              <label key={item} className={`cp-capture-tile${type === item ? " is-selected" : ""}`}>
                <input type="radio" name="activity-type" value={item} className="cp-capture-radio" checked={type === item} onChange={() => setType(item)} />
                <span className="cp-icon-tile">{activityIcon(item, 18)}</span>
                <span className="cp-capture-label">{t(item as TranslationKey)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="form-grid">
          <label className="field-label cp-date-field">
            {t("Date")}
            <input
              required
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="field-label">
            {t("Duration (min)")}
            <input
              required
              type="number"
              min="1"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </label>
          <label className="field-label">
            {t("Distance (km)")}
            <input
              type="number"
              min="0"
              step="0.01"
              value={distance}
              onChange={(e) => setDistance(e.target.value)}
            />
          </label>
          <label className="field-label">
            {t("Calories")}
            <input
              type="number"
              min="0"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
            />
          </label>
          {withRunDetails && <>
            <label className="field-label">{t("Average heart rate (bpm)")} <span className="optional">{t("OPTIONAL")}</span>
              <input type="number" min="30" max="240" value={averageHr} onChange={(e) => setAverageHr(e.target.value)} /></label>
            <label className="field-label">{t("Maximum heart rate (bpm)")} <span className="optional">{t("OPTIONAL")}</span>
              <input type="number" min="30" max="240" value={maximumHr} onChange={(e) => setMaximumHr(e.target.value)} /></label>
            <EffortField value={effort} onChange={setEffort} />
            {manualRunDetails(type, averageHr, maximumHr, effort) === null && <p role="alert" className="inline-status">{t("The average heart rate cannot be above the maximum.")}</p>}
          </>}
        </div>
        <label className="field-label">
          {t("Notes")} <span className="optional">{t("OPTIONAL")}</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t("How did it feel?")}
          />
        </label>
        <div className="modal-reward">
          <div className="reward-icon">
            <Zap size={17} fill="currentColor" />
          </div>
          <span>
            <b>{t("Your reward")}</b>
            <small>{t("Manual logs are saved without EXP.")}</small>
          </span>
          <strong>
            +{activityXpPreview({
              type,
              duration: Number(duration) || 0,
              distance: Number(distance) || undefined,
              source: "manual",
            })} EXP
          </strong>
        </div>
        <CpButton type="submit" block className="modal-submit" icon={<Check size={16} />}>
          {t("Save activity")}
        </CpButton>
      </form>
    </div>
  );
}
