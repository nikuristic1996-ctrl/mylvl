/**
 * One repetition counter for every camera perspective (mylvl-pose-v3).
 *
 * Each exercise measures several movement cues (e.g. thigh verticality, hip-to-ankle distance,
 * 3D knee angle). Every cue is normalised against the person's own rest position (calibrated
 * baseline) and an expected range, then all available cues are fused into ONE progress signal
 * with confidence- and perspective-dependent weights. A single hysteresis state machine counts on
 * that signal, so parallel measurement methods can never count the same repetition twice.
 *
 * Integrity rules:
 * - Only observed frames move the signal; a gap without usable frames longer than
 *   MAX_EVIDENCE_GAP_MS aborts the current cycle (no repetition is invented across it).
 * - A repetition needs a real peak in observed frames, enough primary (non-auxiliary) evidence
 *   and, where an exercise defines one, evidence from a required cue group.
 * - Ranges adapt to the person only downwards and never below ADAPTIVE_RANGE_FLOOR of the
 *   default, so tiny movements can never be counted.
 */
export type CueMode = "grow" | "shrink" | "shrinkRatio";
export type CueSpec = {
  id: string;
  mode: CueMode;
  /** Expected excursion of a typical repetition in the cue's unit (ratio, degrees, body scale). */
  range: number;
  /** Primary cues can carry a repetition; auxiliary cues only support it. */
  primary: boolean;
  /** Cues in a group: if the group was observed during a cycle, one of them must reach GROUP_PEAK_MIN. */
  group?: string;
};
export type CueSample = { id: string; value: number; weight: number };
export type CycleEvent = "started" | "counted" | "partial" | "aborted" | null;
export type SignalPhase = "find-start" | "ready" | "lowering" | "bottom" | "rising";
export type SignalUpdate = {
  phase: SignalPhase; signal: number | null; event: CycleEvent; fault: string | null;
  /** A new cycle was opened in the same update (valley re-arm): per-cycle state must restart. */
  restarted?: boolean;
};

export const START_LEVEL = 0.3;
export const PEAK_LEVEL = 0.5;
export const END_LEVEL = 0.2;
export const PRIMARY_PEAK_MIN = 0.4;
export const GROUP_PEAK_MIN = 0.35;
export const MAX_EVIDENCE_GAP_MS = 1500;
export const ADAPTIVE_RANGE_FLOOR = 0.8;
const REST_TRACK_LEVEL = 0.25;
/**
 * Valley re-arm: when the rest position drifts during a set (camera nudged, body shifted on the
 * mat), the signal may never fall below END_LEVEL again. A clear return (valley at most
 * VALLEY_MAX and at most VALLEY_PEAK_RATIO of the cycle peak) followed by a new rise of at least
 * START_LEVEL ends the cycle at the valley, and the valley becomes the new rest baseline.
 * Requires a plausible rest posture at the valley and real movement in both directions, so it
 * cannot invent repetitions from noise.
 */
export const VALLEY_MAX = 0.45;
export const VALLEY_PEAK_RATIO = 0.3;

export class RepSignalCounter {
  private readonly specs = new Map<string, CueSpec>();
  private readonly baselines = new Map<string, number>();
  private readonly ranges = new Map<string, number>();
  private readonly excursions = new Map<string, number[]>();
  private state: "find-start" | "ready" | "active" = "find-start";
  private peakReached = false;
  private cycleStartMs = 0;
  private lastEvidenceMs: number | null = null;
  private cuePeaks = new Map<string, number>();
  private primaryPeak = 0;
  private lastSignal: number | null = null;
  private cyclePeakSignal = 0;
  private valley: { signal: number; timestampMs: number; values: Map<string, number> } | null = null;
  reps = 0;

  private readonly limits: { minRepMs: number; maxRepMs: number };

  constructor(specs: CueSpec[], limits: { minRepMs: number; maxRepMs: number }) {
    this.limits = limits;
    for (const spec of specs) { this.specs.set(spec.id, spec); this.ranges.set(spec.id, spec.range); }
  }

  get active() { return this.state === "active"; }
  get phase(): SignalPhase {
    if (this.state !== "active") return this.state;
    if (!this.peakReached) return "lowering";
    return (this.lastSignal ?? 0) >= PEAK_LEVEL - 0.1 ? "bottom" : "rising";
  }
  /** Current expected range per cue (after adaptation), for diagnostics. */
  rangeOf(id: string) { return this.ranges.get(id); }
  /** Peak normalised progress of one cue in the running cycle (for exercise-specific checks). */
  cyclePeakOf(id: string) { return this.cuePeaks.get(id); }
  baselineOf(id: string) { return this.baselines.get(id); }

  private progress(spec: CueSpec, value: number, baseline: number) {
    const range = this.ranges.get(spec.id) ?? spec.range;
    if (spec.mode === "grow") return (value - baseline) / range;
    if (spec.mode === "shrink") return (baseline - value) / range;
    return baseline > 0 ? (1 - value / baseline) / range : 0;
  }

  private fuse(samples: CueSample[]) {
    let sum = 0, weight = 0, primarySum = 0, primaryWeight = 0;
    const perCue: { spec: CueSpec; p: number; sample: CueSample }[] = [];
    for (const sample of samples) {
      const spec = this.specs.get(sample.id);
      const baseline = this.baselines.get(sample.id);
      if (!spec || baseline === undefined || !(sample.weight > 0) || !Number.isFinite(sample.value)) continue;
      const p = Math.max(-1, Math.min(2, this.progress(spec, sample.value, baseline)));
      perCue.push({ spec, p, sample });
      sum += p * sample.weight; weight += sample.weight;
      if (spec.primary) { primarySum += p * sample.weight; primaryWeight += sample.weight; }
    }
    return {
      signal: weight > 0 ? sum / weight : null,
      primary: primaryWeight > 0 ? primarySum / primaryWeight : null,
      perCue,
    };
  }

  /**
   * Ends a repetition in progress without counting it (e.g. the pose engine was restarted and the
   * movement was not observed throughout). Returns true when a cycle was dropped.
   */
  interrupt(): boolean {
    const wasActive = this.state === "active";
    if (wasActive) this.state = "find-start";
    this.peakReached = false;
    this.valley = null;
    return wasActive;
  }

  /** Records that a fresh frame carried no usable evidence (used for the evidence-gap rule). */
  noEvidence(timestampMs: number): SignalUpdate {
    if (this.state === "active" && this.lastEvidenceMs !== null && timestampMs - this.lastEvidenceMs > MAX_EVIDENCE_GAP_MS) {
      this.state = "find-start";
      return { phase: this.phase, signal: null, event: "aborted", fault: null };
    }
    return { phase: this.phase, signal: null, event: null, fault: null };
  }

  /**
   * @param gate.rest the exercise's rest posture is plausible (e.g. standing upright): calibrates baselines.
   * @param gate.start a repetition may start from this posture (e.g. not standing for push-ups).
   * @param cycleCheck exercise-specific check run just before counting; returns a fault text or null.
   */
  update(samples: CueSample[], timestampMs: number, gate: { rest: boolean; start: boolean }, cycleCheck?: () => string | null): SignalUpdate {
    const restOk = gate.rest;
    const usable = samples.filter((s) => s.weight > 0 && Number.isFinite(s.value) && this.specs.has(s.id));
    const hasPrimary = usable.some((s) => this.specs.get(s.id)?.primary);
    if (!hasPrimary) return this.noEvidence(timestampMs);
    if (this.state === "active" && this.lastEvidenceMs !== null && timestampMs - this.lastEvidenceMs > MAX_EVIDENCE_GAP_MS) {
      this.state = "find-start";
      this.lastEvidenceMs = timestampMs;
      return { phase: this.phase, signal: null, event: "aborted", fault: null };
    }
    this.lastEvidenceMs = timestampMs;

    if (this.state === "find-start") {
      if (!restOk) return { phase: this.phase, signal: null, event: null, fault: null };
      for (const sample of usable) this.baselines.set(sample.id, sample.value);
      this.state = "ready";
      this.lastSignal = 0;
      return { phase: this.phase, signal: 0, event: null, fault: null };
    }

    let fused = this.fuse(usable);
    if (this.state === "ready") {
      // Calibrate: cues seen for the first time at rest get their baseline now; known baselines
      // follow the rest position (fast towards a more extended rest, slowly otherwise).
      const signalNow = fused.signal ?? 0;
      for (const sample of usable) {
        const spec = this.specs.get(sample.id)!;
        const baseline = this.baselines.get(sample.id);
        if (baseline === undefined) {
          if (restOk && signalNow < 0.15) this.baselines.set(sample.id, sample.value);
          continue;
        }
        if (!restOk) continue;
        const p = this.progress(spec, sample.value, baseline);
        if (p < 0) this.baselines.set(sample.id, baseline + 0.5 * (sample.value - baseline));
        else if (p < REST_TRACK_LEVEL) this.baselines.set(sample.id, baseline + 0.05 * (sample.value - baseline));
      }
      fused = this.fuse(usable);
      this.lastSignal = fused.signal;
      if (gate.start && fused.signal !== null && fused.signal >= START_LEVEL) {
        this.state = "active";
        this.peakReached = false;
        this.cycleStartMs = timestampMs;
        this.cuePeaks = new Map();
        this.primaryPeak = 0;
        this.cyclePeakSignal = fused.signal;
        this.valley = null;
        this.trackPeaks(fused);
        if (fused.signal >= PEAK_LEVEL) this.peakReached = true;
        return { phase: this.phase, signal: fused.signal, event: "started", fault: null };
      }
      return { phase: this.phase, signal: fused.signal, event: null, fault: null };
    }

    // Active cycle.
    this.lastSignal = fused.signal;
    if (fused.signal === null) return { phase: this.phase, signal: null, event: null, fault: null };
    this.trackPeaks(fused);
    if (timestampMs - this.cycleStartMs > this.limits.maxRepMs) {
      this.state = "find-start";
      return { phase: this.phase, signal: fused.signal, event: "partial", fault: null };
    }
    if (fused.signal >= PEAK_LEVEL) this.peakReached = true;
    if (fused.signal > END_LEVEL) {
      const rearm = this.valleyRearm(fused.signal, usable, timestampMs, restOk, cycleCheck);
      if (rearm) return rearm;
      return { phase: this.phase, signal: fused.signal, event: null, fault: null };
    }

    this.state = "ready";
    if (!this.peakReached) return { phase: this.phase, signal: fused.signal, event: "partial", fault: null };
    const fault = this.cycleFault(timestampMs) ?? cycleCheck?.() ?? null;
    if (fault !== null) return { phase: this.phase, signal: fused.signal, event: "partial", fault: fault || null };
    this.reps++;
    this.adaptRanges();
    return { phase: this.phase, signal: fused.signal, event: "counted", fault: null };
  }

  private valleyRearm(signal: number, usable: CueSample[], timestampMs: number, restOk: boolean, cycleCheck?: () => string | null): SignalUpdate | null {
    if (!this.peakReached) return null;
    if (this.valley === null || signal < this.valley.signal) {
      // Remember the lowest point after the peak (only when the posture there is a plausible rest).
      if (signal < this.cyclePeakSignal && restOk) {
        this.valley = { signal, timestampMs, values: new Map(usable.map((sample) => [sample.id, sample.value])) };
      }
      return null;
    }
    const valley = this.valley;
    if (valley.signal > VALLEY_MAX || valley.signal > VALLEY_PEAK_RATIO * this.cyclePeakSignal || signal - valley.signal < START_LEVEL) return null;
    // The previous repetition ended at the valley.
    const fault = this.cycleFault(valley.timestampMs) ?? cycleCheck?.() ?? null;
    if (fault === null) { this.reps++; this.adaptRanges(); }
    for (const [id, value] of valley.values) if (this.baselines.has(id)) this.baselines.set(id, value);
    // The new movement has already started: open the next cycle from the valley.
    const fused = this.fuse(usable);
    this.state = "active";
    this.peakReached = (fused.signal ?? 0) >= PEAK_LEVEL;
    this.cycleStartMs = valley.timestampMs;
    this.cuePeaks = new Map();
    this.primaryPeak = 0;
    this.cyclePeakSignal = fused.signal ?? 0;
    this.valley = null;
    this.lastSignal = fused.signal;
    this.trackPeaks(fused);
    return { phase: this.phase, signal: fused.signal, event: fault === null ? "counted" : "partial", fault: fault || null, restarted: true };
  }

  private trackPeaks(fused: ReturnType<RepSignalCounter["fuse"]>) {
    if (fused.signal !== null) this.cyclePeakSignal = Math.max(this.cyclePeakSignal, fused.signal);
    if (fused.primary !== null) this.primaryPeak = Math.max(this.primaryPeak, fused.primary);
    for (const { spec, p } of fused.perCue) this.cuePeaks.set(spec.id, Math.max(this.cuePeaks.get(spec.id) ?? -Infinity, p));
  }

  /** Generic validity; "" means invalid without a user-facing reason. */
  private cycleFault(timestampMs: number): string | null {
    if (timestampMs - this.cycleStartMs < this.limits.minRepMs) return "";
    if (this.primaryPeak < PRIMARY_PEAK_MIN) return "";
    const groups = new Map<string, number>();
    for (const [id, peak] of this.cuePeaks) {
      const group = this.specs.get(id)?.group;
      if (group) groups.set(group, Math.max(groups.get(group) ?? -Infinity, peak));
    }
    for (const peak of groups.values()) if (peak < GROUP_PEAK_MIN) return "";
    return null;
  }

  private adaptRanges() {
    for (const [id, peak] of this.cuePeaks) {
      const spec = this.specs.get(id);
      if (!spec || peak <= 0) continue;
      const excursion = peak * (this.ranges.get(id) ?? spec.range);
      const list = [...(this.excursions.get(id) ?? []), excursion].slice(-3);
      this.excursions.set(id, list);
      const ordered = [...list].sort((a, b) => a - b);
      const median = ordered[Math.floor(ordered.length / 2)];
      this.ranges.set(id, Math.max(spec.range * ADAPTIVE_RANGE_FLOOR, Math.min(spec.range, 0.85 * median)));
    }
  }
}
