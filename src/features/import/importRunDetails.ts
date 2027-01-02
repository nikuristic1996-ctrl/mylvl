import { detailsFromRows, runDetailsOk, type RunDetails, type StoredRunDetails } from "../../../shared/domain/activity/runDetails.ts";
import type { ScreenshotDraft } from "./screenshotOcr.ts";

const VALUES = { heartRate: "averageHeartRateBpm", maxHeartRate: "maximumHeartRateBpm", elevation: "elevationGainMeters", pace: "averagePaceSecondsPerKm", exertionScore: "appEffortScore" } as const;
const read = (field: keyof typeof VALUES, text: string) => {
  // Only a pace per kilometre: without a unit it may be per mile.
  if (field === "pace") { const m = /^(\d{1,2}):([0-5]\d) min\/km$/.exec(text.trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : undefined; }
  const value = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(value) ? value : undefined;
};
/**
 * What the runner confirmed in the screenshot import, in the structured form. `origin` is the mark of the review form: a value
 * read from the picture stays `screenshot`, a value typed or corrected by the runner becomes `entered`. Runs only.
 */
export function importRunDetails(draft: ScreenshotDraft, rows: readonly string[], origin: (field: keyof ScreenshotDraft) => string, effort = ""): { runDetails?: StoredRunDetails[] } {
  if (draft.type !== "Running") return {};
  const seen: Partial<RunDetails> = {}, typed: Partial<RunDetails> = effort ? { rpe: Number(effort) } : {};
  for (const field of Object.keys(VALUES) as Array<keyof typeof VALUES>) {
    const value = read(field, draft[field] ?? "");
    if (value !== undefined) (["manual", "corrected"].includes(origin(field)) ? typed : seen)[VALUES[field]] = value;
  }
  const distance = Number((draft.distance ?? "").replace(",", ".")), minutes = Number(draft.duration);
  const details = detailsFromRows(rows, { ...(distance > 0 ? { distanceKm: distance } : {}), durationSeconds: draft.durationSeconds ?? (minutes > 0 ? minutes * 60 : undefined) }, seen);
  const own: RunDetails = { v: 1, ...typed }, stored: StoredRunDetails[] = [...(details ? [{ origin: "screenshot" as const, details }] : []), ...(runDetailsOk(own, "entered") ? [{ origin: "entered" as const, details: own }] : [])];
  return stored.length ? { runDetails: stored } : {};
}

/** Voluntary values of a run typed in with "Log an activity". `null`: they contradict the limits or each other. */
export function manualRunDetails(type: string, average: string, maximum: string, effort: string): { runDetails?: StoredRunDetails[] } | null {
  const own: RunDetails = { v: 1, ...(average ? { averageHeartRateBpm: Number(average) } : {}), ...(maximum ? { maximumHeartRateBpm: Number(maximum) } : {}), ...(effort ? { rpe: Number(effort) } : {}) };
  if (type !== "Running" || Object.keys(own).length === 1) return {};
  return runDetailsOk(own, "entered") ? { runDetails: [{ origin: "entered", details: own }] } : null;
}
