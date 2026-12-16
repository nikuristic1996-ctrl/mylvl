// Phase 9.5c: header, menu and navigation (source and pure-function checks, synthetic values) and the
// deterministic test clock of the browser tests.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { garminMenuState, GARMIN_MENU_STATE_LABELS } from "../src/features/garmin/garminMenuStatus.ts";
import { mobileNav } from "../src/app/navigation.ts";
import { zurichDay } from "../src/features/activities/activityWeek.ts";
import { deCH, en } from "../src/i18n/catalogs.ts";
import { localDay, zurichNoonAnchor } from "./e2e/support/harness.mjs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("header shows no streak or bell placeholder and keeps title, date and the menu", () => {
  const shell = read("src/app/AppShell.tsx");
  assert.doesNotMatch(shell, /\bFlame\b|\bBell\b|cp-status-chip|is-concept/, "no streak or bell symbol in the header");
  assert.match(shell, /cp-header-title/);
  assert.match(shell, /cp-header-date/);
  assert.match(shell, /cp-menu-button/);
  const css = read("src/styles/cp.css");
  assert.match(css, /env\(safe-area-inset-top\)/, "header respects the top safe area");
  assert.doesNotMatch(css, /\.cp-header-title\.breadcrumb\s*\{\s*display:\s*none/, "the title is no longer hidden on phones");
});

test("Garmin menu state uses only loaded data and never claims a connection it cannot see", () => {
  const ready = { signedIn: true, cloudState: "ready" };
  assert.equal(garminMenuState({ ...ready, signedIn: false, sync: null, importedCount: 0 }), "signed_out");
  assert.equal(garminMenuState({ ...ready, cloudState: "loading", sync: undefined, importedCount: 0 }), "loading");
  assert.equal(garminMenuState({ ...ready, cloudState: "error", sync: null, importedCount: 3 }), "unavailable");
  assert.equal(garminMenuState({ ...ready, sync: undefined, importedCount: 3 }), "unavailable", "a failed status read is not 'not connected'");
  assert.equal(garminMenuState({ ...ready, sync: null, importedCount: 0 }), "not_connected");
  assert.equal(garminMenuState({ ...ready, sync: { lastSuccessfulSyncAt: "2026-12-01T07:45:00Z", lastErrorCode: null }, importedCount: 0 }), "connected");
  assert.equal(garminMenuState({ ...ready, sync: null, importedCount: 2 }), "connected");
  assert.equal(garminMenuState({ ...ready, sync: { lastSuccessfulSyncAt: "2026-12-01T07:45:00Z", lastErrorCode: "garmin_rate_limited" }, importedCount: 2 }), "sync_failed");
  for (const key of [...Object.values(GARMIN_MENU_STATE_LABELS), "Last sync: {date}", "Last sync: never"]) {
    assert.ok(Object.hasOwn(deCH, key) && Object.hasOwn(en, key), `translation for ${key}`);
  }
  const menu = read("src/pages/MenuPage.tsx");
  assert.doesNotMatch(menu, /garmin-personal|invokeForScope|onSync|Sync now/, "the menu neither calls Garmin nor offers a sync");
  const load = read("src/services/supabaseData.ts");
  assert.match(load, /from\("garmin_sync_state"\)\.select\("last_successful_sync_at,last_error_code"\)\.eq\("user_id", userId\)/, "own row, two columns, in the existing load");
});

test("menu entries each use their own icon; bottom navigation keeps five entries with CP centred and «Start»/«Home»", () => {
  const menu = read("src/pages/MenuPage.tsx");
  const list = menu.slice(menu.indexOf('<nav className="cp-list"'), menu.indexOf("</nav>"));
  const icons = [...list.matchAll(/className="cp-list-row[^"]*"[^>]*>\s*<([A-Z]\w+) size/g)].map((match) => match[1]);
  const signedInRows = icons.filter((icon) => icon !== "LogIn");
  assert.ok(signedInRows.length >= 9, `found ${signedInRows.join(", ")}`);
  assert.equal(new Set(signedInRows).size, signedInRows.length, `duplicate menu icon: ${signedInRows.join(", ")}`);
  assert.deepEqual(mobileNav.map((item) => item.to), ["/", "/activities", "/peki", "/feed", "/ranking"]);
  assert.equal(mobileNav.findIndex((item) => item.center), 2);
  assert.equal(deCH.Home, "Start");
  assert.equal(en.Home, "Home");
});

test("browser-test clock: 12:00 Europe/Zurich of the last passed noon, local days in Zurich", () => {
  const samples = ["2026-12-15T22:59:00Z", "2026-12-15T23:30:00Z", "2026-12-16T00:30:00Z", "2026-12-16T10:59:00Z", "2026-12-16T11:01:00Z",
    "2026-03-29T00:30:00Z", "2026-03-29T10:30:00Z", "2026-10-25T00:30:00Z", "2026-07-01T09:59:00Z", "2026-07-01T22:30:00Z"];
  for (const sample of samples) {
    const now = Date.parse(sample);
    const anchor = zurichNoonAnchor(now);
    assert.ok(anchor <= now && now - anchor < 24 * 3_600_000 + 3_600_000, `${sample}: anchor within the last day`);
    const wall = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(anchor);
    assert.equal(wall, "12:00", `${sample}: anchor at noon in Zurich`);
    // Two hours either side of the anchor stay on its Zurich day: "minutes ago" never crosses midnight.
    assert.equal(zurichDay(anchor - 2 * 3_600_000), zurichDay(anchor));
  }
  assert.equal(localDay(), zurichDay(Date.now()), "localDay() is the Zurich calendar day the app uses");
  assert.equal(localDay(1), new Date(Date.parse(`${zurichDay(Date.now())}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10));
});
