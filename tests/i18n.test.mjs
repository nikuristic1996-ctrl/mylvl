import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { catalogs, deCH, en, formatLocaleDate, formatLocaleNumber, getActiveLocale, localizeOcrMessage, pekiCopy, readSavedLocale, saveLocale, setActiveLocale, t } from "../src/i18n.ts";

test("German and English catalogs have identical keys and non-empty labels", () => {
  assert.deepEqual(Object.keys(catalogs["de-CH"]).sort(), Object.keys(catalogs.en).sort());
  assert.ok(Object.values(deCH).every((value) => typeof value === "string" && value.trim().length > 0));
  assert.ok(Object.values(en).every((value) => typeof value === "string" && value.trim().length > 0));
});

test("locale defaults to Swiss German and ignores browser language", () => {
  assert.equal(readSavedLocale({ getItem: () => null }), "de-CH");
  assert.equal(readSavedLocale({ getItem: () => "fr-FR" }), "de-CH");
  assert.equal(readSavedLocale({ getItem: () => "en" }), "en");
});

test("locale preference persists on device and switches without reload", () => {
  let stored = "";
  const storage = { getItem: () => stored || null, setItem: (_key: string, value: string) => { stored = value; } };
  saveLocale("en", storage);
  assert.equal(readSavedLocale(storage), "en");
  setActiveLocale("de-CH");
  assert.equal(getActiveLocale(), "de-CH");
  setActiveLocale("en");
  assert.equal(getActiveLocale(), "en");
});

test("number and date formatters are locale-aware and keep Europe/Zurich", () => {
  setActiveLocale("de-CH");
  assert.match(formatLocaleNumber(1234.5), /1.?234,5/);
  const german = formatLocaleDate("2026-12-01T00:30:00Z", { dateStyle: "short" });
  setActiveLocale("en");
  const english = formatLocaleDate("2026-12-01T00:30:00Z", { dateStyle: "short" });
  assert.notEqual(german, english);
  assert.equal(formatLocaleDate("2026-12-01T00:30:00Z", { weekday: "long" }), "Tuesday");
  setActiveLocale("de-CH");
});


test("central labels switch between Swiss German and English", () => {
  setActiveLocale("de-CH");
  assert.equal(t("Settings"), "Einstellungen");
  assert.equal(t("Language"), "Sprache");
  setActiveLocale("en");
  assert.equal(t("Settings"), "Settings");
  assert.equal(t("Language"), "Language");
  setActiveLocale("de-CH");
});


test("OCR warnings are localized while raw OCR recognition remains separate", () => {
  setActiveLocale("de-CH");
  assert.match(localizeOcrMessage("Distance was not reliably recognized; enter it manually."), /Distanz/);
  assert.match(localizeOcrMessage("The screenshot date had no year; the current year (2026) was applied. Verify the date."), /2026/);
  assert.match(localizeOcrMessage("Tesseract worker failed"), /OCR/);
  setActiveLocale("en");
  assert.equal(localizeOcrMessage("Distance was not reliably recognized; enter it manually."), "Distance was not reliably recognized; enter it manually.");
  setActiveLocale("de-CH");
});


test("PEKI dictionaries and literal UI keys stay complete across both locales", () => {
  assert.deepEqual(Object.keys(pekiCopy.de).sort(), Object.keys(pekiCopy.en).sort());
  assert.deepEqual(Object.keys(pekiCopy.de.phase).sort(), Object.keys(pekiCopy.en.phase).sort());
  for (const file of ["App.tsx", "GarminSettingsCard.tsx", "ExerciseCamera.tsx", "NoseCounter.tsx", "PekiPage.tsx"]) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    for (const [, key] of source.matchAll(/\bt\("([^"]+)"\)/g)) {
      assert.ok(Object.hasOwn(deCH, key), `${file} uses missing de-CH key: ${key}`);
      assert.ok(Object.hasOwn(en, key), `${file} uses missing English key: ${key}`);
    }
  }
});
