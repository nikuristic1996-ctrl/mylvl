import { Camera, Check, X, Zap } from "lucide-react";
import { type FormEvent, type ReactNode, Suspense, useState } from "react";
import type { Activity, ActivityType } from "../../shared/domain/activity/activity.ts";
import { activityTypes, activityXpPreview } from "../features/activities/activityXp";
import { importChunk } from "../app/importChunk";
import { lazyRoute } from "../app/lazyRoute";
import { t, type TranslationKey } from "../i18n/i18n";
import { PageErrorBoundary } from "./PageErrorBoundary";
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

export function ActivityModal({
  onClose,
  onSave,
  cameraAvailable,
}: {
  onClose: () => void;
  onSave: (activity: Activity) => Promise<boolean> | boolean;
  cameraAvailable: boolean;
}) {
  const [cameraMode, setCameraMode] = useState(false);
  const [noseCounterMode, setNoseCounterMode] = useState(false);
  const [type, setType] = useState<ActivityType>("Running");
  const [duration, setDuration] = useState("30");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [distance, setDistance] = useState("");
  const [calories, setCalories] = useState("");
  const [notes, setNotes] = useState("");
  if (cameraMode || noseCounterMode) {
    const closeCounter = () => { setCameraMode(false); setNoseCounterMode(false); };
    return (
      <PageErrorBoundary resetKey={cameraMode ? "camera" : "nose-counter"} wrap={(notice) => <CounterFrame onClose={closeCounter}>{notice}</CounterFrame>}>
        <Suspense fallback={<CounterFrame onClose={closeCounter}><PageLoading /></CounterFrame>}>
          {cameraMode ? <ExerciseCamera onClose={closeCounter} onSave={onSave} /> : <NoseCounter onClose={closeCounter} onSave={onSave} />}
        </Suspense>
      </PageErrorBoundary>
    );
  }
  const save = (event: FormEvent) => {
    event.preventDefault();
    void onSave({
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
      <form className="activity-modal" onSubmit={save}>
        <div className="modal-head">
          <div>
            <div className="eyebrow">{t("A WIN WORTH LOGGING")}</div>
            <h2>{t("Log an activity")}</h2>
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
        <p>{t("Capture the effort. We’ll take care of the XP.")}</p>
        <div className="exercise-entry-options">
          {cameraAvailable && <button type="button" className="secondary-button camera-entry-button" onPointerEnter={() => void ExerciseCamera.preload()} onFocus={() => void ExerciseCamera.preload()} onClick={() => setCameraMode(true)}><Camera size={16}/> {t("Record push-ups, squats, sit-ups or plank with camera")}</button>}
          <button type="button" className="secondary-button camera-entry-button nose-counter-entry-button" onPointerEnter={() => void NoseCounter.preload()} onFocus={() => void NoseCounter.preload()} onClick={() => setNoseCounterMode(true)}>{t("Push-ups · Nose counter (no camera)")}</button>
        </div>
        <label className="field-label">
          {t("Activity type")}
          <select
            value={type}
            onChange={(e) => setType(e.target.value as ActivityType)}
          >
            {activityTypes.map((item) => (
              <option key={item} value={item}>{t(item as TranslationKey)}</option>
            ))}
          </select>
        </label>
        <div className="form-grid">
          <label className="field-label">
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
            })} XP
          </strong>
        </div>
        <button className="primary-button modal-submit" type="submit">
          <Check size={16} /> {t("Save activity")}
        </button>
      </form>
    </div>
  );
}
