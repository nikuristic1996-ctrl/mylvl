import { useEffect, useRef, useState } from "react";
import { cameraDeniedMessage } from "#platform";
import { CameraStartup, keepCameraResource } from "./cameraStartup";
import { Accessibility, Camera, Check, CircleHelp, Download, EyeOff, Play, RotateCcw, Ruler, Smartphone, Sparkles, Sun, SwitchCamera, TriangleAlert, Upload, X } from "lucide-react";
import { activityIcon } from "../activities/activityFormat";
import "./camera.css";
import { CpInfo } from "../../components/cp/ui";
import { calculateActivityXp, validateExerciseEstimate } from "../../../shared/domain/exp/gameEngine.ts";
import type { Activity, ActivityType } from "../../../shared/domain/activity/activity.ts";
import { ExerciseRepRecognizer, bodyVisibilityHint, confirmationHint, poseModelVersion, type ExerciseKind, type PoseFrame } from "./poseRecognition";
import { MAX_PLANK_SAMPLE_GAP_MS, PlankHoldRecognizer, type PlankAnalysis } from "./plankRecognition";
import { PerspectiveTracker, estimateSideness, type PerspectiveLabel } from "./poseGeometry";
import { POSE_TRACE_MAX_BYTES, PoseTraceRecorder, parsePoseTrace, replayPoseTrace, serializePoseTrace, type ReplayResult } from "./poseTrace";
import { CAMERA_VALIDATION_VERSION } from "../../../shared/domain/camera/cameraValidation.ts";
import { t, tSafe, tFormat, formatLocaleNumber } from "../../i18n/i18n";
import { CAMERA_RECORDING_LIMIT_SECONDS, ENGINE_FAILED_MESSAGE, PoseEngineError, loadPoseRuntime, stopCameraTracks, type PoseRuntime } from "./poseRuntime";

const EXERCISES: { kind: ExerciseKind; label: ActivityType }[] = [
  { kind: "pushups", label: "Push-ups" },
  { kind: "squats", label: "Squats" },
  { kind: "situps", label: "Sit-ups" },
  { kind: "plank", label: "Plank" },
];
const PLANK_ESTIMATE_NOTE = "The hold time is estimated from camera samples: each checked plank frame counts for at most 0.15 s on either side, unchecked or wrong-posture time is not counted.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function cameraErrorMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (!window.isSecureContext) return t("Camera access requires a secure HTTPS connection.");
  if (name === "NotAllowedError" || name === "SecurityError") return cameraDeniedMessage() ?? t("Camera permission was denied. Allow camera access in your browser settings, then retry.");
  if (name === "NotFoundError" || name === "OverconstrainedError") return t("No compatible camera was found on this device.");
  if (name === "NotReadableError") return t("The camera is busy in another app. Close that app and retry.");
  if (!navigator.mediaDevices?.getUserMedia) return t("This browser does not support camera access. Update Chrome and open MYLVL over HTTPS.");
  return t("The camera could not be started. Please retry.");
}

const PERSPECTIVE_LABELS: Record<PerspectiveLabel, string> = {
  front: "Detected camera view: front",
  diagonal: "Detected camera view: diagonal",
  side: "Detected camera view: side",
};

type ExerciseCameraProps = {
  onClose(): void;
  onSave(activity: Activity): Promise<boolean> | boolean;
  /** Exercise preselected from the capture dialog (Phase 8.2); can still be changed in the setup step. */
  initialExercise?: ExerciseKind;
};
type Stage = "setup" | "countdown" | "recording" | "report" | "result" | "diagnostic" | "error";

/** Device-only live pose analysis. No MediaRecorder, video Blob, or video upload is used. */
export function ExerciseCamera({ onClose, onSave, initialExercise = "pushups" }: ExerciseCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runtimeRef = useRef<PoseRuntime | null>(null);
  const [cameraStartup] = useState(() => new CameraStartup());
  const [startingCamera, setStartingCamera] = useState(false);
  // Last fresh camera image (video time) and when it was analysed; shared by all exercises.
  const lastVideoTimeRef = useRef(-1);
  const lastFreshSampleAtRef = useRef(0);
  const recognizerRef = useRef<ExerciseRepRecognizer | null>(null);
  const plankRecognizerRef = useRef<PlankHoldRecognizer | null>(null);
  const rafRef = useRef(0);
  const lastInferenceRef = useRef(0);
  const lastShownSecondRef = useRef(-1);
  const lastPositionRef = useRef(false);
  const startRef = useRef(0);
  const sessionIdRef = useRef<string | null>(null);
  const runningRef = useRef(false);
  const stageRef = useRef<Stage>("setup");
  const [exercise, setExercise] = useState<ExerciseKind>(initialExercise);
  // Private diagnostic mode: no EXP, landmark trace only in memory, export only after consent.
  const [diagnostic, setDiagnostic] = useState(false);
  // Recording tips, camera recommendations and the diagnostic switch (Phase 8.4c): behind the help symbol.
  const [helpOpen, setHelpOpen] = useState(false);
  const traceRef = useRef<PoseTraceRecorder | null>(null);
  const setupPerspectiveRef = useRef(new PerspectiveTracker());
  const [livePerspective, setLivePerspective] = useState<PerspectiveLabel | null>(null);
  const [exportConsent, setExportConsent] = useState(false);
  const [replay, setReplay] = useState<ReplayResult | null>(null);
  const [replayError, setReplayError] = useState("");
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [stage, setStage] = useState<Stage>("setup");
  const [runtimeStatus, setRuntimeStatus] = useState(t("Not loaded"));
  const [positionReady, setPositionReady] = useState(false);
  const [cameraLive, setCameraLive] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [livePlankValid, setLivePlankValid] = useState(false);
  const [viewHint, setViewHint] = useState<string | null>(null);
  const [replayName, setReplayName] = useState("");
  const [deviceSlow, setDeviceSlow] = useState(false);
  const [repStatus, setRepStatus] = useState(t("Waiting for a clear arm cycle."));
  const [reported, setReported] = useState("");
  const [analysis, setAnalysis] = useState<ReturnType<ExerciseRepRecognizer["finish"]> | null>(null);
  const [plankAnalysis, setPlankAnalysis] = useState<PlankAnalysis | null>(null);
  const [comparison, setComparison] = useState<ReturnType<typeof validateExerciseEstimate> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cameraEpoch, setCameraEpoch] = useState(0);
  const [runtimeDelegate, setRuntimeDelegate] = useState<"GPU" | "CPU" | null>(null);
  stageRef.current = stage;

  function releaseCamera() {
    runningRef.current = false;
    cancelAnimationFrame(rafRef.current);
    runtimeRef.current?.close(); runtimeRef.current = null;
    stopCameraTracks(streamRef.current); streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }
  function cleanup() {
    cameraStartup.cancel();
    releaseCamera();
  }
  useEffect(() => () => cleanup(), []);
  useEffect(() => {
    const handlePageHidden = () => {
      if (!document.hidden) return;
      if (stageRef.current === "recording") {
        runningRef.current = false; cancelAnimationFrame(rafRef.current);
        setAnalysis(null); setError(t("The camera session was stopped because MYLVL went into the background. No activity was saved."));
        cleanup(); setCameraLive(false); setStage("error");
      } else if (stageRef.current === "countdown" || stageRef.current === "setup") {
        cleanup(); setCameraLive(false);
        if (stageRef.current === "countdown") setStage("setup");
      }
    };
    const handleOrientation = () => { lastPositionRef.current = false; setPositionReady(false); };
    document.addEventListener("visibilitychange", handlePageHidden);
    window.addEventListener("orientationchange", handleOrientation);
    return () => {
      document.removeEventListener("visibilitychange", handlePageHidden);
      window.removeEventListener("orientationchange", handleOrientation);
    };
  }, []);
  useEffect(() => {
    if (stage !== "countdown") return;
    if (countdown <= 0) {
      recognizerRef.current = exercise === "plank" ? null : new ExerciseRepRecognizer(exercise);
      plankRecognizerRef.current = exercise === "plank" ? new PlankHoldRecognizer() : null;
      traceRef.current = diagnostic ? new PoseTraceRecorder(exercise) : null;
      setExportConsent(false);
      lastVideoTimeRef.current = -1;
      lastFreshSampleAtRef.current = 0;
      setDeviceSlow(false);
      lastShownSecondRef.current = -1;
      setLivePlankValid(false);
      setRepStatus(exercise === "plank" ? t("Hold the plank position steadily.") : t("Start in the ready position, then complete the movement."));
      sessionIdRef.current = crypto.randomUUID();
      startRef.current = performance.now(); lastInferenceRef.current = 0;
      runningRef.current = true; setStage("recording"); return;
    }
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [stage, countdown, exercise, diagnostic]);
  useEffect(() => {
    if (stage !== "recording" && stage !== "setup") return;
    if (!runtimeRef.current || !cameraLive) return;
    const update = () => {
      if (!runningRef.current) return;
      const now = performance.now();
      if (stage === "recording") {
        const second = Math.floor((now - startRef.current) / 1000);
        if (second !== lastShownSecondRef.current) { lastShownSecondRef.current = second; setElapsed(second); }
      }
      // Aim for up to 15 inference samples per second so brisk reps are less likely to fall between frames.
      if (now - lastInferenceRef.current >= 66 && videoRef.current && runtimeRef.current) {
        lastInferenceRef.current = now;
        try {
          const video = videoRef.current;
          const plank = stage === "recording" ? plankRecognizerRef.current : null;
          const reps = stage === "recording" ? recognizerRef.current : null;
          const repeatedFrame = video.currentTime === lastVideoTimeRef.current;
          if (repeatedFrame) {
            // No new camera image: never analysed twice. A stall longer than the sampling limit
            // is recorded as a frozen (unusable) frame, at most once per limit window.
            if (stage === "recording" && now - lastFreshSampleAtRef.current > MAX_PLANK_SAMPLE_GAP_MS) {
              lastFreshSampleAtRef.current = now;
              traceRef.current?.recordFrozen(now);
              if (plank) setLivePlankValid(plank.missingFrame().valid);
              else reps?.frozenFrame();
            }
          } else {
            lastVideoTimeRef.current = video.currentTime;
            lastFreshSampleAtRef.current = now;
            const inferenceStart = performance.now();
            const runtime = runtimeRef.current;
            const detection = runtime.detect(video, now);
            const inferenceMs = performance.now() - inferenceStart;
            if (runtime.switching) {
              // GPU failed: the CPU engine is starting. Unmonitored time — no credit, and a
              // repetition in progress is dropped. The camera keeps running.
              if (stage === "recording") {
                traceRef.current?.recordMissing(now);
                if (plank) setLivePlankValid(plank.engineInterruption().valid);
                else reps?.engineInterruption(now);
                setRepStatus(t("Switching the pose engine to the CPU…"));
              }
              if (Math.floor((now - startRef.current) / 1000) >= CAMERA_RECORDING_LIMIT_SECONDS) stopSession();
              else rafRef.current = requestAnimationFrame(update);
              return;
            }
            const landmarks = detection?.landmarks ?? null;
            const blocking = bodyVisibilityHint(exercise, landmarks);
            const visible = blocking === null;
            const hint = blocking ?? confirmationHint(exercise, landmarks);
            if (visible !== lastPositionRef.current) { lastPositionRef.current = visible; setPositionReady(visible); }
            setViewHint((previous) => previous === hint ? previous : hint);
            if (stage === "setup" && detection) {
              const label = setupPerspectiveRef.current.update(estimateSideness({ landmarks: detection.landmarks, world: detection.worldLandmarks, width: video.videoWidth || 1, height: video.videoHeight || 1 }), now) === null ? null : setupPerspectiveRef.current.label;
              setLivePerspective((previous) => previous === label ? previous : label);
            }
            if (stage === "recording") {
              const frame: PoseFrame | null = detection ? { landmarks: detection.landmarks, worldLandmarks: detection.worldLandmarks, width: video.videoWidth, height: video.videoHeight, timestampMs: now, inferenceMs } : null;
              if (frame) traceRef.current?.recordFrame(frame);
              else traceRef.current?.recordMissing(now);
              if (plank) {
                const result = frame ? plank.process(frame) : plank.missingFrame(now);
                setLivePlankValid(result.valid);
                setDeviceSlow((previous) => previous === result.deviceTooSlow ? previous : result.deviceTooSlow);
              } else if (reps) {
                // A fresh image without a pose is an unusable frame, not a skipped one.
                const result = frame ? reps.process(frame) : reps.missingFrame(now);
                // No phase or count is shown live, so the later self-report stays independent.
                const status = result.warning ? tFormat("Adjust: {warning}", { warning: tSafe(result.warning) }) : t("Movement is being tracked.");
                setRepStatus((previous) => previous === status ? previous : status);
              }
            }
          }
        } catch (cause) {
          if (cause instanceof PoseEngineError) {
            // No safe continuation: discard the session (no partial result, no EXP).
            runningRef.current = false; cancelAnimationFrame(rafRef.current);
            setAnalysis(null); setPlankAnalysis(null); setError(t(ENGINE_FAILED_MESSAGE));
            cleanup(); setCameraLive(false); setStage("error"); return;
          }
          setError(cameraErrorMessage(cause)); stopSession(); setStage("error");
        }
      }
      if (Math.floor((now - startRef.current) / 1000) >= CAMERA_RECORDING_LIMIT_SECONDS) stopSession();
      else rafRef.current = requestAnimationFrame(update);
    };
    rafRef.current = requestAnimationFrame(update);
    return () => cancelAnimationFrame(rafRef.current);
  }, [stage, cameraEpoch, cameraLive]);

  async function startCamera() {
    const started = await cameraStartup.run(async (signal) => {
      setStartingCamera(true);
      setError("");
      setStage("setup");
      setRuntimeStatus(t("Loading camera and pose model…"));
      lastPositionRef.current = false;
      setPositionReady(false);
      releaseCamera();
      setCameraLive(false);
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error(t("This browser does not support camera access."));
        if (!window.isSecureContext) throw new Error(t("Camera access requires HTTPS."));
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } }, audio: false });
        if (!keepCameraResource(stream, signal, stopCameraTracks)) return;
        streamRef.current = stream;
        stream.getVideoTracks().forEach((track) => track.addEventListener("ended", () => {
          if (streamRef.current !== stream) return;
          setAnalysis(null);
          setPlankAnalysis(null);
          setError(t("The camera was interrupted. This session was discarded without EXP."));
          cleanup();
          setCameraLive(false);
          setStage("error");
        }, { once: true }));
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        if (signal.aborted) return;
        setCameraLive(true);
        const runtime = await loadPoseRuntime((state) => {
          if (!signal.aborted) setRuntimeStatus(state === "ready" ? "Ready" : state === "error" ? t("Could not load") : t("Loading pose model…"));
        }, (delegate) => { if (!signal.aborted) setRuntimeDelegate(delegate); });
        if (!keepCameraResource(runtime, signal, (resource) => resource.close())) return;
        runtimeRef.current = runtime;
        setRuntimeDelegate(runtime.delegate);
        setCameraEpoch((value) => value + 1);
      } catch (cause) {
        if (signal.aborted) return;
        setError(cameraErrorMessage(cause));
        setRuntimeStatus(t("Error"));
        setStage("error");
        releaseCamera();
        setCameraLive(false);
      } finally {
        setStartingCamera(false);
      }
    });
    if (!started && !startingCamera) {
      setError(t("A previous camera request is still finishing. Wait for it to close, then retry."));
      setStage("error");
    }
  }

  function stopSession() {
    if (!runningRef.current) return;
    runningRef.current = false; cancelAnimationFrame(rafRef.current);
    const seconds = Math.min(CAMERA_RECORDING_LIMIT_SECONDS, (performance.now() - startRef.current) / 1000);
    setElapsed(Math.floor(seconds));
    if (exercise === "plank") {
      setPlankAnalysis(plankRecognizerRef.current?.finish(seconds) ?? null);
      setAnalysis(null);
    } else {
      setAnalysis(recognizerRef.current?.finish(seconds) ?? null);
      setPlankAnalysis(null);
    }
    setComparison(null); setReported("");
    cleanup(); setCameraLive(false); setStage(diagnostic ? "diagnostic" : "report");
  }

  function exportTrace() {
    const recorder = traceRef.current;
    if (!diagnostic || !exportConsent || !recorder || !recorder.length) return;
    const reportedAmount = Number(reported);
    const trace = recorder.toTrace({ modelVersion: poseModelVersion, delegate: runtimeDelegate, reportedAmount: Number.isFinite(reportedAmount) && reportedAmount > 0 ? reportedAmount : null });
    // Local file download only; the trace is never uploaded.
    const url = URL.createObjectURL(new Blob([serializePoseTrace(trace)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `mylvl-pose-trace-${exercise}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function replayFile(file: File | undefined) {
    setReplay(null); setReplayError("");
    if (!file) return;
    if (file.size > POSE_TRACE_MAX_BYTES) { setReplayError(t("The trace file is too large.")); return; }
    const parsed = parsePoseTrace(await file.text());
    if (!parsed.ok) { setReplayError(tSafe(parsed.error)); return; }
    setReplay(replayPoseTrace(parsed.trace));
  }

  async function retry() {
    traceRef.current = null; setExportConsent(false);
    cleanup(); setCameraLive(false); setAnalysis(null); setPlankAnalysis(null); setComparison(null); setElapsed(0); setReported("");
    setStage("setup"); await startCamera();
  }

  function validate() {
    const userCount = Number(reported);
    const detectedAmount = exercise === "plank" ? plankAnalysis?.validSeconds : analysis?.repetitions;
    const confidence = exercise === "plank" ? plankAnalysis?.confidence : analysis?.confidence;
    const ready = exercise === "plank" ? plankAnalysis?.validationReady && (detectedAmount ?? 0) > 0 : Boolean(analysis?.validationReady);
    if (!Number.isFinite(userCount) || userCount <= 0 || detectedAmount === undefined || confidence === undefined || !ready) {
      const warnings = exercise === "plank" ? plankAnalysis?.warnings : analysis?.warnings;
      setError(warnings?.length ? warnings.map((warning) => tSafe(warning)).join(" ") : t("The camera did not collect enough clear movement data. Please retry."));
      return;
    }
    if (exercise !== "plank" && !Number.isSafeInteger(userCount)) return;
    const result = validateExerciseEstimate({ detectedAmount, userEstimate: userCount, confidence, minimumConfidence: 0.60, maximumDeviationPercent: 10 });
    setComparison(result); setStage("result");
  }

  async function confirmActivity() {
    const sessionId = sessionIdRef.current;
    const detectedAmount = exercise === "plank" ? plankAnalysis?.validSeconds : analysis?.repetitions;
    const confidence = exercise === "plank" ? plankAnalysis?.confidence : analysis?.confidence;
    const frames = exercise === "plank" ? plankAnalysis?.usableFrames : analysis?.usableFrames;
    const ratio = exercise === "plank" ? plankAnalysis?.usableRatio : analysis?.usableRatio;
    const durationSeconds = exercise === "plank" ? plankAnalysis?.recordingSeconds : analysis?.durationSeconds;
    const tracking = exercise === "plank" ? plankAnalysis?.tracking : analysis?.tracking;
    const detectedPerspective = (exercise === "plank" ? plankAnalysis?.perspective : analysis?.perspective)?.dominant ?? null;
    if (diagnostic) return;
    if (detectedAmount === undefined || confidence === undefined || frames === undefined || ratio === undefined || durationSeconds === undefined || !tracking || !comparison || comparison.status !== "accepted" || !sessionId || !UUID.test(sessionId)) return;
    setBusy(true);
    try {
      const type: ActivityType = exercise === "pushups" ? "Push-ups" : exercise === "squats" ? "Squats" : exercise === "situps" ? "Sit-ups" : "Plank";
      const metricType = exercise === "plank" ? "hold_seconds" as const : "repetitions" as const;
      const preview = calculateActivityXp({ type: exercise, source: "camera", recordedSession: true,
        metrics: exercise === "plank" ? { holdSeconds: detectedAmount } : { repetitions: detectedAmount },
        exerciseValidation: { detectedAmount, userEstimate: Number(reported), confidence, minimumConfidence: 0.60, maximumDeviationPercent: 10 } });
      const exerciseSession = { sessionId, exerciseType: exercise, metricType,
        ...(exercise === "plank" ? { reportedHoldSeconds: Number(reported), detectedHoldSeconds: detectedAmount } : { reportedReps: Number(reported), detectedReps: detectedAmount }),
        confidence, validationMethod: "local_pose_landmarks", recordingDurationSeconds: durationSeconds,
        modelVersion: poseModelVersion, validationVersion: CAMERA_VALIDATION_VERSION, cameraPerspective: detectedPerspective ?? undefined,
        detectedPerspective: detectedPerspective ?? ("unknown" as const), poseDelegate: runtimeDelegate ?? undefined, usableFrames: frames,
        usableRatio: ratio, deviationPercent: comparison.deviationPercent,
        totalFrames: tracking.totalFrames, missingPoseFrames: tracking.missingPoseFrames, frozenFrames: tracking.frozenFrames,
        medianFrameIntervalMs: tracking.medianFrameIntervalMs, p95InferenceMs: tracking.p95InferenceMs };
      const saved = await onSave({
        id: sessionId, type, date: new Date().toISOString(), duration: Math.max(1, Math.ceil(durationSeconds / 60)),
        ...(exercise === "plank" ? { holdSeconds: detectedAmount } : { reps: detectedAmount }),
        xp: preview.xp, source: "camera", sourceKey: sessionId, validationStatus: "pose_validated", exerciseSession,
      });
      if (saved) onClose();
    } finally { setBusy(false); }
  }
  const detectedAmount = exercise === "plank" ? plankAnalysis?.validSeconds : analysis?.repetitions;
  const currentConfidence = exercise === "plank" ? plankAnalysis?.confidence : analysis?.confidence;
  const counts = detectedAmount !== undefined && currentConfidence !== undefined && Number(reported) > 0
    ? validateExerciseEstimate({ detectedAmount, userEstimate: Number(reported), confidence: currentConfidence, minimumConfidence: 0.60, maximumDeviationPercent: 10 }) : null;
  const xpReady = exercise === "plank" ? Boolean(plankAnalysis?.validationReady && (detectedAmount ?? 0) > 0) : Boolean(analysis?.validationReady);
  const expPreview = xpReady && detectedAmount !== undefined && currentConfidence !== undefined && counts?.status === "accepted" ? calculateActivityXp({ type: exercise, source: "camera", recordedSession: true,
    metrics: exercise === "plank" ? { holdSeconds: detectedAmount } : { repetitions: detectedAmount },
    exerciseValidation: { detectedAmount, userEstimate: Number(reported), confidence: currentConfidence, minimumConfidence: 0.60, maximumDeviationPercent: 10 } }).xp : 0;

  const recordingActive = stage === "countdown" || stage === "recording";
  const showPreview = stage === "setup" || recordingActive || stage === "error";
  const resultSummary = exercise === "plank" ? plankAnalysis : analysis;
  const resultWarnings = (exercise === "plank" ? plankAnalysis?.warnings : analysis?.warnings) ?? [];
  const tracking = resultSummary?.tracking;
  const exerciseLabel = t(EXERCISES.find((item) => item.kind === exercise)?.label ?? "Push-ups");
  const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const close = () => { cleanup(); onClose(); };
  const positionText = cameraLive
    ? (positionReady ? (viewHint ? `${t("Enough of your body is visible for this exercise.")} ${tSafe(viewHint)}` : t("Enough of your body is visible for this exercise.")) : stage === "setup" && viewHint === null ? t("Get into position. The check starts with the countdown.") : tSafe(viewHint ?? "No reliable pose was detected."))
    : null;

  return <div className="modal-scrim camera-scrim cp-camera-scrim" role="presentation"><section className={`activity-modal exercise-camera cp-camera is-${stage}${showPreview ? " has-preview" : ""}`} role="dialog" aria-modal="true" aria-labelledby="camera-title">
    <header className="cp-camera-top">
      <button type="button" className="cp-camera-round" onClick={close} aria-label={t("Close")}><X size={20}/></button>
      <div className="cp-camera-heading">
        <h2 id="camera-title">{t("Camera workout")}</h2>
        <span className="cp-camera-sub">{exerciseLabel}{diagnostic ? <b className="cp-camera-diag-badge">{t("Diagnostic · no EXP")}</b> : null}</span>
      </div>
      <button type="button" className={`cp-camera-round${helpOpen ? " is-active" : ""}`} onClick={() => setHelpOpen((open) => !open)} aria-label={t("Recording tips")} aria-expanded={helpOpen} aria-controls="camera-help"><CircleHelp size={20}/></button>
    </header>

    <section id="camera-help" className="cp-camera-help" hidden={!helpOpen} aria-labelledby="camera-help-title">
      <div className="cp-camera-help-head"><h3 id="camera-help-title">{t("Recording tips")}</h3><button type="button" className="cp-camera-round is-small" onClick={() => setHelpOpen(false)} aria-label={t("Close tips")}><X size={16}/></button></div>
      <ul className="cp-camera-tips">
        <li><Smartphone size={18} aria-hidden="true"/><span>{t("Phone in front of you, diagonal or to the side; the view is detected automatically.")}</span></li>
        <li><Ruler size={18} aria-hidden="true"/><span>{t("Front, diagonal or side · 1.5–3 m away · 30–100 cm high")}</span></li>
        <li><Accessibility size={18} aria-hidden="true"/><span>{t("Keep the body parts for this exercise in view.")}</span></li>
        <li><Sun size={18} aria-hidden="true"/><span>{t("Good light, free space around you.")}</span></li>
        <li><EyeOff size={18} aria-hidden="true"/><span>{t("Analysed on this device; no video is recorded or uploaded.")}</span></li>
      </ul>
      <details className="cp-camera-help-more">
        <summary>{t("Details, limits and privacy")}</summary>
        <p>{t("Place the phone in front of you, diagonally or to the side. CP detects the camera view automatically; head and feet may be outside the picture.")}</p>
        <p>{t("Local recognition is a helpful estimate, not tamper-proof proof or professional form assessment. Maximum analysis time: 90 seconds. Performance metrics may be provided by the model host; video frames stay on your device.")}</p>
        <p className="camera-limits">{t("Supported camera workouts: push-ups, bodyweight squats, sit-ups or crunches and planks on forearms or straight arms. The camera checks plausibility, not perfect form; you remain responsible for honest entries. Pull-ups remain available through the general activity flow. Leaving the screen stops the camera and releases resources.")}</p>
        <label className="camera-diagnostic-toggle"><input type="checkbox" checked={diagnostic} disabled={recordingActive} onChange={(e) => { setDiagnostic(e.target.checked); setReplay(null); setReplayError(""); if (stage === "report" || stage === "result" || stage === "diagnostic") setStage("setup"); }} /> {t("Diagnostic & replay mode (no EXP)")}</label>
        <small className="camera-runtime">{t("Pose engine")}: {tSafe(runtimeStatus)}{cameraEpoch ? t(" · MediaPipe Pose Landmarker Lite") : ""}{runtimeDelegate ? ` · ${runtimeDelegate}` : ""}</small>
      </details>
    </section>

    {(stage === "setup" || stage === "error" || stage === "diagnostic") && <div className="camera-exercise-tabs cp-camera-exercises" role="group" aria-label={t("Exercise")}>{EXERCISES.map((item) => <button type="button" key={item.kind} className={exercise === item.kind ? "active" : ""} aria-pressed={exercise === item.kind} disabled={recordingActive} onClick={() => { setExercise(item.kind); setStage("setup"); setAnalysis(null); setPlankAnalysis(null); setComparison(null); setReplay(null); }}>{activityIcon(item.label, 20)}<span>{t(item.label)}</span></button>)}</div>}

    <div className="camera-preview-wrap cp-camera-stage" hidden={!showPreview}>
      <video ref={videoRef} className={facing === "user" ? "camera-preview mirrored" : "camera-preview"} playsInline muted aria-label={t("Live camera preview")} />
      {!cameraLive && <div className="camera-placeholder"><Camera size={30}/><span>{t("Camera preview will appear here.")}</span></div>}
      {stage === "setup" && cameraLive && <div className="camera-guide-overlay auto" aria-hidden="true">
        <div className="camera-guide-frame"><svg viewBox="0 0 240 120" focusable="false"><path className="guide-silhouette" d="M120 8c-10 0-17 8-17 18 0 8 4 14 11 17v5c-13 1-25 4-32 10-5 4-10 11-15 20L49 96c-3 5 0 10 5 10 3 0 5-2 7-5l19-22 15-16-6 24-7 23h76l-7-23-6-24 15 16 19 22c2 3 4 5 7 5 5 0 8-5 5-10l-18-18c-5-9-10-16-15-20-7-6-19-9-32-10v-5c7-3 11-9 11-17 0-10-7-18-17-18z"/><path className="guide-center" d="M120 49v58M87 58l33 9 33-9"/></svg></div>
      </div>}
      <div className="cp-camera-chips">
        {recordingActive && <div className={`camera-status-pill${stage === "recording" ? " is-recording" : ""}`} role="status">{stage === "countdown" ? tFormat("Ready in {seconds}", { seconds: countdown }) : tFormat("Recording · {time}", { time: clock(elapsed) })}</div>}
        {livePerspective && cameraLive && stage === "setup" && <span className="cp-camera-chip">{t(PERSPECTIVE_LABELS[livePerspective] as "Detected camera view: front")}</span>}
      </div>
      {stage === "countdown" && <div className="cp-camera-countdown" aria-hidden="true">{countdown}</div>}
      {positionText !== null && stage !== "error" && <div className={`camera-position cp-camera-position${positionReady && !viewHint ? " ready" : ""}`} role="status" aria-live="polite"><span className="camera-state-dot"/>{positionText}</div>}
    </div>
    {positionText === null && stage === "setup" && <div className="camera-position cp-camera-position is-idle" role="status" aria-live="polite"><span className="camera-state-dot"/>{t("Keep the body parts this exercise needs in view; a perfect full-body picture is not required.")}</div>}

    {stage === "recording" && <div className="camera-recording-guidance cp-camera-live" role="status" aria-live="polite">
      <span className={exercise === "plank" && deviceSlow ? "camera-warning" : undefined}>{exercise === "plank" ? (deviceSlow ? t("This device analyses the camera too slowly for a reliable plank time. Close other apps or use a faster device.") : livePlankValid ? t("Plank posture is being tracked.") : t("Hold a plank on your forearms or hands; keep a shoulder, an elbow and your hips in view.")) : tSafe(repStatus)}</span>
      <small>{t("Your result stays hidden until you enter your estimate.")}</small>
    </div>}

    <div className={`camera-controls cp-camera-controls${stage === "recording" ? " is-recording" : ""}`}>
      {stage === "setup" && <>
        <div className="cp-camera-setup-row">
          <label className="cp-camera-facing"><span className="sr-only">{t("Camera")}</span><SwitchCamera size={18} aria-hidden="true"/><select aria-label={t("Camera")} value={facing} onChange={(e) => setFacing(e.target.value as "user"|"environment")}><option value="environment">{t("Rear camera")}</option><option value="user">{t("Front camera")}</option></select></label>
          <button type="button" className={cameraLive && runtimeRef.current ? "secondary-button" : "primary-button"} disabled={startingCamera} onClick={() => void startCamera()}>{startingCamera ? t("Starting camera…") : cameraLive ? t("Reload camera") : t("Enable camera")}</button>
        </div>
        {!startingCamera && cameraLive && runtimeRef.current && <button type="button" className="primary-button cp-camera-start" onClick={() => { setError(""); setCountdown(3); setStage("countdown"); }}><Play size={18} fill="currentColor"/> {t("Start · 3-second countdown")}</button>}
        {error && <div className="camera-warning" role="alert">{tSafe(error)}</div>}
      </>}
      {stage === "countdown" && <button type="button" className="secondary-button" onClick={() => setStage("setup")}><X size={16}/> {t("Cancel countdown")}</button>}
      {stage === "recording" && <div className="cp-camera-record-row">
        <button type="button" className="cp-camera-cancel" onClick={() => { runningRef.current = false; cleanup(); setCameraLive(false); setAnalysis(null); setStage("setup"); }}><X size={18}/><span>{t("Cancel session")}</span></button>
        <button type="button" className="cp-camera-stop" onClick={stopSession}><span className="cp-camera-stop-icon" aria-hidden="true"/><span>{t("Finish set")}</span></button>
        <span className="cp-camera-engine">{t("No video file is created")}</span>
      </div>}

      {stage === "report" && <div className="cp-camera-result">
        <div className="cp-camera-result-head"><span className="cp-icon-tile">{activityIcon(EXERCISES.find((item) => item.kind === exercise)?.label ?? "Push-ups", 22)}</span><div><b>{t("Set finished")}</b><small>{exerciseLabel}{exercise !== "plank" ? ` · ${clock(elapsed)}` : ""}</small></div></div>
        <label className="field-label cp-camera-estimate">{exercise === "plank" ? t("How many seconds did you hold the plank? Enter your estimate before seeing the detected duration.") : t("How many repetitions did you complete? Enter your estimate before seeing the detected result.")}<input type="number" min={exercise === "plank" ? "0.1" : "1"} max={exercise === "plank" ? "90" : "500"} step={exercise === "plank" ? "0.1" : "1"} inputMode="decimal" value={reported} onChange={(e) => { setReported(e.target.value); setError(""); }} /></label>
        {error && <div className="camera-warning" role="alert">{tSafe(error)}</div>}
        <button type="button" className="primary-button" disabled={!Number.isFinite(Number(reported)) || Number(reported) <= 0 || Number(reported) > (exercise === "plank" ? 90 : 500) || (exercise !== "plank" && !Number.isSafeInteger(Number(reported)))} onClick={validate}>{t("Compare and validate")}</button>
        <button type="button" className="secondary-button" onClick={() => void retry()}><RotateCcw size={15}/> {t("Retry recording")}</button>
      </div>}

      {stage === "result" && <div className="cp-camera-result">
        <div className="cp-camera-result-head"><span className={`cp-icon-tile${comparison?.status === "accepted" ? "" : " is-coral"}`}>{comparison?.status === "accepted" ? <Check size={22}/> : <TriangleAlert size={22}/>}</span><div><b className={comparison?.status === "accepted" ? "camera-success" : "camera-warning"}>{comparison?.status === "accepted" ? tFormat("Validated · {percent}% difference", { percent: formatLocaleNumber(comparison.deviationPercent ?? 0, { maximumFractionDigits: 1 }) }) : t("Not validated")}</b><small>{exerciseLabel}</small></div></div>
        <div className="cp-camera-figures">
          <div><span>{t("Detected")}</span><b>{exercise === "plank" ? formatLocaleNumber(plankAnalysis?.validSeconds ?? 0, { maximumFractionDigits: 1 }) : formatLocaleNumber(analysis?.repetitions ?? 0)}</b><small>{exercise === "plank" ? t("seconds") : t("repetitions")}</small></div>
          <div><span>{t("You reported")}</span><b>{formatLocaleNumber(Number(reported), { maximumFractionDigits: 1 })}</b><small>{exercise === "plank" ? t("seconds") : t("repetitions")}</small></div>
        </div>
        <p className="sr-only">{exercise === "plank" ? tFormat("Estimated validated hold {seconds} s", { seconds: formatLocaleNumber(plankAnalysis?.validSeconds ?? 0, { maximumFractionDigits: 1 }) }) : tFormat("Detected {count} repetitions", { count: analysis?.repetitions ?? 0 })} · {tFormat("You reported {count}", { count: reported })}{exercise === "plank" ? " s" : ""}</p>
        {resultWarnings.map((warning) => <small key={warning} className="camera-warning">{tSafe(warning)}</small>)}
        {comparison?.status === "accepted" ? <>
          {/* Phase 9.5g (K2): the server note sits behind an info toggle next to the estimate. */}
          <div className="cp-camera-exp"><Sparkles size={20} aria-hidden="true"/><span>{t("Estimated EXP")}</span><CpInfo label={t("How EXP are calculated")} className="cp-camera-exp-info">{t("Server recalculates this using the existing activity rates and daily limits.")}</CpInfo><b>{tFormat("+{exp} EXP", { exp: formatLocaleNumber(expPreview) })}</b></div>
          <button type="button" className="primary-button" disabled={busy || expPreview <= 0} onClick={() => void confirmActivity()}><Check size={16}/> {busy ? t("Saving…") : t("Confirm activity")}</button>
        </> : <p className="camera-warning" role="alert">{t("No EXP is awarded. Retry with a clear camera view and a complete movement cycle.")}</p>}
        <button type="button" className="secondary-button" onClick={() => void retry()}><RotateCcw size={15}/> {t("Retry")}</button>
        <details className="cp-camera-details">
          <summary>{t("Recognition details")}</summary>
          <div className="camera-result">
            <span>{tFormat("Pose confidence {percent}% · usable frames {usable}/{total}", { percent: Math.round((resultSummary?.confidence ?? 0) * 100), usable: resultSummary?.usableFrames ?? 0, total: resultSummary?.totalFrames ?? 0 })}</span>
            {tracking ? <small>{tFormat("Tracking quality: {fps} analysed frames/s · pose model {latency} ms (95 %) · no pose {missing} · frozen {frozen}", { fps: formatLocaleNumber(tracking.effectiveFps, { maximumFractionDigits: 1 }), latency: formatLocaleNumber(tracking.p95InferenceMs, { maximumFractionDigits: 0 }), missing: tracking.missingPoseFrames, frozen: tracking.frozenFrames })}</small> : null}
            {exercise === "plank" && plankAnalysis && <small>{t(PLANK_ESTIMATE_NOTE)}</small>}
            {exercise === "plank" && plankAnalysis && <small>{tFormat("Unvalidated time: {seconds} s. Only validated hold time contributes to EXP.", { seconds: formatLocaleNumber(plankAnalysis.invalidSeconds, { maximumFractionDigits: 1 }) })}</small>}
          </div>
        </details>
      </div>}

      {stage === "diagnostic" && <div className="cp-camera-result">
        <div className="camera-result camera-diagnostic"><b>{t("Diagnostic result · no EXP")}</b><span>{exercise === "plank" ? tFormat("Estimated validated hold {seconds} s", { seconds: formatLocaleNumber(plankAnalysis?.validSeconds ?? 0, { maximumFractionDigits: 1 }) }) : tFormat("Detected {count} repetitions", { count: analysis?.repetitions ?? 0 })}</span>{(() => { const summary = exercise === "plank" ? plankAnalysis : analysis; if (!summary) return null; const shares = summary.perspective.shares; return <><small>{tFormat("Camera view: front {front}% · diagonal {diagonal}% · side {side}%", { front: Math.round(shares.front * 100), diagonal: Math.round(shares.diagonal * 100), side: Math.round(shares.side * 100) })}</small><small>{tFormat("Pose confidence {percent}% · usable frames {usable}/{total}", { percent: Math.round(summary.confidence * 100), usable: summary.usableFrames, total: summary.totalFrames })}</small><small>{tFormat("3D landmarks in {percent}% of usable frames · pose engine {delegate}", { percent: Math.round(summary.worldLandmarkRatio * 100), delegate: runtimeDelegate ?? "—" })}</small>{summary.warnings.map((warning) => <small key={warning}>{tSafe(warning)}</small>)}</>; })()}</div>
        <label className="field-label">{t("Optional: your own count for the comparison file")}<input type="number" min="0" max="500" step="0.1" inputMode="decimal" value={reported} onChange={(e) => setReported(e.target.value)} /></label>
        <label className="camera-consent"><input type="checkbox" checked={exportConsent} onChange={(e) => setExportConsent(e.target.checked)} /> {t("I agree that the body landmark history of this session is saved as a file on this device. It contains no video and is not uploaded.")}</label>
        <button type="button" className="primary-button" disabled={!exportConsent || !traceRef.current?.length} onClick={exportTrace}><Download size={16}/> {t("Export landmark file")}</button>
        <button type="button" className="secondary-button" onClick={() => void retry()}><RotateCcw size={15}/> {t("Retry")}</button>
      </div>}
      {diagnostic && (stage === "setup" || stage === "diagnostic") && <div className="camera-replay"><div className="field-label">{t("Replay a saved landmark file (stays on this device)")}<label className="cp-file-picker"><input type="file" className="cp-file-input" aria-label={t("Replay a saved landmark file (stays on this device)")} accept="application/json,.json" onChange={(e) => { setReplayName(e.target.files?.[0]?.name ?? ""); void replayFile(e.target.files?.[0]); }} /><span className="secondary-button" aria-hidden="true"><Upload size={15}/> {t("Choose file")}</span><span className="cp-file-name">{replayName || t("No file selected")}</span></label></div>{replayError && <div className="camera-warning" role="alert">{replayError}</div>}{replay && <div className="camera-result"><b>{replay.exercise === "plank" ? tFormat("Estimated validated hold {seconds} s", { seconds: formatLocaleNumber(replay.amount, { maximumFractionDigits: 1 }) }) : tFormat("Detected {count} repetitions", { count: replay.amount })}</b><small>{tFormat("Camera view: front {front}% · diagonal {diagonal}% · side {side}%", { front: Math.round(replay.analysis.perspective.shares.front * 100), diagonal: Math.round(replay.analysis.perspective.shares.diagonal * 100), side: Math.round(replay.analysis.perspective.shares.side * 100) })}</small>{replay.analysis.warnings.map((warning) => <small key={warning}>{tSafe(warning)}</small>)}</div>}</div>}
      {stage === "error" && <><div className="camera-warning cp-camera-error" role="alert"><TriangleAlert size={18} aria-hidden="true"/><span>{error}</span></div><button type="button" className="primary-button" disabled={startingCamera} onClick={() => void startCamera()}>{t("Retry camera")}</button></>}
    </div>
  </section></div>;
}

