import { useEffect, useSyncExternalStore } from "react";
import { SCIENTIFIC_ENGINE_VERSION } from "../../../shared/domain/peki/scientific/config.ts";
import type { SessionScope } from "../../state/sessionScope.ts";
import { callScientific } from "./scientificServer";

/**
 * A stop the user ticked (warning signs, a doctor's advice) until the server confirmed it. It is sent at once; there is
 * no waiting time and no way to take it back by unticking. Two different moments:
 * - ticked (`tickedAt`, this device): training actions are locked in this browser only;
 * - saved (the server's `reportedAt`): the database refuses previews, confirmations and legacy plan changes account-wide.
 * An unconfirmed report stays in this browser's storage (two flags, the local time and a random id; removed once
 * confirmed) and is sent again when the page is opened, the connection returns or the user asks for it. The id makes a
 * repetition harmless. Nothing can be delivered while the browser is closed or offline.
 */
export type PendingStop = { id: string; tickedAt: string; warningSigns: boolean; medicalStop: boolean };
export type PendingStopView = { pending: PendingStop | null; delivery: "idle" | "sending" | "failed" | "refused" };

const KEY = "mylvl.peki.pending-stop.";
const TIMEOUT_MS = 15_000;
const IDLE: PendingStopView = { pending: null, delivery: "idle" };
const views = new Map<string, PendingStopView>();
const running = new Map<string, Promise<boolean>>();
const listeners = new Set<() => void>();
const savedListeners = new Set<(userId: string) => Promise<void>>();

function parse(raw: string | null): PendingStop | null {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<PendingStop> | null;
    return v && typeof v.id === "string" && typeof v.tickedAt === "string" && (v.warningSigns === true || v.medicalStop === true)
      ? { id: v.id, tickedAt: v.tickedAt, warningSigns: v.warningSigns === true, medicalStop: v.medicalStop === true } : null;
  } catch { return null; }
}
const stored = (userId: string) => { try { return parse(localStorage.getItem(KEY + userId)); } catch { return null; } };
function set(userId: string, view: PendingStopView) {
  views.set(userId, view);
  // Without browser storage (private mode) the report still lives in memory while the page is open.
  try { if (view.pending) localStorage.setItem(KEY + userId, JSON.stringify(view.pending)); else localStorage.removeItem(KEY + userId); } catch { /* memory only */ }
  listeners.forEach((listener) => listener());
}
export function pendingStopView(userId: string | null): PendingStopView {
  if (!userId) return IDLE;
  let view = views.get(userId);
  if (!view) { const pending = stored(userId); view = pending ? { pending, delivery: "failed" } : IDLE; views.set(userId, view); }
  return view;
}
export const hasPendingStop = (userId: string | null) => Boolean(pendingStopView(userId).pending);

async function send(scope: SessionScope, stop: PendingStop): Promise<"saved" | "failed" | "refused"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const reply = await Promise.race([
      callScientific(scope, { action: "checkin", clientEngine: SCIENTIFIC_ENGINE_VERSION, reportId: stop.id,
        readiness: { ...(stop.warningSigns ? { warningSigns: true } : {}), ...(stop.medicalStop ? { medicalStop: true } : {}) } }),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), TIMEOUT_MS); }),
    ]);
    if (reply?.status === 200) return "saved";
    return reply?.status === 403 && reply.body.error === "not_enabled" ? "refused" : "failed";
  } catch { return "failed"; }
  finally { clearTimeout(timer); }
}

/** Sends the open report (one request at a time); true when nothing is open any more. */
export function deliverPendingStop(scope: SessionScope): Promise<boolean> {
  const userId = scope.userId;
  if (!userId || !hasPendingStop(userId)) return Promise.resolve(true);
  const key = userId + ":" + scope.generation, current = running.get(key);
  if (current) return current;
  const run = (async () => {
    for (;;) {
      const stop = pendingStopView(userId).pending;
      if (!stop) return true;
      set(userId, { pending: stop, delivery: "sending" });
      const result = await send(scope, stop);
      // The local lock is released only after the saved status was read again, so there is no gap between the two.
      if (result === "saved") await Promise.all([...savedListeners].map((listener) => listener(userId).catch(() => undefined)));
      if (pendingStopView(userId).pending?.id !== stop.id) continue; // ticked again meanwhile, or another tab finished it
      // Not saved, also when the account no longer has access: the report and the local lock stay. It is sent again only by
      // the triggers above (page opened, connection back, the user's button), never by itself.
      if (result !== "saved") { set(userId, { pending: stop, delivery: result }); return false; }
      set(userId, IDLE);
      return true;
    }
  })().finally(() => running.delete(key));
  running.set(key, run);
  return run;
}

/** The user ticked a stop: locked here and sent immediately. */
export function reportStop(scope: SessionScope, stop: { warningSigns: boolean; medicalStop: boolean }): void {
  if (!scope.userId || !(stop.warningSigns || stop.medicalStop)) return;
  const open = pendingStopView(scope.userId).pending;
  set(scope.userId, { delivery: "sending", pending: { id: crypto.randomUUID(), tickedAt: new Date().toISOString(),
    warningSigns: stop.warningSigns || Boolean(open?.warningSigns), medicalStop: stop.medicalStop || Boolean(open?.medicalStop) } });
  void deliverPendingStop(scope);
}

/** Called after the server confirmed a report (this tab, or another tab of this browser). */
export function onStopSaved(listener: (userId: string) => Promise<void>): () => void {
  savedListeners.add(listener);
  return () => { savedListeners.delete(listener); };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
if (typeof window !== "undefined") window.addEventListener("storage", (event) => {
  if (!event.key?.startsWith(KEY)) return;
  const userId = event.key.slice(KEY.length), pending = parse(event.newValue);
  const update = () => { views.set(userId, pending ? { pending, delivery: "sending" } : IDLE); listeners.forEach((listener) => listener()); };
  if (pending) update();
  else void Promise.all([...savedListeners].map((listener) => listener(userId).catch(() => undefined))).then(() => { if (!stored(userId)) update(); });
});

/** The open report of this sign-in; sends it again when the page opens and when the connection returns. */
export function usePendingStop(scope: SessionScope): PendingStopView & { retry: () => void } {
  const view = useSyncExternalStore(subscribe, () => pendingStopView(scope.userId));
  useEffect(() => {
    const deliver = () => void deliverPendingStop(scope);
    deliver();
    window.addEventListener("online", deliver);
    return () => window.removeEventListener("online", deliver);
  }, [scope]);
  return { ...view, retry: () => void deliverPendingStop(scope) };
}
