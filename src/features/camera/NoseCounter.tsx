import { useEffect, useRef, useState } from "react";
import { CameraOff, Check, Hand, RotateCcw, Timer, Undo2, X, Zap } from "lucide-react";
import "./camera.css";
import type { Activity } from "../../../shared/domain/activity/activity.ts";
import { t, tSafe, tFormat, formatLocaleNumber } from "../../i18n/i18n";
import { NOSE_COUNTER_COOLDOWN_MS, noseCounterWaitRemainingMs } from "./noseCounter";

type NoseCounterProps = {
  onClose(): void;
  onSave(activity: Activity): Promise<boolean> | boolean;
};
type CounterStage = "ready" | "counting" | "review";

function formatElapsed(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainder = (seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

/** Camera-free, explicitly self-reported push-up counter (CP design since Phase 8.4c; counting rules unchanged). */
export function NoseCounter({ onClose, onSave }: NoseCounterProps) {
  const [stage, setStage] = useState<CounterStage>("ready");
  const [count, setCount] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [waitNow, setWaitNow] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const lastTap = useRef(0);

  useEffect(() => {
    if (waitUntil <= waitNow) return;
    const timer = window.setTimeout(() => setWaitNow(Date.now()), Math.min(100, waitUntil - waitNow));
    return () => window.clearTimeout(timer);
  }, [waitUntil, waitNow]);

  useEffect(() => {
    if (stage !== "counting" || startedAt === null) return;
    const update = () => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [stage, startedAt]);

  const start = () => {
    setStartedAt(Date.now());
    setElapsedSeconds(0);
    setCount(0);
    setError("");
    setWaitUntil(0);
    setWaitNow(Date.now());
    setStage("counting");
  };

  const tap = () => {
    const now = Date.now();
    if (noseCounterWaitRemainingMs(now, waitUntil) > 0 || count >= 500) return;
    lastTap.current = now;
    setWaitUntil(now + NOSE_COUNTER_COOLDOWN_MS);
    setWaitNow(now);
    setCount((current) => Math.min(500, current + 1));
    if ("vibrate" in navigator) navigator.vibrate?.(12);
  };

  const save = async () => {
    if (!startedAt || count < 1 || saving) return;
    setSaving(true);
    setError("");
    const id = crypto.randomUUID();
    const duration = Math.max(1, Math.ceil((Date.now() - startedAt) / 60_000));
    const activity: Activity = {
      id,
      type: "Push-ups",
      date: new Date(startedAt).toISOString(),
      duration: Math.min(180, duration),
      reps: count,
      notes: t("Self-reported with Nose counter."),
      xp: 0,
      source: "nose_counter",
      sourceKey: id,
      validationStatus: "user_confirmed",
    };
    try {
      const saved = await onSave(activity);
      if (!saved) setError(t("Could not save this set. Check your connection and try again."));
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t("Could not save this set."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-scrim camera-scrim cp-nose-scrim">
      <section className="activity-modal nose-counter-modal cp-nose" role="dialog" aria-modal="true" aria-labelledby="nose-counter-title">
        <div className="modal-head">
          <div className="cp-nose-title">
            <span className="cp-icon-tile is-coral"><Hand size={20} aria-hidden="true" /></span>
            <div>
              <div className="eyebrow">{t("PUSH-UPS · NO CAMERA")}</div>
              <h2 id="nose-counter-title">{t("Nose counter")}</h2>
            </div>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label={t("Close")}>
            <X size={18} />
          </button>
        </div>
        <p className="nose-counter-copy">
          {stage === "ready"
            ? t("Place your phone safely on the floor. After each complete push-up, tap the large button once with your nose.")
            : stage === "counting"
              ? t("One nose tap equals one self-reported push-up. Tap once after each full repetition.")
              : t("Review your self-reported set before saving it.")}
        </p>
        <div className="nose-counter-status" role="status">
          {stage === "ready" ? <CameraOff size={17} aria-hidden="true" /> : <Timer size={17} aria-hidden="true" />}
          {stage === "ready"
            ? t("No camera or video is used. EXP is calculated by MYLVL when you save.")
            : stage === "counting"
              ? tFormat("Set in progress · {time}", { time: formatElapsed(elapsedSeconds) })
              : t("Ready to save · self-reported count")}
        </div>
        <div className="nose-counter-reading" aria-live="polite">
          <strong>{count}</strong>
          <span>{tFormat(stage === "review" ? "{count} push-ups to save" : "{count} push-ups counted", { count: formatLocaleNumber(count) })}</span>
          {stage !== "ready" && <span className="cp-nose-time">{formatElapsed(elapsedSeconds)}</span>}
        </div>
        {stage === "ready" && (
          <button type="button" className="primary-button modal-submit" onClick={start}>{t("Start set")}</button>
        )}
        {stage === "counting" && (
          <>
            <button type="button" className={`nose-counter-push${noseCounterWaitRemainingMs(waitNow, waitUntil) > 0 ? " waiting" : ""}`} onClick={tap} disabled={noseCounterWaitRemainingMs(waitNow, waitUntil) > 0} aria-label={noseCounterWaitRemainingMs(waitNow, waitUntil) > 0 ? t("Wait before counting the next push-up") : t("Count one push-up")}>{noseCounterWaitRemainingMs(waitNow, waitUntil) > 0 ? t("WAIT") : t("PUSH UP")}</button>
            <div className="nose-counter-actions">
              <button type="button" className="secondary-button" onClick={() => setCount((current) => Math.max(0, current - 1))} disabled={count === 0}>
                <Undo2 size={16} /> {t("Undo tap")}
              </button>
              <button type="button" className="secondary-button" onClick={() => setStage("review")} disabled={count === 0}>{t("Finish set")}</button>
            </div>
            <button type="button" className="secondary-button modal-submit" onClick={() => { setCount(0); setStartedAt(Date.now()); setElapsedSeconds(0); setWaitUntil(0); setWaitNow(Date.now()); lastTap.current = 0; }}>
              <RotateCcw size={15} /> {t("Reset count")}
            </button>
          </>
        )}
        {stage === "review" && (
          <>
            <div className="nose-counter-status"><b>{tFormat("{count} push-ups", { count: formatLocaleNumber(count) })}</b> · {formatElapsed(elapsedSeconds)} · {t("Self-reported")}</div>
            <button type="button" className="primary-button modal-submit" onClick={() => void save()} disabled={saving}>
              <Check size={16} /> {saving ? t("Saving…") : t("Confirm and save set")}
            </button>
            <button type="button" className="secondary-button modal-submit" onClick={() => setStage("counting")} disabled={saving}>{t("Continue counting")}</button>
          </>
        )}
        {error && <p className="nose-counter-error" role="alert">{tSafe(error)}</p>}
        <div className="modal-reward">
          <div className="reward-icon"><Zap size={17} fill="currentColor" /></div>
          <span><b>{t("EXP rules")}</b><small>{t("Existing push-up rate and daily limit apply. No bonus for the counting method.")}</small></span>
        </div>
      </section>
    </div>
  );
}
