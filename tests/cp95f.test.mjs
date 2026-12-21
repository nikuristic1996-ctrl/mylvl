// Phase 9.5f: wiring of the RPE guide in plan rows, the latest plan adjustment (C5), the analysis, forecast and adaptive
// views. Source-level checks (the components are TSX and use the bundler's module resolution); behaviour is covered by
// tests/e2e/cp-95f.e2e.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("9.5f: new labels exist in German and English", async () => {
  const { deCH, en } = await import("../src/i18n/catalogs.ts");
  for (const key of ["Latest adjustment", "Undo…", "Automatic adjustment", "Plan check confirmed", "Plan check undone", "Plan update",
    "{count} session changed", "{count} sessions changed", "No usable runs in the last 8 weeks yet.", "Runs per active week", "no runs",
    "Week of {date}", "Other distances: current estimate", "{count} prerequisite open", "{count} prerequisites open", "Automation status",
    "Plan engine", "compatible", "Not released", "Suggested changes", "No estimate", "How estimated paces work"]) {
    assert.ok(deCH[key] && en[key], key);
  }
});

test("9.5f P3: the collapsed plan row shows the pace range, else the stored RPE; nothing is estimated", () => {
  const page = read("src/features/peki/PekiPage.tsx");
  assert.match(page, /guide\.pace \? `\$\{formatPaceSeconds\(guide\.pace\.minSecondsPerKm\)\}–\$\{formatPaceSeconds\(guide\.pace\.maxSecondsPerKm\)\} \$\{t\("min\/km"\)\}` : guide\.rpe/);
  assert.match(page, /data-testid="peki-row-guide"/);
  assert.doesNotMatch(page, /rowPaceRange/, "the pace-only row helper is gone");
});

test("9.5f C5: undo is offered only where the existing rules allow it", () => {
  const source = read("src/features/peki/planChanges.ts");
  assert.match(source, /undo: input\.legacyAdaptable && !event\.reverted_at \? "adaptive" : null/, "automatic adjustments: not reverted, plan still adapted by 1.1.0");
  assert.match(source, /undo: !undoneHere && input\.undoablePlanCheck === entry\.id \? "plan" : null/, "plan checks: only the newest undoable one");
  assert.match(source, /UPGRADE_PREFIX\)\) \{\n\s+candidates\.push\(\{[^}]*undo: null/, "the plan update has no undo");
  const page = read("src/features/peki/PekiPage.tsx");
  assert.match(page, /saved\?\.plan\.scientific && scientificActive/, "plan-check undo only while the plan check is active");
  assert.match(page, /filter\(\(entry\) => !isPlanChangeRecord\(entry\)\)/, "structured change records are never quoted in the coach message");
  // The overview link only opens the existing undo (history in the adaptive view or the plan check); it sends nothing itself.
  const block = read("src/features/peki/PekiPlanChange.tsx");
  assert.doesNotMatch(block, /invoke|fetch|supabase/);
});

test("9.5f: the adaptive view keeps one history load, the existing undo and the safety texts", () => {
  const source = read("src/features/peki/PekiAdaptivePreview.tsx");
  assert.equal((source.match(/from\("peki_adaptation_events"\)/g) ?? []).length, 1, "one history query");
  assert.match(source, /action: "revert"/);
  assert.match(source, /data-testid="peki-adaptive-banner"/);
  assert.match(source, /role="alert"/);
});

test("9.5f analysis: missing weeks are not drawn as zero; no chart or tiles without runs", () => {
  const source = read("src/features/peki/PekiTrainingAnalysis.tsx");
  assert.match(source, /distanceKm === null/);
  assert.match(source, /data-testid="peki-analysis-empty"/);
  assert.match(source, /hasRuns \?/);
});
