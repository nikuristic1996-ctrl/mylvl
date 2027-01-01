import { useCallback, useEffect, useState } from "react";
import { SCIENTIFIC_ENGINE_VERSION } from "../../../shared/domain/peki/scientific/config.ts";
import { isRecord, newScientificRequestId, parseScientificStatus, type ScientificReply, type ScientificStatus } from "./scientificProtocol";
import { invokeForScope, isCurrentSessionScope, isSessionChange, requestForScope, type SessionScope } from "../../state/sessionScope.ts";

export { blockedSafetyState, checkInSafetyState, effectiveSafetyState, readinessPayload, safetyBlocksTraining, scientificErrorText, scientificProfilePayload } from "./scientificProtocol";
export { package2Visible, parsePackage2Overview, parsePackage3Overview, parsePackage4Overview, parsePackage4Paces } from "./scientificProtocol";
export type { Package2View, Package3View, Package4Paces, Package4View, ScientificAccessView, ScientificStages, ScientificReply, ScientificStatus } from "./scientificProtocol";

/**
 * Phase 9.5d.5: client side of the scientific Coach Peki engine (2.0.0). The browser is NOT the security authority:
 * - Whether the engine is active comes only from the server (`peki-scientific` → status: global pilot mode AND a
 *   per-account grant set by the service role AND the user's own opt-in). No browser flag, no stored device value
 *   and no URL parameter can switch it on.
 * - The build flag `VITE_PEKI_SCIENTIFIC_PILOT=1` only decides whether this build asks the server at all (it keeps
 *   production builds from calling a function that is not deployed). It grants nothing: without the database state
 *   the server answers `active: false`, and every preview or confirmation is checked again on the server.
 * - Plans are computed, validated and stored on the server. The browser sends a kind, a request id, the profile
 *   form (create only) and the check-in; confirmation sends only the request id.
 */

export const scientificPilotBuild = (): boolean => {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  return env.VITE_PEKI_SCIENTIFIC_PILOT === "1";
};

/**
 * Calls `peki-scientific` with the token of `scope` and returns HTTP status and JSON body, also for non-2xx answers
 * (supabase-js reports those as FunctionsHttpError with the Response in `error.context`).
 */
export async function callScientific(scope: SessionScope, body: Record<string, unknown>): Promise<ScientificReply> {
  const { data, error } = await invokeForScope<Record<string, unknown>>(scope, "peki-scientific", body);
  if (!error) return { status: 200, body: isRecord(data) ? data : {} };
  const context = (error as { context?: unknown }).context;
  if (context && typeof (context as Response).json === "function") {
    const status = typeof (context as Response).status === "number" ? (context as Response).status : 500;
    try { const parsed = await (context as Response).json(); return { status, body: isRecord(parsed) ? parsed : {} }; }
    catch { return { status, body: {} }; }
  }
  return { status: 503, body: { error: "unreachable" } };
}

/** Server-side access state of the signed-in account (re-read after opt-in changes and after a 403 not_enabled). */
export function useScientificAccess(scope: SessionScope) {
  const enabledBuild = scientificPilotBuild();
  const [status, setStatus] = useState<ScientificStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const owner = scope;
    if (!enabledBuild || !owner.userId) { setStatus(null); return; }
    try {
      const reply = await callScientific(owner, { action: "status" });
      if (isCurrentSessionScope(owner)) setStatus(parseScientificStatus(reply));
    } catch (error) {
      if (!isSessionChange(error) && isCurrentSessionScope(owner)) setStatus(null);
    }
  }, [scope, enabledBuild]);
  useEffect(() => { setStatus(null); void refresh(); }, [scope.generation]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Joins or leaves the pilot (own row only; joining needs a grant, which only the service role can set). */
  const setOptIn = useCallback(async (optIn: boolean) => {
    const owner = scope;
    setBusy(true);
    try {
      const { error } = await requestForScope(owner, (client, authorization) =>
        client.rpc("peki_scientific_set_opt_in", { p_opt_in: optIn }).setHeader("Authorization", authorization));
      await refresh();
      return !error;
    } catch { return false; }
    finally { if (isCurrentSessionScope(owner)) setBusy(false); }
  }, [scope, refresh]);
  return { enabledBuild, status, active: Boolean(status?.active), previewOnly: Boolean(status?.previewOnly), busy, refresh, setOptIn };
}

/** Request a server preview. The answer carries a display copy of the plan; it is never sent back. */
export const requestScientificPreview = (scope: SessionScope, kind: "create" | "upgrade" | "revision" | "undo" | "development", extra: Record<string, unknown>) =>
  callScientific(scope, { action: "preview", kind, requestId: newScientificRequestId(), clientEngine: SCIENTIFIC_ENGINE_VERSION, ...extra });

/** Package 2B overview (display only; the server computes everything from its own data). */
export const requestPackage2Overview = (scope: SessionScope, readiness?: Record<string, unknown>) =>
  callScientific(scope, { action: "package2", clientEngine: SCIENTIFIC_ENGINE_VERSION, ...(readiness ? { readiness } : {}) });
/** Package 2B preview: only a kind and a request id. Basis, level, review and target mode are always computed by the server. */
export const requestPackage2Preview = (scope: SessionScope, kind: "basis_review" | "beginner_step" | "plan_mode", readiness?: Record<string, unknown>, breakReason?: string) =>
  callScientific(scope, { action: "preview", kind, requestId: newScientificRequestId(), clientEngine: SCIENTIFIC_ENGINE_VERSION, ...(breakReason && kind === "basis_review" ? { breakReason } : {}), ...(readiness ? { readiness } : {}) });
/** Package 4 preview (pace step or rejection). `performance`: one new result of the user; the server checks and rates it. */
export const requestPackage4Preview = (scope: SessionScope, kind: "pace_update" | "pace_reject", performance?: Record<string, unknown>, readiness?: Record<string, unknown>) =>
  callScientific(scope, { action: "preview", kind, requestId: newScientificRequestId(), clientEngine: SCIENTIFIC_ENGINE_VERSION, ...(performance ? { performance } : {}), ...(readiness ? { readiness } : {}) });
/** Package 3 preview (progression step or rejection): only a kind and a request id; the server computes the step. */
export const requestPackage3Preview = (scope: SessionScope, kind: "progression" | "progression_reject", readiness?: Record<string, unknown>) =>
  callScientific(scope, { action: "preview", kind, requestId: newScientificRequestId(), clientEngine: SCIENTIFIC_ENGINE_VERSION, ...(readiness ? { readiness } : {}) });
