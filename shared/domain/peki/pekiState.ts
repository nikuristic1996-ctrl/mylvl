import type { PekiPlan } from "./pekiEngine.ts";

export type SavedPekiState = {
  schemaVersion: 1;
  plan: PekiPlan;
  history: PekiPlan[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validate the complete JSON document returned by Supabase reads and the workout-completion RPC. */
export function decodePekiState(value: unknown): SavedPekiState | null {
  if (!isRecord(value) || value.schemaVersion !== 1 || !isRecord(value.plan)) return null;
  if (!isRecord(value.plan.profile) || !Array.isArray(value.plan.weeks) || !Array.isArray(value.plan.adjustments)) return null;
  if (value.history !== undefined && !Array.isArray(value.history)) return null;
  const history = (value.history ?? []) as unknown[];
  if (!history.every(isRecord)) return null;
  return { ...value, history } as SavedPekiState;
}
