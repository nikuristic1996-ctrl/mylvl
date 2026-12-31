/** Storage contract of supabase-js. */
export type AuthStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};
/** Android Keystore / iOS Keychain (see ./index.tsx). */
export type SecureStore = AuthStorage & { clear(): Promise<void> };
type Marker = Pick<Storage, "getItem" | "setItem">;

const INSTALL_MARKER = "mylvl.native.installed";

/**
 * Session storage of the native apps: values exist only in the operating system's protected storage, never in
 * localStorage.
 * - The iOS Keychain survives uninstalling the app; the first start of a new installation therefore clears it.
 * - Operations run one after another, so a sign-out cannot be overtaken by an earlier token refresh.
 * - An unreadable value (e.g. restored device, lost key) counts as "signed out". It is not deleted: the device
 *   may just be locked. A failed write is reported to supabase-js, not hidden.
 */
export function createAuthStorage(store: SecureStore, marker: Marker): AuthStorage {
  let queue: Promise<unknown> = (async () => {
    let known = true;
    try { known = marker.getItem(INSTALL_MARKER) === "1"; } catch { /* treat as known: never delete on doubt */ }
    if (known) return;
    await store.clear();
    try { marker.setItem(INSTALL_MARKER, "1"); } catch { /* cleared again next time */ }
  })().catch(() => undefined);
  const inOrder = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = queue.then(operation);
    queue = result.catch(() => undefined);
    return result;
  };
  return {
    getItem: (key) => inOrder(() => store.getItem(key).catch(() => null)),
    setItem: (key, value) => inOrder(() => store.setItem(key, value)),
    removeItem: (key) => inOrder(() => store.removeItem(key)),
  };
}
