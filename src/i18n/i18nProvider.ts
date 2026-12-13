import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { type AppLocale, getActiveLocale, loadCatalog, saveLocale, setActiveLocale, subscribeCatalogs } from "./i18n";

type LanguageContextValue = {
  locale: AppLocale;
  /** Loads the language (its own chunk) and then switches; on failure the current language stays. */
  setLocale(locale: AppLocale): Promise<boolean>;
  /** A switch is waiting for its catalog. */
  switching: boolean;
  /** The last switch failed (offline before the catalog was cached). */
  switchFailed: boolean;
};
const LanguageContext = createContext<LanguageContextValue | null>(null);

/**
 * Holds the UI language. main.tsx loads the saved language's catalog before the first render, so the
 * initial locale is always ready; later switches load the new catalog first (no flash of the other
 * language, no visible keys). A catalog that arrives in the background re-renders the tree once.
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(() => getActiveLocale());
  const [switching, setSwitching] = useState(false);
  const [switchFailed, setSwitchFailed] = useState(false);
  const [, setCatalogRevision] = useState(0);
  const latestRequest = useRef(0);
  useEffect(() => subscribeCatalogs(() => setCatalogRevision((value) => value + 1)), []);
  useEffect(() => {
    setActiveLocale(locale);
    saveLocale(locale);
    if (typeof document !== "undefined") document.documentElement.lang = locale;
  }, [locale]);
  const setLocale = useCallback(async (next: AppLocale) => {
    const request = ++latestRequest.current;
    setSwitching(true);
    setSwitchFailed(false);
    try {
      await loadCatalog(next);
    } catch {
      if (request === latestRequest.current) { setSwitching(false); setSwitchFailed(true); }
      return false;
    }
    if (request !== latestRequest.current) return false; // a newer choice won
    setActiveLocale(next);
    saveLocale(next);
    setLocaleState(next);
    setSwitching(false);
    return true;
  }, []);
  return createElement(LanguageContext.Provider, { value: { locale, setLocale, switching, switchFailed } }, children);
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("LanguageProvider is missing.");
  return context;
}
