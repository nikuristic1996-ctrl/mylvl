/**
 * Garmin line of the menu (Phase 9.5c): connection state and last successful sync, derived only from data the
 * app already loads with the cloud profile (the user's own `garmin_sync_state` row and the number of imported
 * Garmin summaries). It never calls the Garmin Edge Function and never starts a sync.
 */
export type GarminSyncSnapshot = {
  lastSuccessfulSyncAt: string | null;
  lastErrorCode: string | null;
};

export type GarminMenuState = "signed_out" | "loading" | "not_connected" | "connected" | "sync_failed" | "unavailable";

/** Catalog key of each state (typed in the menu, so a missing translation fails the type check). */
export const GARMIN_MENU_STATE_LABELS = {
  signed_out: "Not signed in",
  loading: "Checking…",
  not_connected: "Not connected",
  connected: "Connected",
  sync_failed: "Last sync failed",
  unavailable: "Status unavailable",
} as const satisfies Record<GarminMenuState, string>;

export function garminMenuState(input: {
  signedIn: boolean;
  cloudState: "local" | "loading" | "ready" | "error";
  /** `undefined`: the optional status read failed; `null`: there is no sync state yet. */
  sync: GarminSyncSnapshot | null | undefined;
  importedCount: number;
}): GarminMenuState {
  if (!input.signedIn) return "signed_out";
  if (input.cloudState === "loading") return "loading";
  if (input.cloudState !== "ready" || input.sync === undefined) return "unavailable";
  // A successful sync clears last_error_code on the server, so a set code means the latest attempt failed.
  if (input.sync?.lastErrorCode) return "sync_failed";
  if (input.sync?.lastSuccessfulSyncAt || input.importedCount > 0) return "connected";
  return "not_connected";
}
