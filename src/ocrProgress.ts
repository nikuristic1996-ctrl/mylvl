/**
 * Maps the existing OCR progress callback to a display mode. Only the recognition passes report an overall,
 * monotonic fraction ("Recognizing screenshot (i/n)", 0–1 across all passes); every other phase (preparing,
 * engine and language loading, worker start, label matching) is shown as indeterminate activity, because its
 * fraction would restart per sub-step and suggest false precision. The OCR engine itself is unchanged.
 */
export type OcrProgressDisplay = { mode: "determinate"; percent: number } | { mode: "indeterminate" };

const RECOGNITION_PHASE = /^Recognizing screenshot \(\d+\/\d+\)$/;

export function ocrProgressDisplay(phase: string, progress: number): OcrProgressDisplay {
  if (!RECOGNITION_PHASE.test(phase.trim()) || !Number.isFinite(progress)) return { mode: "indeterminate" };
  return { mode: "determinate", percent: Math.max(0, Math.min(100, Math.round(progress * 100))) };
}

/** Keeps the bar from moving backwards when a late callback reports a smaller fraction. */
export function monotonicPercent(previous: number | null, next: OcrProgressDisplay): number | null {
  if (next.mode !== "determinate") return previous;
  return previous === null ? next.percent : Math.max(previous, next.percent);
}
