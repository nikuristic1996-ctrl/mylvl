// Phase 9.5b: unified UI foundation – typography tokens, CpButton contract, EXP colour, central duration
// formats and translation gaps. Source checks only; synthetic values.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatDurationClock, formatShortDuration, setActiveLocale, t } from "../src/i18n/i18n.ts";
import { deCH, en, installAllCatalogs } from "../src/i18n/catalogs.ts";
import { localizePekiEngineText } from "../src/i18n/pekiCopy.ts";
import { GARMIN_SYNC_EXP_MODE_LABELS } from "../src/features/garmin/garminStatus.ts";

installAllCatalogs();
const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const CP_STYLESHEETS = ["src/styles/cp.css", "src/features/camera/camera.css", "src/features/import/import.css", "src/features/knowledge/knowledge.css", "src/features/peki/peki.css", "src/features/peki/pekiTraining.css", "src/features/settings/settings.css", "src/features/progress/progress.css", "src/features/ranking/ranking.css"];

test("CP stylesheets use typography tokens instead of raw font sizes and weights", () => {
  const tokens = read("src/styles/cp-tokens.css");
  for (const name of ["display-lg", "display", "metric", "headline-lg", "headline-md", "title-lg", "body-lg", "title-md", "body-md", "mono-sm", "body-sm", "label-sm"]) {
    assert.match(tokens, new RegExp(`--cp-text-${name}:\\s*\\d+px;`), `token --cp-text-${name}`);
  }
  for (const file of CP_STYLESHEETS) {
    const css = read(file);
    for (const match of css.matchAll(/font-size:\s*([^;]+);/g)) {
      const value = match[1].trim();
      // Single exception: the full-screen camera countdown scales with the viewport.
      if (value === "clamp(72px, 24vw, 140px)") continue;
      assert.doesNotMatch(value.replace(/var\([^)]*\)/g, ""), /\d(px|rem)/, `${file}: raw font-size ${value}`);
    }
    for (const match of css.matchAll(/font-weight:\s*([^;]+);/g)) {
      assert.doesNotMatch(match[1], /^\d+$/, `${file}: raw font-weight ${match[1]}`);
    }
  }
});

test("CpButton keeps safe defaults: type=button, loading disables and announces busy", () => {
  const ui = read("src/components/cp/ui.tsx");
  assert.match(ui, /export type CpButtonVariant = "primary" \| "secondary" \| "ghost" \| "danger";/);
  assert.match(ui, /type = "button"/);
  assert.match(ui, /disabled=\{disabled \|\| loading\}/);
  assert.match(ui, /aria-busy=\{loading \|\| undefined\}/);
  const css = read("src/styles/cp.css");
  for (const selector of [".cp-button--primary", ".cp-button--secondary", ".cp-button--ghost", ".cp-button--danger", ".cp-button:focus-visible", ".cp-button:disabled"]) {
    assert.ok(css.includes(selector), `CSS for ${selector}`);
  }
});

test("EXP is mint everywhere (gold only for notes, coral only for actions)", () => {
  const camera = read("src/features/camera/camera.css");
  const block = camera.slice(camera.indexOf(".cp-camera-exp"), camera.indexOf("}", camera.indexOf(".cp-camera-exp b")) + 1);
  assert.doesNotMatch(block, /--cp-secondary|--cp-xp-gold/, "camera EXP result is not coral or gold");
  const knowledge = read("src/features/knowledge/knowledge.css");
  const exp = knowledge.slice(knowledge.indexOf(".kb-category.is-exp"), knowledge.indexOf("}", knowledge.indexOf(".kb-category.is-exp")) + 1);
  assert.doesNotMatch(exp, /--cp-xp-gold|--cp-secondary/);
});

test("central duration formats: short summaries and HH:MM:SS in the detail view", () => {
  setActiveLocale("de-CH");
  assert.equal(formatShortDuration(34), "34 min");
  assert.equal(formatShortDuration(95), "1 h 35 min");
  assert.equal(formatShortDuration(120), "2 h 00 min");
  assert.equal(formatDurationClock(43 + 38 / 60), "00:43:38");
  for (const file of ["src/components/ActivityList.tsx", "src/pages/ProgressPage.tsx", "src/pages/ActivitiesPage.tsx", "src/features/peki/homePlanSummary.ts"]) {
    assert.doesNotMatch(read(file), /function formatShortDuration/, `${file} has no private duration format`);
  }
});

test("translation catalogs contain no duplicate keys", () => {
  for (const file of ["src/i18n/catalog.de-CH.ts", "src/i18n/catalog.en.ts"]) {
    const seen = new Map();
    for (const [index, line] of read(file).split("\n").entries()) {
      const match = /^\s+"((?:[^"\\]|\\.)*)"\s*:/.exec(line);
      if (!match) continue;
      assert.ok(!seen.has(match[1]), `${file}: duplicate key "${match[1]}" (lines ${seen.get(match[1])} and ${index + 1})`);
      seen.set(match[1], index + 1);
    }
  }
});

test("Garmin block reasons and EXP modes are translated in both locales", () => {
  const keys = ["server status is being checked", "server safety status is unavailable", "server safety status is stale; refresh it", "server Garmin configuration is unavailable", ...Object.values(GARMIN_SYNC_EXP_MODE_LABELS)];
  for (const key of keys) {
    assert.ok(Object.hasOwn(deCH, key) && Object.hasOwn(en, key), `translation for ${key}`);
    assert.notEqual(deCH[key], key, `German value differs from the English key: ${key}`);
  }
  const card = read("src/features/garmin/GarminSettingsCard.tsx");
  assert.doesNotMatch(card, /mode:\s*syncExpMode\s*\?\?/, "the raw mode value is never shown");
});

test("settings show no hard-coded English and German values use the product terms", () => {
  assert.doesNotMatch(read("src/pages/SettingsPage.tsx"), /`Cloud profile for/);
  const visiblePeki = Object.entries(deCH).filter(([, value]) => /\bPEKI\b/.test(value));
  assert.deepEqual(visiblePeki, [], "German UI says Coach Peki or CP, never PEKI");
  const englishPeki = Object.entries(en).filter(([, value]) => /\bPEKI\b/.test(value));
  assert.deepEqual(englishPeki, [], "English UI says Coach Peki or CP, never PEKI");
  setActiveLocale("de-CH");
  assert.equal(t("Experience system"), "EXP-System");
  assert.match(localizePekiEngineText("PEKI braucht mehrere aktuelle Läufe, bevor es deine Vorbereitung einordnet.", "de"), /^Coach Peki braucht/);
  assert.match(localizePekiEngineText("PEKI braucht mehrere aktuelle Läufe, bevor es deine Vorbereitung einordnet.", "en"), /^Coach Peki needs/);
});
