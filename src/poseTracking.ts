/**
 * Shared, model-independent helpers for the local pose recognizers (mylvl-pose-v2).
 * Nothing here talks to the camera or the network; it only measures frames that the
 * recognizers already received, so tracking quality can be reported and validated.
 */
export type TrackingPoint = { x: number; y: number; visibility?: number; presence?: number };

export type TrackingQuality = {
  totalFrames: number;
  usableFrames: number;
  missingPoseFrames: number;
  frozenFrames: number;
  /** Median spacing of fresh analysis samples in milliseconds (0 when unknown). */
  medianFrameIntervalMs: number;
  p95FrameIntervalMs: number;
  /** Fresh analysis samples per second derived from the median spacing. */
  effectiveFps: number;
  /** Median and 95th percentile of the per-frame pose inference time (0 when not measured). */
  medianInferenceMs: number;
  p95InferenceMs: number;
};

export function landmarkVisibility(landmark: TrackingPoint | undefined): number {
  if (!landmark || !Number.isFinite(landmark.x) || !Number.isFinite(landmark.y)) return 0;
  return Math.max(0, Math.min(1, landmark.visibility ?? landmark.presence ?? 0));
}

export function insideFrame(landmark: TrackingPoint): boolean {
  return landmark.x >= 0.01 && landmark.x <= 0.99 && landmark.y >= 0.01 && landmark.y <= 0.99;
}

/** Acute angle (0–90°) between the line a→b and the image horizontal. */
export function angleFromHorizontal(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.atan2(Math.abs(b.y - a.y), Math.abs(b.x - a.x)) * 180 / Math.PI;
}

export function percentile(values: number[], fraction: number): number {
  if (!values.length) return 0;
  const ordered = [...values].sort((a, b) => a - b);
  const index = Math.min(ordered.length - 1, Math.max(0, Math.ceil(fraction * ordered.length) - 1));
  return ordered[index];
}

/**
 * A real camera never yields bit-identical landmarks for two fresh images. Identical
 * coordinates therefore mean the image (or the model output) froze and carry no new
 * information about the body.
 */
export class FrozenPoseDetector {
  private previous: string | null = null;
  isFrozen(landmarks: TrackingPoint[]): boolean {
    const signature = landmarks.map((item) => `${item.x},${item.y}`).join(";");
    const frozen = this.previous !== null && signature === this.previous;
    this.previous = signature;
    return frozen;
  }
  reset() { this.previous = null; }
}

const MAX_TRACKED_SAMPLES = 2000;

/** Collects sample spacing and inference latency; bounded so long sessions stay small. */
export class TrackingStats {
  private lastSampleAt: number | null = null;
  private intervals: number[] = [];
  private latencies: number[] = [];
  missingPoseFrames = 0;
  frozenFrames = 0;

  recordSample(timestampMs: number | undefined, inferenceMs?: number) {
    if (timestampMs !== undefined && Number.isFinite(timestampMs)) {
      if (this.lastSampleAt !== null && timestampMs > this.lastSampleAt && this.intervals.length < MAX_TRACKED_SAMPLES) {
        this.intervals.push(timestampMs - this.lastSampleAt);
      }
      if (this.lastSampleAt === null || timestampMs > this.lastSampleAt) this.lastSampleAt = timestampMs;
    }
    if (inferenceMs !== undefined && Number.isFinite(inferenceMs) && inferenceMs >= 0 && this.latencies.length < MAX_TRACKED_SAMPLES) {
      this.latencies.push(inferenceMs);
    }
  }

  /** Median of the most recent sample spacings (used for device-adaptive limits). */
  recentMedianInterval(window = 15): number | null {
    if (this.intervals.length < 5) return null;
    return percentile(this.intervals.slice(-window), 0.5);
  }

  summary(totalFrames: number, usableFrames: number): TrackingQuality {
    const median = percentile(this.intervals, 0.5);
    return {
      totalFrames, usableFrames,
      missingPoseFrames: this.missingPoseFrames,
      frozenFrames: this.frozenFrames,
      medianFrameIntervalMs: Math.round(median * 10) / 10,
      p95FrameIntervalMs: Math.round(percentile(this.intervals, 0.95) * 10) / 10,
      effectiveFps: median > 0 ? Math.round(10_000 / median) / 10 : 0,
      medianInferenceMs: Math.round(percentile(this.latencies, 0.5) * 10) / 10,
      p95InferenceMs: Math.round(percentile(this.latencies, 0.95) * 10) / 10,
    };
  }
}
