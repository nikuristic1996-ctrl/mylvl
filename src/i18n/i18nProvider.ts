import { createContext, createElement, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { type AppLocale, readSavedLocale, saveLocale, setActiveLocale } from "./i18n";

type LanguageContextValue = { locale: AppLocale; setLocale(locale: AppLocale): void };
const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(() => readSavedLocale());
  useEffect(() => {
    setActiveLocale(locale);
    saveLocale(locale);
    if (typeof document !== "undefined") document.documentElement.lang = locale;
  }, [locale]);
  const setLocale = useCallback((next: AppLocale) => {
    setActiveLocale(next);
    saveLocale(next);
    setLocaleState(next);
  }, []);
  return createElement(LanguageContext.Provider, { value: { locale, setLocale } }, children);
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("LanguageProvider is missing.");
  return context;
}
