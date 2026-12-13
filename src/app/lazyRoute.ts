import { createElement, use, type ComponentType } from "react";

/**
 * A code-split module that failed to load: offline before the service worker cached it, a flaky
 * connection, or a tab from an older deploy asking for a chunk the new deploy no longer serves.
 * PageErrorBoundary shows a dedicated notice with "try again" and "reload".
 */
export class ChunkLoadError extends Error {
  /** Allows the next render to start a new download (until then the failure is kept, see lazyRoute). */
  readonly retry: () => void;
  constructor(retry: () => void) {
    super("A part of MYLVL could not be loaded.");
    this.name = "ChunkLoadError";
    this.retry = retry;
  }
}

export type LazyComponent<P> = ComponentType<P> & {
  /** Starts the download without rendering (e.g. before opening a dialog); never rejects. */
  preload(): Promise<void>;
};

/**
 * Like React.lazy, but a failed load is not cached forever: the failure is kept (so React shows the error
 * boundary instead of suspending again in a loop) until the boundary calls ChunkLoadError.retry() for
 * "Try again" or a navigation; the next render then starts a new download. While loading, the nearest
 * <Suspense> shows its fallback. The original error is dropped: nothing about it is logged.
 */
export function lazyRoute<P extends object>(load: () => Promise<ComponentType<P>>): LazyComponent<P> {
  let loaded: ComponentType<P> | undefined;
  let pending: Promise<ComponentType<P>> | undefined;
  const start = () => {
    if (pending) return pending;
    const attempt: Promise<ComponentType<P>> = load().then(
      (component) => { loaded = component; return component; },
      () => { throw new ChunkLoadError(() => { if (pending === attempt) pending = undefined; }); },
    );
    pending = attempt;
    return attempt;
  };
  function LazyRouteComponent(props: P) {
    return createElement(loaded ?? use(start()), props);
  }
  LazyRouteComponent.preload = () => start().then(() => undefined, () => undefined);
  return LazyRouteComponent as LazyComponent<P>;
}
