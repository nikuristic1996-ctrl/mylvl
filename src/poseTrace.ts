/**
 * Private diagnostic and replay mode for the camera recognizer (mylvl-pose-v3).
 *
 * A trace holds only body landmark coordinates per analysed frame (image: x, y, visibility;
 * world: x, y, z in metres), relative timestamps and technical metadata. It never contains video,
 * images, user IDs, account data or absolute times. Traces live in memory on the device; the app
 * exports one only after explicit consent, as a local file download. Nothing is uploaded.
 */
import { ExerciseRepRecognizer, type ExerciseKind, type PoseAnalysis, type PoseFrame } from "./poseRecognition.ts";
import { PlankHoldRecognizer, type PlankAnalysis } from "./plankRecognition.ts";
import { CAMERA_VALIDATION_VERSION } from "../supabase/functions/_shared/cameraValidation.ts";

export const POSE_TRACE_FORMAT = "mylvl-pose-trace";
export const POSE_TRACE_VERSION = 1;
/** 90 s at up to 15 analysed frames per second, with headroom. */
export const POSE_TRACE_MAX_FRAMES = 2400;
export const POSE_TRACE_MAX_BYTES = 12 * 1024 * 1024;
/** Import plausibility limits (a live recording lasts at most 90 s; generous headroom). */
const MAX_TRACE_TIME_MS = 10 * 60 * 1000;
const MIN_IMAGE_SIDE = 16;
const MAX_IMAGE_SIDE = 8192;
/** Normalised image coordinates: MediaPipe may report points slightly outside the frame. */
const IMAGE_COORD_MIN = -1;
const IMAGE_COORD_MAX = 2;
/** World landmarks are metres around the hip centre. */
const MAX_WORLD_METRES = 10;
const MAX_INFERENCE_MS = 10_000;
const MAX_REPORTED_AMOUNT = 10_000;
const EXERCISES: ExerciseKind[] = ["pushups", "squats", "situps", "plank"];

/** One analysed frame: `lm` = [x, y, visibility] × 33, `wl` = [x, y, z] × 33 (optional). */
export type PoseTraceFrame =
  | { t: number; w: number; h: number; inf?: number; lm: number[][]; wl?: number[][] }
  | { t: number; missing: true }
  | { t: number; frozen: true };
export type PoseTrace = {
  format: typeof POSE_TRACE_FORMAT;
  version: typeof POSE_TRACE_VERSION;
  exercise: ExerciseKind;
  recognizerVersion: string;
  modelVersion: string;
  delegate: "GPU" | "CPU" | null;
  /** Optional count/seconds the user entered for comparison (never sent anywhere). */
  reportedAmount: number | null;
  frames: PoseTraceFrame[];
};

const clamp = (value: number, min: number, max: number) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
const round = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Bounded in-memory recorder; drops nothing silently — `truncated` tells when the limit was hit. */
export class PoseTraceRecorder {
  private readonly frames: PoseTraceFrame[] = [];
  private origin: number | null = null;
  truncated = false;
  private readonly exercise: ExerciseKind;

  constructor(exercise: ExerciseKind) { this.exercise = exercise; }

  get length() { return this.frames.length; }

  private relative(timestampMs: number) {
    if (this.origin === null) this.origin = timestampMs;
    return round(timestampMs - this.origin, 1);
  }

  private push(frame: PoseTraceFrame) {
    if (this.frames.length >= POSE_TRACE_MAX_FRAMES) { this.truncated = true; return; }
    this.frames.push(frame);
  }

  recordFrame(frame: PoseFrame) {
    if (!Number.isFinite(frame.timestampMs)) return;
    // Exported traces must pass the import checks: an unusable image is stored as a missing frame,
    // coordinates are clamped to the accepted ranges (the recognizer ignores such points anyway).
    if (!(frame.width >= MIN_IMAGE_SIDE && frame.width <= MAX_IMAGE_SIDE && frame.height >= MIN_IMAGE_SIDE && frame.height <= MAX_IMAGE_SIDE)
      || frame.landmarks.length < 29 || frame.landmarks.length > 33) { this.recordMissing(frame.timestampMs); return; }
    const image = (v: number) => clamp(v, IMAGE_COORD_MIN, IMAGE_COORD_MAX);
    const metres = (v: number) => clamp(v, -MAX_WORLD_METRES, MAX_WORLD_METRES);
    const lm = frame.landmarks.map((p) => [round(image(p.x), 5), round(image(p.y), 5), round(clamp(p.visibility ?? p.presence ?? 0, 0, 1), 3)]);
    const world = frame.worldLandmarks && frame.worldLandmarks.length === frame.landmarks.length ? frame.worldLandmarks : null;
    const wl = world?.map((p) => [round(metres(p.x), 4), round(metres(p.y), 4), round(metres(p.z), 4)]);
    this.push({
      t: this.relative(frame.timestampMs), w: frame.width, h: frame.height,
      ...(frame.inferenceMs !== undefined && Number.isFinite(frame.inferenceMs) ? { inf: round(clamp(frame.inferenceMs, 0, MAX_INFERENCE_MS), 1) } : {}),
      lm, ...(wl ? { wl } : {}),
    });
  }

  recordMissing(timestampMs: number) {
    if (Number.isFinite(timestampMs)) this.push({ t: this.relative(timestampMs), missing: true });
  }

  recordFrozen(timestampMs: number) {
    if (Number.isFinite(timestampMs)) this.push({ t: this.relative(timestampMs), frozen: true });
  }

  toTrace(meta: { modelVersion: string; delegate: "GPU" | "CPU" | null; reportedAmount?: number | null }): PoseTrace {
    return {
      format: POSE_TRACE_FORMAT, version: POSE_TRACE_VERSION, exercise: this.exercise,
      recognizerVersion: CAMERA_VALIDATION_VERSION, modelVersion: meta.modelVersion, delegate: meta.delegate,
      reportedAmount: meta.reportedAmount ?? null, frames: [...this.frames],
    };
  }
}

export function serializePoseTrace(trace: PoseTrace): string { return JSON.stringify(trace); }

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const TRACE_ERRORS = {
  size: "The trace file is too large.",
  json: "The trace file is not valid JSON.",
  foreign: "This is not a MYLVL pose trace.",
  exercise: "The trace has an unknown exercise.",
  frames: "The trace has no valid frames.",
  order: "The trace frames are not in time order.",
  frame: "The trace contains an invalid frame.",
} as const;

const inRange = (value: unknown, min: number, max: number): value is number => finite(value) && value >= min && value <= max;
const points = (value: unknown, check: (point: unknown[]) => boolean) => Array.isArray(value) && value.length >= 29 && value.length <= 33
  && value.every((point) => Array.isArray(point) && point.length === 3 && check(point));
const imagePoint = (p: unknown[]) => inRange(p[0], IMAGE_COORD_MIN, IMAGE_COORD_MAX) && inRange(p[1], IMAGE_COORD_MIN, IMAGE_COORD_MAX) && inRange(p[2], 0, 1);
const worldPoint = (p: unknown[]) => p.every((v) => inRange(v, -MAX_WORLD_METRES, MAX_WORLD_METRES));

/** UTF-8 size of a string, without allocating a copy. */
function utf8Bytes(text: string) {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) { bytes += 4; i++; }
    else bytes += 3;
    if (bytes > POSE_TRACE_MAX_BYTES) break;
  }
  return bytes;
}

/**
 * Strict parser for imported traces (untrusted local files; nothing is fetched or uploaded and no
 * EXP path exists). Rejects: more than 12 MiB or 2,400 frames, timestamps that are not finite,
 * negative, beyond 10 min or not strictly increasing, implausible image sizes, non-finite or
 * out-of-range coordinates/visibility, and oversized world coordinates. Error messages are fixed
 * texts that never echo file content.
 */
export function parsePoseTrace(text: string): { ok: true; trace: PoseTrace } | { ok: false; error: string } {
  const fail = (key: keyof typeof TRACE_ERRORS) => ({ ok: false as const, error: TRACE_ERRORS[key] });
  if (typeof text !== "string" || text.length > POSE_TRACE_MAX_BYTES || utf8Bytes(text) > POSE_TRACE_MAX_BYTES) return fail("size");
  let data: unknown;
  try { data = JSON.parse(text); } catch { return fail("json"); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return fail("foreign");
  const item = data as Record<string, unknown>;
  if (item.format !== POSE_TRACE_FORMAT || item.version !== POSE_TRACE_VERSION) return fail("foreign");
  if (!EXERCISES.includes(item.exercise as ExerciseKind)) return fail("exercise");
  if (!Array.isArray(item.frames) || item.frames.length === 0 || item.frames.length > POSE_TRACE_MAX_FRAMES) return fail("frames");
  const frames: PoseTraceFrame[] = [];
  let last = -Infinity;
  for (const value of item.frames as unknown[]) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return fail("frame");
    const raw = value as Record<string, unknown>;
    if (!inRange(raw.t, 0, MAX_TRACE_TIME_MS)) return fail("frame");
    if (raw.t <= last) return fail("order");
    last = raw.t;
    if (raw.missing === true) { frames.push({ t: raw.t, missing: true }); continue; }
    if (raw.frozen === true) { frames.push({ t: raw.t, frozen: true }); continue; }
    const lm = raw.lm, wl = raw.wl;
    if (!inRange(raw.w, MIN_IMAGE_SIDE, MAX_IMAGE_SIDE) || !inRange(raw.h, MIN_IMAGE_SIDE, MAX_IMAGE_SIDE)
      || !points(lm, imagePoint) || (wl !== undefined && (!points(wl, worldPoint) || (wl as unknown[]).length !== (lm as unknown[]).length))
      || (raw.inf !== undefined && !inRange(raw.inf, 0, MAX_INFERENCE_MS))) {
      return fail("frame");
    }
    frames.push({
      t: raw.t, w: raw.w, h: raw.h, ...(raw.inf !== undefined ? { inf: raw.inf as number } : {}),
      lm: (lm as number[][]).map((p) => [p[0], p[1], p[2]]), ...(wl ? { wl: (wl as number[][]).map((p) => [p[0], p[1], p[2]]) } : {}),
    });
  }
  return {
    ok: true,
    trace: {
      format: POSE_TRACE_FORMAT, version: POSE_TRACE_VERSION, exercise: item.exercise as ExerciseKind,
      recognizerVersion: typeof item.recognizerVersion === "string" ? item.recognizerVersion.slice(0, 40) : "unknown",
      modelVersion: typeof item.modelVersion === "string" ? item.modelVersion.slice(0, 60) : "unknown",
      delegate: item.delegate === "GPU" || item.delegate === "CPU" ? item.delegate : null,
      reportedAmount: inRange(item.reportedAmount, 0, MAX_REPORTED_AMOUNT) ? item.reportedAmount : null,
      frames,
    },
  };
}

/** Converts a trace frame back to the recognizer input (timestamps start at 1 s). */
export function traceFrameToPoseFrame(frame: PoseTraceFrame): PoseFrame | null {
  if (!("lm" in frame)) return null;
  return {
    timestampMs: frame.t + 1000, width: frame.w, height: frame.h,
    ...(frame.inf !== undefined ? { inferenceMs: frame.inf } : {}),
    landmarks: frame.lm.map(([x, y, visibility]) => ({ x, y, visibility })),
    worldLandmarks: frame.wl ? frame.wl.map(([x, y, z], index) => ({ x, y, z, visibility: frame.lm[index]?.[2] ?? 0 })) : null,
  };
}

export type ReplayResult =
  | { exercise: "plank"; analysis: PlankAnalysis; amount: number }
  | { exercise: Exclude<ExerciseKind, "plank">; analysis: PoseAnalysis; amount: number };

/** Runs the current recognizer on a recorded trace, exactly like a live session (no EXP, no network). */
export function replayPoseTrace(trace: PoseTrace): ReplayResult {
  const first = trace.frames[0]?.t ?? 0;
  const lastFrame = trace.frames.at(-1)?.t ?? 0;
  const seconds = Math.max(0, (lastFrame - first) / 1000);
  if (trace.exercise === "plank") {
    const recognizer = new PlankHoldRecognizer();
    for (const frame of trace.frames) {
      const pose = traceFrameToPoseFrame(frame);
      if (pose) recognizer.process(pose);
      else if ("missing" in frame) recognizer.missingFrame(frame.t + 1000);
      else recognizer.missingFrame();
    }
    const analysis = recognizer.finish(seconds);
    return { exercise: "plank", analysis, amount: analysis.validSeconds };
  }
  const recognizer = new ExerciseRepRecognizer(trace.exercise);
  for (const frame of trace.frames) {
    const pose = traceFrameToPoseFrame(frame);
    if (pose) recognizer.process(pose);
    else if ("missing" in frame) recognizer.missingFrame(frame.t + 1000);
    else recognizer.frozenFrame();
  }
  const analysis = recognizer.finish(seconds);
  return { exercise: trace.exercise, analysis, amount: analysis.repetitions };
}
