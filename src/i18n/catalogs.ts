// Both catalogs, imported eagerly. For tests and tools only: app code must load catalogs through
// loadCatalog() in ./i18n.ts, otherwise both languages end up in the initial bundle again
// (tests/architectureBoundaries.test.mjs enforces this).
import { deCH } from "./catalog.de-CH.ts";
import { en } from "./catalog.en.ts";
import { installCatalog } from "./i18n.ts";

export { deCH, en };
export const catalogs = { "de-CH": deCH, en } as const;

/** Makes both languages available synchronously (what the app has after loading them). */
export function installAllCatalogs(): void {
  installCatalog("de-CH", deCH);
  installCatalog("en", en);
}
