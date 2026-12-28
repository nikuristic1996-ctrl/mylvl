import { useCallback, useEffect, useRef, useState } from "react";
import { NO_HEALTH, parseHealthStatus, type HealthKind, type HealthStatus } from "../../../shared/domain/peki/scientific/health.ts";
import { SCIENTIFIC_ENGINE_VERSION } from "../../../shared/domain/peki/scientific/config.ts";
import { isCurrentSessionScope, isSessionChange, requestForScope, type SessionScope } from "../../state/sessionScope.ts";
import { onStopSaved } from "./pendingStop";
import { callScientific } from "./scientificServer";

/**
 * E10–E12: the signed-in user's open health interruptions (own rows only, kind and time, no symptoms). `null` = could not
 * be read; callers then offer no training call to action for a scientific plan. A database without the function (the
 * migration is not applied there) has no saved stop.
 */
export async function loadHealthStatus(scope: SessionScope): Promise<HealthStatus | null> {
  const { data, error } = await requestForScope(scope, (client, authorization) => client.rpc("peki_health_status", {}).setHeader("Authorization", authorization));
  if (error) return (error as { code?: string }).code === "PGRST202" ? NO_HEALTH : null;
  return parseHealthStatus(data);
}

/** `enabled`: only for builds or plans that can have such an entry, so other users cause no request. */
export function usePekiHealth(scope: SessionScope, enabled: boolean) {
  const [health, setHealth] = useState<HealthStatus | null | undefined>(undefined);
  const newest = useRef(0);
  const refresh = useCallback(async () => {
    const owner = scope;
    if (!enabled || !owner.userId) { setHealth(undefined); return; }
    // An older answer that arrives late never replaces a newer one.
    const own = ++newest.current, current = () => own === newest.current && isCurrentSessionScope(owner);
    try {
      const next = await loadHealthStatus(owner);
      if (current()) setHealth(next);
    } catch (error) { if (!isSessionChange(error) && current()) setHealth(null); }
  }, [scope, enabled]);
  useEffect(() => { setHealth(undefined); void refresh(); }, [refresh]);
  useEffect(() => onStopSaved(async (userId) => { if (userId === scope.userId) await refresh(); }), [scope, refresh]);
  return { health, refresh };
}

/** Saves pain reported after a run (a ticked stop goes through pendingStop.ts); true when the server stored it. */
export async function reportCheckIn(scope: SessionScope, readiness: Record<string, unknown>): Promise<boolean> {
  try { return (await callScientific(scope, { action: "checkin", clientEngine: SCIENTIFIC_ENGINE_VERSION, readiness })).status === 200; }
  catch { return false; }
}
/** The user's confirmation for exactly the entry on screen. */
export async function confirmHealth(scope: SessionScope, kind: HealthKind, reportedAt: string): Promise<boolean> {
  try { return (await callScientific(scope, { action: "health_confirm", clientEngine: SCIENTIFIC_ENGINE_VERSION, kind, reportedAt, confirmed: true })).status === 200; }
  catch { return false; }
}
