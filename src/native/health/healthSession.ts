import type { ExternalActivity } from "../../../shared/domain/sync/externalActivity.ts";
import { createMemorySink, runSync, type SyncResult, type SyncState, type SyncStateStore, type SyncTrigger } from "../../../shared/domain/sync/syncEngine.ts";
import type { AuthStorage } from "../secureStorage.ts";
import { createHealthAdapter } from "./healthAdapter.ts";
import type { HealthPermission, MylvlHealthPlugin } from "./plugin.ts";

/** Consent and sync position of one account; stored in the protected storage, contains no health values. */
export function createSyncStore(storage: AuthStorage, userId: string, source: string): SyncStateStore {
  const key = `mylvl.sync.${source}.${userId}`;
  return {
    async load() {
      const text = await storage.getItem(key);
      if (!text) return null;
      try { const state = JSON.parse(text) as SyncState; return state.version === 1 ? state : null; } catch { return null; }
    },
    save: (state) => storage.setItem(key, JSON.stringify(state)),
  };
}

export type HealthView = { consented: boolean; syncing: boolean; result: SyncResult | null; lastSuccessAt: string | null; activities: ExternalActivity[]; access: HealthPermission | null };

/**
 * Health preview for one signed-in account. Off until the user agrees; reads workouts into memory and shows them. It
 * has no way to create activities, EXP or plan changes: it holds no Supabase client.
 */
export function createHealthSession({ plugin, source, storage, userId, onChange }: {
  plugin: MylvlHealthPlugin; source: "apple_health" | "health_connect"; storage: AuthStorage; userId: string; onChange: (view: HealthView) => void;
}) {
  const consentKey = `mylvl.health.consent.${userId}`;
  const store = createSyncStore(storage, userId, source);
  let view: HealthView = { consented: false, syncing: false, result: null, lastSuccessAt: null, activities: [], access: null };
  let open = true;
  // Raised by a withdrawal, so a run that started before it cannot publish anything afterwards.
  let epoch = 0;
  const show = (change: Partial<HealthView>) => { if (!open) return; view = { ...view, ...change }; onChange(view); };

  async function sync(trigger: SyncTrigger): Promise<void> {
    if (!open || !view.consented) return;
    const mine = epoch;
    const current = () => open && view.consented && mine === epoch;
    show({ syncing: true });
    // A fresh sink per run: the window is read completely, so workouts deleted at the source disappear.
    const sink = createMemorySink();
    const result = await runSync({ adapter: createHealthAdapter(source, plugin), sink, store, trigger, isCurrent: current,
      sleep: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }) });
    // Some values refused: the workouts are shown without them, and the page says why.
    const access = await plugin.permissionStatus({ group: "workouts" }).then(({ status }) => status, () => null);
    if (!current()) return;
    const done = result.status === "completed" || result.status === "partial";
    // Access revoked in the system settings: what was read before must not stay visible.
    show({ syncing: false, result, access, ...(done ? { activities: sink.activities(), lastSuccessAt: (await store.load())?.lastSuccessAt ?? null }
      : result.error === "permission_missing" ? { activities: [] } : {}) });
  }

  return {
    async start() {
      show({ consented: (await storage.getItem(consentKey)) === "1" });
      if (!view.consented) return;
      await sync("app_start");
    },
    /** The user agreed to the explanation; only then the system dialog opens. */
    async consent() {
      const { status } = await plugin.requestPermission({ group: "workouts" });
      if (status === "denied") return status;
      await storage.setItem(consentKey, "1");
      show({ consented: true });
      await sync("manual");
      return status;
    },
    async withdraw() {
      epoch += 1;
      show({ consented: false, syncing: false, result: null, activities: [], lastSuccessAt: null, access: null });
      await plugin.setBackgroundCheck({ enabled: false }).catch(() => undefined);
      await storage.removeItem(consentKey);
      await storage.removeItem(`mylvl.sync.${source}.${userId}`);
    },
    sync,
    close() { open = false; },
  };
}
