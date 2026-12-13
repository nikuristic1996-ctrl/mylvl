/**
 * Imports a code-split chunk so that a later retry really downloads it again (Phase 7.2c).
 *
 * Browsers may remember a failed module URL for the lifetime of the page (module map), so a second plain
 * import() of the same chunk fails at once without a request (seen in Chromium 153; newer versions
 * re-fetch). After a failure the retry therefore imports the same file with a query parameter: a fresh
 * fetch of the same content. Its own imports resolve to the already loaded shared modules (React, router,
 * supabase-js), so no second copy of them is created.
 *
 * Only a same-origin URL under /assets/ taken from the browser's error message is ever re-imported. If the
 * message names no URL (e.g. Safari), the retry calls the original import again.
 */
const failedChunks = new Map<string, string | null>();
let attempts = 0;

export function importChunk<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (!failedChunks.has(key)) {
    return load().catch((error: unknown) => {
      failedChunks.set(key, chunkUrlFrom(error));
      throw error;
    });
  }
  const url = failedChunks.get(key);
  attempts += 1;
  const retry = url ? (import(/* @vite-ignore */ `${url}?retry=${attempts}`) as Promise<T>) : load();
  return retry.then((module) => { failedChunks.delete(key); return module; });
}

function chunkUrlFrom(error: unknown): string | null {
  const match = /(https?:\/\/[^\s'"]+?\.js)(?![\w.])/.exec(error instanceof Error ? error.message : String(error));
  if (!match || typeof location === "undefined") return null;
  try {
    const url = new URL(match[1]);
    return url.origin === location.origin && url.pathname.startsWith("/assets/") ? url.origin + url.pathname : null;
  } catch {
    return null;
  }
}
