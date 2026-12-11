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

export async function loadPoseRuntime(onState?: (state: PoseRuntimeState) => void): Promise<PoseRuntime> {
  onState?.("loading");
  try {
    // @vite-ignore keeps the remote runtime out of the initial PWA bundle.
    const vision = await import(/* @vite-ignore */ TASKS_MODULE) as VisionApi;
    const files = await vision.FilesetResolver.forVisionTasks(TASKS_WASM);
    let lastTimestamp = 0;
    const { landmarker: initial, delegate: initialDelegate } = await createLandmarkerWithFallback(
      (delegate) => vision.PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: POSE_MODEL, delegate },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }),
      (candidate) => {
        const canvas = document.createElement("canvas");
        canvas.width = 64; canvas.height = 64;
        lastTimestamp = 1;
        candidate.detectForVideo(canvas, lastTimestamp);
      },
      { preferGpu: !gpuDisabled(), onGpuFailure: rememberGpuFailure },
    );
    const landmarker = initial;
    const delegate = initialDelegate;
    onState?.("ready");
    let closed = false;
    return {
      delegate,
      detect(video, timestampMs) {
        if (closed || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;
        // MediaPipe requires strictly increasing timestamps.
        const at = Math.max(timestampMs, lastTimestamp + 1);
        lastTimestamp = at;
        let result;
        try {
          result = landmarker.detectForVideo(video, at);
        } catch (error) {
          if (delegate !== "GPU") throw error;
          // GPU failed during the session: remember it; the caller discards this session.
          rememberGpuFailure();
          throw error;
        }
        const landmarks = result.landmarks?.[0];
        if (!landmarks) return null;
        return { landmarks, worldLandmarks: result.worldLandmarks?.[0] ?? null };
      },
      close() {
        if (closed) return;
        closed = true;
        landmarker.close();
      },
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
