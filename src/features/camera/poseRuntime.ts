import type { PoseLandmark, PoseWorldLandmark } from "./poseRecognition";

/** Pinned, lazy-loaded MediaPipe web runtime. Video frames are only analyzed locally. */
const TASKS_VERSION = "1.2.3";
const TASKS_MODULE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/vision_bundle.mjs`;
const TASKS_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/wasm`;
/** Unchanged reference model: MediaPipe Pose Landmarker Lite (float16). */
const POSE_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
/** Remembered on this device after a GPU failure, so later sessions start directly on the CPU. */
const GPU_DISABLED_KEY = "mylvl.pose.gpuDisabled";

export type PoseRuntimeState = "loading" | "ready" | "error";
export type PoseDelegate = "GPU" | "CPU";
export type PoseDetection = { landmarks: PoseLandmark[]; worldLandmarks: PoseWorldLandmark[] | null };
export type PoseRuntime = {
  readonly delegate: PoseDelegate;
  /** A GPU→CPU switch is in progress; frames meanwhile are unmonitored. */
  readonly switching: boolean;
  /** Completed in-session GPU→CPU switches. */
  readonly switches: number;
  detect(video: HTMLVideoElement, timestampMs: number): PoseDetection | null;
  close(): void;
};
type Landmarker = {
  detectForVideo(video: HTMLVideoElement | HTMLCanvasElement, timestampMs: number): { landmarks?: PoseLandmark[][]; worldLandmarks?: PoseWorldLandmark[][] };
  close(): void;
};
type VisionApi = {
  FilesetResolver: { forVisionTasks(path: string): Promise<unknown> };
  PoseLandmarker: { createFromOptions(files: unknown, options: Record<string, unknown>): Promise<Landmarker> };
};

function gpuDisabled() {
  try { return globalThis.localStorage?.getItem(GPU_DISABLED_KEY) === "1"; } catch { return false; }
}
function rememberGpuFailure() {
  try { globalThis.localStorage?.setItem(GPU_DISABLED_KEY, "1"); } catch { /* private mode: ignore */ }
}

/**
 * Chooses the GPU delegate when it works on this device and falls back to the CPU otherwise.
 * A GPU landmarker is only kept after it analysed one blank warm-up image without error; a
 * failure is remembered locally so later sessions skip the GPU attempt. Exported for tests.
 */
export async function createLandmarkerWithFallback(
  create: (delegate: PoseDelegate) => Promise<Landmarker>,
  warmUp: (landmarker: Landmarker) => void,
  options: { preferGpu: boolean; onGpuFailure?: () => void },
): Promise<{ landmarker: Landmarker; delegate: PoseDelegate }> {
  if (options.preferGpu) {
    let gpu: Landmarker | null = null;
    try {
      gpu = await create("GPU");
      warmUp(gpu);
      return { landmarker: gpu, delegate: "GPU" };
    } catch {
      try { gpu?.close(); } catch { /* already unusable */ }
      options.onGpuFailure?.();
    }
  }
  return { landmarker: await create("CPU"), delegate: "CPU" };
}

/** Upper bound for an in-session GPU→CPU switch; a slower switch ends the session. */
export const ENGINE_SWITCH_TIMEOUT_MS = 8000;
export const ENGINE_FAILED_MESSAGE = "The pose engine stopped working and could not be restarted. This session was discarded without EXP.";

/** The pose engine failed for good; the recording must be discarded (no partial credit). */
export class PoseEngineError extends Error {
  constructor() { super(ENGINE_FAILED_MESSAGE); this.name = "PoseEngineError"; }
}

/**
 * Runs the landmarker and, when the GPU delegate fails during a running session, switches to the
 * CPU delegate in a controlled way:
 * - the failed GPU landmarker is closed first (its WebGL context and buffers are released);
 * - while the CPU landmarker initialises, `switching` is true and detect() returns null; the
 *   caller records that time as unmonitored (no credit) and interrupts a repetition in progress;
 * - timestamps handed to MediaPipe keep increasing strictly across both instances;
 * - no camera image is analysed twice and no buffered result is replayed (no double counting);
 * - a CPU failure, a failing CPU initialisation or a switch longer than ENGINE_SWITCH_TIMEOUT_MS
 *   throws PoseEngineError, so the caller aborts with an understandable message.
 * Exported for fault-injection tests.
 */
export class FallbackPoseDetector<Source> {
  private landmarker: Landmarker | null;
  private currentDelegate: PoseDelegate;
  private readonly createCpu: () => Promise<Landmarker>;
  private readonly hooks: { onGpuFailure?: () => void; onDelegateChange?: (delegate: PoseDelegate) => void; now?: () => number; timeoutMs?: number };
  private lastTimestamp: number;
  private switchStartedAt: number | null = null;
  private failed = false;
  private closed = false;
  /** Number of completed GPU→CPU switches in this session. */
  switches = 0;

  constructor(
    initial: Landmarker, delegate: PoseDelegate, createCpu: () => Promise<Landmarker>,
    hooks: { onGpuFailure?: () => void; onDelegateChange?: (delegate: PoseDelegate) => void; now?: () => number; timeoutMs?: number; lastTimestamp?: number } = {},
  ) {
    this.landmarker = initial;
    this.currentDelegate = delegate;
    this.createCpu = createCpu;
    this.hooks = hooks;
    this.lastTimestamp = hooks.lastTimestamp ?? 0;
  }

  get delegate() { return this.currentDelegate; }
  /** True while the CPU engine is being started after a GPU failure (unmonitored time). */
  get switching() { return this.switchStartedAt !== null; }

  private now() { return this.hooks.now?.() ?? Date.now(); }

  private fail(): never {
    this.failed = true;
    this.switchStartedAt = null;
    const landmarker = this.landmarker;
    this.landmarker = null;
    try { landmarker?.close(); } catch { /* already unusable */ }
    throw new PoseEngineError();
  }

  detect(source: Source, timestampMs: number): PoseDetection | null {
    if (this.closed) return null;
    if (this.failed) throw new PoseEngineError();
    if (this.switchStartedAt !== null) {
      if (this.now() - this.switchStartedAt > (this.hooks.timeoutMs ?? ENGINE_SWITCH_TIMEOUT_MS)) this.fail();
      return null;
    }
    const landmarker = this.landmarker;
    if (!landmarker) return null;
    // MediaPipe requires strictly increasing timestamps, also across the GPU and CPU instances.
    const at = Math.max(Number.isFinite(timestampMs) ? timestampMs : 0, this.lastTimestamp + 1);
    this.lastTimestamp = at;
    let result;
    try {
      result = landmarker.detectForVideo(source as unknown as HTMLVideoElement, at);
    } catch {
      if (this.currentDelegate !== "GPU") this.fail();
      this.startCpuSwitch(landmarker);
      return null;
    }
    const landmarks = result.landmarks?.[0];
    if (!landmarks) return null;
    return { landmarks, worldLandmarks: result.worldLandmarks?.[0] ?? null };
  }

  private startCpuSwitch(gpu: Landmarker) {
    this.landmarker = null;
    try { gpu.close(); } catch { /* the GPU context may already be lost */ }
    this.hooks.onGpuFailure?.();
    this.switchStartedAt = this.now();
    let pending: Promise<Landmarker>;
    try { pending = this.createCpu(); } catch { pending = Promise.reject(new Error("cpu init")); }
    pending.then((cpu) => {
      if (this.closed || this.failed) { try { cpu.close(); } catch { /* ignore */ } return; }
      this.landmarker = cpu;
      this.currentDelegate = "CPU";
      this.switchStartedAt = null;
      this.switches++;
      this.hooks.onDelegateChange?.("CPU");
    }, () => {
      if (this.closed) return;
      this.failed = true;
      this.switchStartedAt = null;
    });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    const landmarker = this.landmarker;
    this.landmarker = null;
    landmarker?.close();
  }
}

export async function loadPoseRuntime(onState?: (state: PoseRuntimeState) => void, onDelegateChange?: (delegate: PoseDelegate) => void): Promise<PoseRuntime> {
  onState?.("loading");
  try {
    // @vite-ignore keeps the remote runtime out of the initial PWA bundle.
    const vision = await import(/* @vite-ignore */ TASKS_MODULE) as VisionApi;
    const files = await vision.FilesetResolver.forVisionTasks(TASKS_WASM);
    const create = (delegate: PoseDelegate) => vision.PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: POSE_MODEL, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    const { landmarker, delegate } = await createLandmarkerWithFallback(
      create,
      (candidate) => {
        const canvas = document.createElement("canvas");
        canvas.width = 64; canvas.height = 64;
        candidate.detectForVideo(canvas, 1);
      },
      { preferGpu: !gpuDisabled(), onGpuFailure: rememberGpuFailure },
    );
    const detector = new FallbackPoseDetector<HTMLVideoElement>(landmarker, delegate, () => create("CPU"), {
      onGpuFailure: rememberGpuFailure, onDelegateChange, now: () => performance.now(), lastTimestamp: 1,
    });
    onState?.("ready");
    return {
      get delegate() { return detector.delegate; },
      get switching() { return detector.switching; },
      get switches() { return detector.switches; },
      detect(video, timestampMs) {
        if (!detector.switching && video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;
        return detector.detect(video, timestampMs);
      },
      close() { detector.close(); },
    };
  } catch (error) {
    onState?.("error");
    throw error;
  }
}

export function stopCameraTracks(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((track) => track.stop());
}

export const CAMERA_RECORDING_LIMIT_SECONDS = 90;
