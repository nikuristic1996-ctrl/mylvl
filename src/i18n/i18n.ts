// Runtime translation layer. The catalogs live in ./catalog.de-CH.ts and ./catalog.en.ts and are loaded on
// demand, each as its own chunk, so a visit downloads only the active language (Phase 7.2c). main.tsx
// awaits the saved language before the first render (index.html preloads that chunk in parallel to the
// app bundle) and the LanguageProvider loads a new language before it switches. PEKI-only copy lives in
// ./pekiCopy.ts and ships with the PEKI chunk.
import { importChunk } from "../app/importChunk.ts";
import type { TranslationKey } from "./catalog.de-CH.ts";

export type { TranslationKey };
export type AppLocale = "de-CH" | "en";
export type Catalog = Readonly<Record<TranslationKey, string>>;
export const appLocales: readonly AppLocale[] = ["de-CH", "en"];

const catalogLoaders: Record<AppLocale, () => Promise<Catalog>> = {
  "de-CH": () => importChunk("catalog.de-CH", () => import("./catalog.de-CH.ts")).then((module) => module.deCH),
  en: () => importChunk("catalog.en", () => import("./catalog.en.ts")).then((module) => module.en),
};
const loadedCatalogs: Partial<Record<AppLocale, Catalog>> = {};
const pendingCatalogs: Partial<Record<AppLocale, Promise<Catalog>>> = {};
const catalogListeners = new Set<() => void>();

/** Installs an already imported catalog (tests and tools; the app uses loadCatalog). */
export function installCatalog(locale: AppLocale, catalog: Catalog): void {
  loadedCatalogs[locale] = catalog;
  for (const listener of catalogListeners) listener();
}

export function isCatalogLoaded(locale: AppLocale): boolean { return Boolean(loadedCatalogs[locale]); }

/**
 * Loads a language catalog once. A failed load (offline before the service worker cached the chunk, or a
 * deploy removed it) rejects and is retried on the next call; the active language stays unchanged.
 */
export function loadCatalog(locale: AppLocale): Promise<Catalog> {
  const loaded = loadedCatalogs[locale];
  if (loaded) return Promise.resolve(loaded);
  pendingCatalogs[locale] ??= catalogLoaders[locale]().then(
    (catalog) => { delete pendingCatalogs[locale]; installCatalog(locale, catalog); return catalog; },
    (error: unknown) => { delete pendingCatalogs[locale]; throw error; },
  );
  return pendingCatalogs[locale];
}

/** Notifies when a catalog finished loading in the background (see tSafe); returns the unsubscribe. */
export function subscribeCatalogs(listener: () => void): () => void {
  catalogListeners.add(listener);
  return () => { catalogListeners.delete(listener); };
}

function activeCatalog(): Catalog | undefined {
  return loadedCatalogs[activeLocale] ?? loadedCatalogs[activeLocale === "de-CH" ? "en" : "de-CH"];
}

export function localizeOcrMessage(message: string): string {
  const prefix = "The screenshot date had no year; the current year (";
  if (message.startsWith(prefix)) {
    const start = prefix.length;
    const end = message.indexOf(")", start);
    const year = message.slice(start, end);
    if (end > start && /^[0-9]{4}$/.test(year)) {
      return t("The screenshot date had no year; the current year ({year}) was applied. Verify the date.").replace("{year}", year);
    }
  }
  const key = message as TranslationKey;
  const catalog = activeCatalog();
  if (catalog && Object.prototype.hasOwnProperty.call(catalog, key)) return t(key);
  return t("The OCR engine could not read this image.");
}

const STORAGE_KEY = "mylvl.locale";
let activeLocale: AppLocale = readSavedLocale();

export function readSavedLocale(storage?: Pick<Storage, "getItem">): AppLocale {
  try {
    const target = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    const value = target?.getItem(STORAGE_KEY);
    return value === "en" || value === "de-CH" ? value : "de-CH";
  } catch { return "de-CH"; }
}

export function saveLocale(locale: AppLocale, storage?: Pick<Storage, "setItem">): void {
  try {
    const target = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    target?.setItem(STORAGE_KEY, locale);
  } catch { /* Private browsing may block storage; session language still works. */ }
}

export function setActiveLocale(locale: AppLocale): void {
  activeLocale = locale;
  if (typeof document !== "undefined") document.documentElement.lang = locale === "de-CH" ? "de-CH" : "en";
}

export function getActiveLocale(): AppLocale { return activeLocale; }

/**
 * Catalog text of the active language. The active catalog is loaded before it becomes active; should it
 * ever be missing, the other loaded catalog or the key itself (the English source text) is shown, never a
 * technical identifier.
 */
export function t<K extends TranslationKey>(key: K): string { return activeCatalog()?.[key] ?? key; }

/** Translate dynamic labels safely, also updating text created before a locale switch. */
export function tSafe(value: string | null | undefined): string {
  if (value == null || !value.trim()) return "—";
  const target = activeCatalog();
  const direct = target?.[value as TranslationKey];
  if (typeof direct === "string" && direct.trim()) return direct;
  const normalized = value.trim();
  const lower = normalized.toLocaleLowerCase();
  // Reverse lookup over every loaded catalog (keys are the same in all of them). After a language switch
  // both catalogs are loaded, so text created in the previous language is still recognised.
  const catalogs = appLocales.map((locale) => loadedCatalogs[locale]).filter((catalog): catalog is Catalog => Boolean(catalog));
  const reverseKey = catalogs.length ? (Object.keys(catalogs[0]) as TranslationKey[]).find((key) =>
    key.toLocaleLowerCase() === lower || catalogs.some((catalog) => catalog[key].toLocaleLowerCase() === lower)
  ) : undefined;
  if (reverseKey) return target?.[reverseKey] ?? reverseKey;
  // English is shown, German text may come from elsewhere: recognise it once the German catalog is loaded
  // (in the background; subscribers re-render). German sessions need no English catalog for this: English
  // text is the key itself (only a few dozen English texts differ from their key).
  if (activeLocale === "en" && !loadedCatalogs["de-CH"]) void loadCatalog("de-CH").catch(() => undefined);
  const humanized = normalized.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  const key = humanized ? humanized[0].toUpperCase() + humanized.slice(1) : "";
  const translated = target?.[key as TranslationKey];
  return typeof translated === "string" && translated.trim() ? translated : humanized || "—";
}
/** Interpolate preformatted values into a central catalog message. */
export function tFormat<K extends TranslationKey>(key: K, values: Record<string, string | number>): string {
  return t(key).replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (placeholder, name: string) => Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : placeholder);
}

export function formatLocaleNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(activeLocale === "de-CH" ? "de-CH" : "en-GB", options).format(value);
}
/** Displayed measurements: at most two decimals, no trailing zeros (160.3125 → 160.31, 456.00 → 456). Display only. */
export function formatMeasure(value: number | null | undefined, fallback = "—"): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return fallback;
  return formatLocaleNumber(value, { maximumFractionDigits: 2 });
}
/**
 * Duration formats (Phase 9.5b, the only place durations are formatted for activities):
 * - formatShortDuration: compact summaries (lists, week totals, Home) – "34 min", "1 h 05 min".
 * - formatDurationClock: the activity detail, which keeps the stored precision as HH:MM:SS – "00:43:38".
 * Neither changes or rounds the stored value beyond what is shown.
 */
export function formatShortDuration(minutes: number): string {
  const total = Math.round(minutes);
  if (total < 60) return `${formatLocaleNumber(total)} min`;
  return `${formatLocaleNumber(Math.floor(total / 60))} h ${String(total % 60).padStart(2, "0")} min`;
}
/** Activity duration stored in minutes, shown as HH:MM:SS (43.633333 → 00:43:38). Display only. */
export function formatDurationClock(minutes: number | null | undefined, fallback = "—"): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes <= 0) return fallback;
  const total = Math.round(minutes * 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

export function formatLocaleDate(value: string | number | Date, options: Intl.DateTimeFormatOptions = {}): string {
  return new Intl.DateTimeFormat(activeLocale === "de-CH" ? "de-CH" : "en-GB", {
    timeZone: "Europe/Zurich",
    ...options,
  }).format(new Date(value));
}
