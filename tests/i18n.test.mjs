import test from "node:test";
import assert from "node:assert/strict";
import { catalogs, deCH, en, formatLocaleDate, formatLocaleNumber, getActiveLocale, readSavedLocale, saveLocale, setActiveLocale } from "../src/i18n.ts";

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
