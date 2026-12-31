import { normalizeExternalActivity, type ExternalActivity, type RejectReason, type SyncSource } from "./externalActivity.ts";

export type SyncErrorCode = "permission_missing" | "unavailable" | "network" | "source_failed" | "storage_failed" | "aborted";

/** Errors an adapter or sink may throw. Anything else counts as "source_failed" / "storage_failed". */
export class SyncError extends Error {
  readonly code: SyncErrorCode;
  constructor(code: SyncErrorCode) { super(code); this.name = "SyncError"; this.code = code; }
}
/** The source no longer accepts the saved position (Health Connect: unused for 30 days). */
export class CursorExpiredError extends Error {
  constructor() { super("cursor_expired"); this.name = "CursorExpiredError"; }
}

export type ChangePage = {
  /** Unvalidated records; the engine normalizes them. */
  upserts: unknown[];
  deletedExternalIds: string[];
  /** Position after this page. */
  cursor: string;
  hasMore: boolean;
};
export interface SyncAdapter {
  readonly source: SyncSource;
  /** cursor null = first sync: the adapter reads its initial window. */
  readChanges(cursor: string | null): Promise<ChangePage>;
}
export interface SyncSink {
  /**
   * Must be idempotent by source + external id: a page can arrive again after a crash. `durable: false` means the
   * data does not survive a restart; the position is then not saved, so nothing can get lost.
   */
  apply(batch: { source: SyncSource; upserts: ExternalActivity[]; deletedExternalIds: string[] }): Promise<{ durable: boolean }>;
}
export type SyncState = {
  version: 1;
  cursor: string | null;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  failures: number;
  lastError: SyncErrorCode | null;
  /** Automatic runs wait until then; a manual run does not. */
  retryAfter: string | null;
};
/** One store per signed-in user and source. */
export interface SyncStateStore { load(): Promise<SyncState | null>; save(state: SyncState): Promise<void> }

export type SyncTrigger = "manual" | "app_start" | "background";
export type SyncResult = {
  status: "completed" | "partial" | "failed" | "waiting";
  error: SyncErrorCode | null;
  applied: number;
  deleted: number;
  rejected: Partial<Record<RejectReason, number>>;
};
export type SyncOptions = {
  adapter: SyncAdapter;
  sink: SyncSink;
  store: SyncStateStore;
  trigger: SyncTrigger;
  /** False once the user signed out or switched: nothing is applied or saved afterwards. */
  isCurrent?: () => boolean;
  now?: () => number;
  /** Waits between attempts (injected: this module uses no host timers). */
  sleep: (ms: number) => Promise<void>;
};

export const SYNC_LIMITS = { attemptsPerPage: 3, pagesPerRun: 50, firstRetryMs: 1_000, backoffMs: 5 * 60_000, maxBackoffMs: 6 * 3_600_000 };
export const EMPTY_SYNC_STATE: SyncState = { version: 1, cursor: null, lastAttemptAt: null, lastSuccessAt: null, failures: 0, lastError: null, retryAfter: null };

/** Two concurrent starts for the same store share one run (app start + button, double tap). */
const running = new WeakMap<SyncStateStore, Promise<SyncResult>>();
export function runSync(options: SyncOptions): Promise<SyncResult> {
  const active = running.get(options.store);
  if (active) return active;
  const run = sync(options).finally(() => { running.delete(options.store); });
  running.set(options.store, run);
  return run;
}

const retryable = (code: SyncErrorCode) => code === "network" || code === "source_failed" || code === "storage_failed";

async function sync({ adapter, sink, store, trigger, isCurrent = () => true, now = () => Date.now(), sleep }: SyncOptions): Promise<SyncResult> {
  const result: SyncResult = { status: "completed", error: null, applied: 0, deleted: 0, rejected: {} };
  const ensureCurrent = () => { if (!isCurrent()) throw new SyncError("aborted"); };
  async function attempt<T>(fallback: SyncErrorCode, step: () => Promise<T>): Promise<T> {
    for (let tries = 1; ; tries += 1) {
      ensureCurrent();
      try { return await step(); } catch (error) {
        if (error instanceof CursorExpiredError) throw error;
        const failure = error instanceof SyncError ? error : new SyncError(fallback);
        if (!retryable(failure.code) || tries >= SYNC_LIMITS.attemptsPerPage) throw failure;
        await sleep(SYNC_LIMITS.firstRetryMs * 4 ** (tries - 1));
      }
    }
  }

  let state: SyncState = EMPTY_SYNC_STATE;
  try {
    state = (await attempt("storage_failed", () => store.load())) ?? EMPTY_SYNC_STATE;
    if (trigger !== "manual" && state.retryAfter !== null && now() < Date.parse(state.retryAfter)) return { ...result, status: "waiting", error: state.lastError };
    state = { ...state, lastAttemptAt: new Date(now()).toISOString() };
    let cursor = state.cursor, restarted = false, done = false;
    for (let pages = 0; pages < SYNC_LIMITS.pagesPerRun && !done; pages += 1) {
      let page: ChangePage;
      try { page = await attempt("source_failed", () => adapter.readChanges(cursor)); } catch (error) {
        if (!(error instanceof CursorExpiredError)) throw error;
        // Once: read the initial window again. The idempotent sink turns known records into no-ops.
        if (restarted) throw new SyncError("source_failed");
        restarted = true; cursor = null;
        continue;
      }
      if (page.hasMore && page.cursor === cursor) throw new SyncError("source_failed"); // no progress: never loop
      const upserts: ExternalActivity[] = [];
      for (const raw of page.upserts) {
        const normalized = normalizeExternalActivity(raw, now());
        if (normalized.ok && normalized.activity.source === adapter.source) upserts.push(normalized.activity);
        else { const reason = normalized.ok ? "invalid_identity" : normalized.reason; result.rejected[reason] = (result.rejected[reason] ?? 0) + 1; }
      }
      const { durable } = await attempt("storage_failed", () => sink.apply({ source: adapter.source, upserts, deletedExternalIds: page.deletedExternalIds }));
      ensureCurrent();
      result.applied += upserts.length;
      result.deleted += page.deletedExternalIds.length;
      cursor = page.cursor;
      // The position moves only after the data is safely stored: a crash in between repeats the page.
      if (durable) { const next = { ...state, cursor }; await attempt("storage_failed", () => store.save(next)); state = next; }
      done = !page.hasMore;
    }
    if (!done) result.status = "partial";
    const finished: SyncState = { ...state, lastSuccessAt: new Date(now()).toISOString(), failures: 0, lastError: null, retryAfter: null };
    await attempt("storage_failed", () => store.save(finished));
    return result;
  } catch (error) {
    const code = error instanceof SyncError ? error.code : "source_failed";
    if (code !== "aborted") {
      const failures = state.failures + 1;
      const wait = Math.min(SYNC_LIMITS.backoffMs * 2 ** Math.min(failures - 1, 10), SYNC_LIMITS.maxBackoffMs);
      await store.save({ ...state, failures, lastError: code, retryAfter: retryable(code) ? new Date(now() + wait).toISOString() : null }).catch(() => undefined);
    }
    return { ...result, status: "failed", error: code };
  }
}

/**
 * Keeps synced workouts in memory only (health preview): no health data is written to the device or sent anywhere.
 * An older version of a record never replaces a newer one.
 */
export function createMemorySink(onChange: (activities: ExternalActivity[]) => void = () => undefined): SyncSink & { activities(): ExternalActivity[]; clear(): void } {
  const records = new Map<string, ExternalActivity>();
  const list = () => [...records.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return {
    activities: list,
    clear() { records.clear(); onChange([]); },
    async apply({ upserts, deletedExternalIds }) {
      for (const activity of upserts) {
        const known = records.get(activity.externalId);
        if (known?.updatedAt && activity.updatedAt && activity.updatedAt < known.updatedAt) continue;
        records.set(activity.externalId, activity);
      }
      for (const id of deletedExternalIds) records.delete(id);
      onChange(list());
      return { durable: false };
    },
  };
}
