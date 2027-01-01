import type { ScreenshotDraft } from "./screenshotOcr.ts";

export function provenance(original: ScreenshotDraft | undefined, current: ScreenshotDraft,
  key: keyof ScreenshotDraft, estimated = false) {
  if (estimated) return "calculated";
  const value = original?.[key];
  if (value && value !== "Other" && value !== "Unknown") {
    if (value !== current[key]) return "corrected";
    return original?.uncertain.includes(key) ? "uncertain" : "recognized";
  }
  return current[key] && current[key] !== "Other" && current[key] !== "Unknown" ? "manual" : "missing";
}

export function locked(origin: ReturnType<typeof provenance>, correcting: boolean) {
  return origin === "calculated" || (!correcting && ["recognized","uncertain","corrected"].includes(origin));
}
