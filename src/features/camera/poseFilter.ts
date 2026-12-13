/**
 * Timestamp-based temporal smoothing for pose landmarks (mylvl-pose-v3).
 *
 * The One-Euro filter (Casiez, Roussel & Vogel, CHI 2012) is a low-pass filter whose cutoff
 * rises with the signal speed: at rest it removes landmark jitter, during fast movements it
 * follows with little lag. It works on real time differences, so slow devices (few samples per
 * second) are smoothed less instead of being delayed. It never creates samples: every output
 * belongs to one observed camera frame.
 */
type Point2 = { x: number; y: number; visibility?: number; presence?: number };
type Point3 = { x: number; y: number; z: number; visibility?: number; presence?: number };

function smoothingFactor(dtSeconds: number, cutoffHz: number) {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSeconds);
}

export class OneEuroFilter {
  private value: number | null = null;
  private derivative = 0;
  private lastMs: number | null = null;

  private readonly minCutoffHz: number;
  private readonly beta: number;
  private readonly derivativeCutoffHz: number;

  constructor(minCutoffHz = 1.5, beta = 0, derivativeCutoffHz = 1) {
    this.minCutoffHz = minCutoffHz;
    this.beta = beta;
    this.derivativeCutoffHz = derivativeCutoffHz;
  }

  filter(value: number, timestampMs: number): number {
    if (!Number.isFinite(value)) return value;
    if (this.value === null || this.lastMs === null || !(timestampMs > this.lastMs)) {
      this.value = value;
      this.derivative = 0;
      this.lastMs = timestampMs;
      return value;
    }
    const dt = (timestampMs - this.lastMs) / 1000;
    const rawDerivative = (value - this.value) / dt;
    this.derivative += smoothingFactor(dt, this.derivativeCutoffHz) * (rawDerivative - this.derivative);
    const cutoff = this.minCutoffHz + this.beta * Math.abs(this.derivative);
    this.value += smoothingFactor(dt, cutoff) * (value - this.value);
    this.lastMs = timestampMs;
    return this.value;
  }

  reset() { this.value = null; this.derivative = 0; this.lastMs = null; }
}

/** After this gap without samples every filter restarts: no movement is interpolated across it. */
export const SMOOTHING_RESET_GAP_MS = 1000;
const REAPPEAR_VISIBILITY = 0.5;

/**
 * Smooths image landmarks (normalised coordinates) and MediaPipe world landmarks (metres).
 * Visibility values are passed through unchanged. A landmark that was not visible and becomes
 * visible again restarts its filter, so an extrapolated position never leaks into a visible one.
 */
export class LandmarkSmoother {
  private image: OneEuroFilter[][] = [];
  private world: OneEuroFilter[][] = [];
  private wasVisible: boolean[] = [];
  private lastMs: number | null = null;

  private readonly imageParams: [number, number];
  private readonly worldParams: [number, number];

  constructor(imageParams: [number, number] = [1.5, 8], worldParams: [number, number] = [1.5, 5]) {
    this.imageParams = imageParams;
    this.worldParams = worldParams;
  }

  smooth<L extends Point2, W extends Point3>(landmarks: L[], world: W[] | null | undefined, timestampMs: number): { landmarks: L[]; world: W[] | null } {
    if (this.lastMs === null || timestampMs - this.lastMs > SMOOTHING_RESET_GAP_MS || timestampMs <= this.lastMs) this.reset();
    this.lastMs = timestampMs;
    const smoothedImage = landmarks.map((point, index) => {
      const visible = (point.visibility ?? point.presence ?? 0) >= REAPPEAR_VISIBILITY;
      const filters = this.image[index] ??= [new OneEuroFilter(...this.imageParams), new OneEuroFilter(...this.imageParams)];
      const worldFilters = this.world[index] ??= [0, 1, 2].map(() => new OneEuroFilter(...this.worldParams));
      if (visible && this.wasVisible[index] === false) { filters.forEach((f) => f.reset()); worldFilters.forEach((f) => f.reset()); }
      this.wasVisible[index] = visible;
      return { ...point, x: filters[0].filter(point.x, timestampMs), y: filters[1].filter(point.y, timestampMs) };
    });
    const smoothedWorld = world ? world.map((point, index) => {
      const filters = this.world[index] ??= [0, 1, 2].map(() => new OneEuroFilter(...this.worldParams));
      return { ...point, x: filters[0].filter(point.x, timestampMs), y: filters[1].filter(point.y, timestampMs), z: filters[2].filter(point.z, timestampMs) };
    }) : null;
    return { landmarks: smoothedImage, world: smoothedWorld };
  }

  reset() {
    this.image = [];
    this.world = [];
    this.wasVisible = [];
    this.lastMs = null;
  }
}
