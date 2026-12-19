import test from "node:test";
import assert from "node:assert/strict";
import { blockedSafetyState, checkInSafetyState, effectiveSafetyState, safetyBlocksTraining, parseScientificStatus, readinessPayload, scientificProfilePayload, newScientificRequestId } from "../src/features/peki/scientificProtocol.ts";
import { SCIENTIFIC_ENGINE_VERSION } from "../shared/domain/peki/scientific/config.ts";
import { readFileSync, existsSync } from "node:fs";

// Phase 9.5d.5 (A-T44 replacement): the browser cannot switch the scientific engine on. Activation is server state only.

const ok = (access, extra = {}) => ({ status: 200, body: { engineVersion: SCIENTIFIC_ENGINE_VERSION, access, active: true, ...extra } });

test("status: active only with pilot mode, grant, opt-in, the server flag and a matching engine version", () => {
  assert.equal(parseScientificStatus(ok({ mode: "pilot", granted: true, optedIn: true })).active, true);
  for (const access of [{ mode: "off", granted: true, optedIn: true }, { mode: "pilot", granted: false, optedIn: true }, { mode: "pilot", granted: true, optedIn: false },
    { mode: "pilot", granted: "true", optedIn: true }, { mode: "pilot", granted: true, optedIn: 1 }]) {
    assert.equal(parseScientificStatus(ok(access)).active, false, JSON.stringify(access));
  }
  assert.equal(parseScientificStatus(ok({ mode: "pilot", granted: true, optedIn: true }, { active: false })).active, false, "the server flag decides");
  assert.equal(parseScientificStatus(ok({ mode: "pilot", granted: true, optedIn: true }, { engineVersion: "2.1.0" })).active, false, "version contract");
  assert.equal(parseScientificStatus({ status: 403, body: { access: { mode: "pilot", granted: true, optedIn: true }, active: true } }), null);
  assert.equal(parseScientificStatus({ status: 200, body: { active: true } }), null);
  assert.equal(parseScientificStatus({ status: 200, body: { access: { mode: "on" }, active: true } }), null);
});

test("the old browser gate is gone: no localStorage or test-context flag can activate the engine", () => {
  assert.equal(existsSync(new URL("../src/features/peki/scientificContext.ts", import.meta.url)), false);
  for (const file of ["scientificServer.ts", "scientificProtocol.ts", "PekiPage.tsx", "PekiPlanUpgradeCard.tsx", "usePekiCoachState.ts"]) {
    const source = readFileSync(new URL("../src/features/peki/" + file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /localStorage|VITE_PEKI_SCIENTIFIC_TEST_CONTEXT|test_only|generateScientificPlan|previewScientificUpgrade|adaptScientificPlan|peki_upgrade_plan/, file);
  }
});

test("profile payload: documented keys only, never observedTraining or readiness, no empty optional values", () => {
  const payload = scientificProfilePayload({ eventName: "Lauf", eventDate: "2027-05-01", distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 8,
    experience: "beginner", trainingDays: [1, 3], footballDays: [], goalTimeMinutes: 0, limitationNote: "", longRunDay: undefined,
    observedTraining: { weeks: 99 }, readiness: { recovery: "fresh" }, isAdmin: true, scientific: { policy: "approved" } });
  assert.deepEqual(Object.keys(payload).sort(), ["currentWeeklyKm", "distanceKm", "eventDate", "eventName", "experience", "footballDays", "recentLongestKm", "trainingDays"]);
});

test("readiness payload never carries a client timestamp", () => {
  assert.equal(readinessPayload(undefined), undefined);
  assert.equal(readinessPayload({ complaints: "none" }), undefined);
  assert.deepEqual(readinessPayload({ recovery: "tired", complaints: "none", warningSigns: false, reportedAt: "2020-01-01T00:00:00Z" }), { recovery: "tired", complaints: "none" });
  assert.deepEqual(readinessPayload({ warningSigns: true }), { warningSigns: true });
});

test("request ids match the server format", () => {
  for (let i = 0; i < 20; i++) assert.match(newScientificRequestId(), /^[A-Za-z0-9_-]{8,80}$/);
});

test("blocked create reply: the server's safety string selects the specific stop text", () => {
  assert.equal(blockedSafetyState("stopEmergency"), "stopEmergency");
  assert.equal(blockedSafetyState("stopMedical"), "stopMedical");
  assert.equal(blockedSafetyState("hold"), "hold");
  assert.equal(blockedSafetyState({ state: "stopMedical" }), "stopMedical", "object form stays accepted");
  for (const value of [undefined, null, "", "normal", "reduced", "unknown", "STOPEMERGENCY", 5, { state: "normal" }, ["stopEmergency"]]) {
    assert.equal(blockedSafetyState(value), "hold", JSON.stringify(value));
  }
});

test("plan check-in safety reaches the training calls to action: the stricter state wins", () => {
  assert.equal(checkInSafetyState({ state: "stopEmergency" }), "stopEmergency");
  assert.equal(checkInSafetyState("hold"), "hold");
  for (const value of [undefined, null, "", "STOP", { state: "bogus" }, 3]) assert.equal(checkInSafetyState(value), null, JSON.stringify(value));
  assert.equal(effectiveSafetyState("normal", "stopEmergency"), "stopEmergency", "a check-in stop overrides a normal profile");
  assert.equal(effectiveSafetyState("stopMedical", "normal"), "stopMedical", "a fresh check-in never lifts a saved stop");
  assert.equal(effectiveSafetyState("reduced", null), "reduced");
  assert.equal(effectiveSafetyState("unknown", "hold"), "hold");
  for (const state of ["stopEmergency", "stopMedical", "hold"]) assert.equal(safetyBlocksTraining(state), true, state);
  for (const state of ["normal", "unknown", "reduced"]) assert.equal(safetyBlocksTraining(state), false, state);
});
