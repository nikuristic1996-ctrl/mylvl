import { t } from "../i18n/i18n";

/**
 * Suspense fallback while a page chunk loads: reserves the page area and, only if loading takes longer
 * than a moment (CSS delay), shows a thin progress line. Screen readers hear one short status.
 */
export function PageLoading() {
  return (
    <div className="page-loading" role="status" aria-live="polite" data-testid="page-loading">
      <span className="page-loading-bar" aria-hidden="true" />
      <span className="sr-only">{t("Loading page…")}</span>
    </div>
  );
}
