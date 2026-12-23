// Package 1 UI (src/features/peki/PekiPackage1Panel.tsx), rendered to static HTML in DE and EN. Synthetic data only.
// Checks the approval gate, the mandatory uncertainty notes, the "own entry, not verified" label of references and
// that no long-run step, potential value or "scientifically proven" wording appears.
import test from "node:test";
import assert from "node:assert/strict";
import { loadPackage1Renderer } from "./support/package1Render.mjs";

import { PROFILES, planOf, approvalsFor, hist, ref, BLOCKS } from "./support/package1Fixtures.mjs";

const ALL = approvalsFor();
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const FORBIDDEN = /scientifically (proven|established)|wissenschaftlich (belegt|gesichert|erwiesen)|medizinisch empfohlen|medically recommended|guarantee|garantiert|you will (reach|achieve)|du wirst (erreichen|schaffen)/i;

test("hidden in production: scientific mode on but no approvals, or approvals but scientific mode off, or no MED-19", async () => {
  const { render } = await loadPackage1Renderer();
  for (const key of Object.keys(PROFILES)) {
    const plan = planOf(key);
    assert.equal(render(plan, { scientificActive: true }), "", `${key}: no approval documented`);
    assert.equal(render(plan, { scientificActive: false, approvals: ALL }), "", `${key}: scientific mode off`);
    assert.equal(render(plan, { scientificActive: true, approvals: approvalsFor(BLOCKS, false) }), "", `${key}: wording not approved (MED-19)`);
  }
  // A single approved block shows only its own section.
  const only = render(planOf("M-4:20"), { approvals: approvalsFor(["progression_corridor"]) });
  assert.match(only, /data-testid="p1-long"/);
  for (const id of ["p1-data", "p1-capacity", "p1-goal"]) assert.doesNotMatch(only, new RegExp(`data-testid="${id}"`), id);
});

test("all four distances render in DE and EN with Coach Peki wording, no promise and no unverified claim", async () => {
  const { render } = await loadPackage1Renderer();
  for (const locale of ["en", "de-CH"]) {
    for (const key of Object.keys(PROFILES)) {
      const html = render(planOf(key), { locale, approvals: ALL });
      const body = text(html);
      assert.match(html, /data-testid="peki-package1"/, `${key} ${locale}`);
      assert.match(body, locale === "en" ? /Coach Peki recommendations/ : /Empfehlungen von Coach Peki/, `${key} ${locale}: labelled as recommendation`);
      assert.doesNotMatch(body, FORBIDDEN, `${key} ${locale}`);
      assert.doesNotMatch(body, /\bP1 /, `${key} ${locale}: no untranslated key`);
      assert.match(html, /data-testid="p1-long"/);
      assert.doesNotMatch(body, /\b110\b|\b130\b|\b98\b/, `${key} ${locale}: no step or potential value`);
    }
  }
  const de = text(render(planOf("B-5K"), { locale: "de-CH", approvals: ALL }));
  assert.match(de, /Vorläufiger Plan/);
  assert.match(de, /Auf deiner aktuellen Stufe bleibt der lange Lauf beim Planwert/);
  const hm = text(render(planOf("HM-2h"), { locale: "de-CH", approvals: ALL }));
  assert.match(hm, /Aktueller Planwert: 80 min/);
  assert.match(hm, /erst nach deiner Bestätigung/);
  assert.match(hm, /noch nicht verfügbar/);
  assert.match(hm, /Empfehlung von Coach Peki: etwa 90 min langer Lauf/);
});

test("goal time: mandatory, understandable uncertainty note and the reference shown as an own, unverified entry", async () => {
  const { render } = await loadPackage1Renderer();
  const en = render(planOf("M-4:20"), { locale: "en", approvals: ALL });
  const enText = text(en);
  assert.match(en, /data-testid="p1-goal-uncertainty"/);
  assert.match(enText, /study with recreational runners/);
  assert.match(enText, /often differs by 15 minutes or more/);
  assert.match(enText, /not a prediction for you personally/);
  assert.match(enText, /about 4 h 30 min/);
  assert.doesNotMatch(enText, /4:25|4:35|4:30:30|4 h 25|4 h 35/, "rounded orientation value only, no range and no seconds precision");
  assert.match(en, /data-verified="false"/);
  assert.match(enText, /Based on your own entry .* Coach Peki cannot verify it/);
  const de = text(render(planOf("M-4:20"), { locale: "de-CH", approvals: ALL }));
  assert.match(de, /weicht oft um 15 Minuten oder mehr ab/);
  assert.match(de, /keine Prognose für dich persönlich/);
  assert.match(de, /Beruht auf deiner eigenen Angabe .* kann sie nicht überprüfen/);
  // Riegel distances also carry a note.
  assert.match(text(render(planOf("R-10K"), { locale: "en", approvals: ALL })), /rough estimate/);
  // Not assessable cases explain why, without an estimate.
  const beginner = text(render(planOf("B-5K"), { locale: "en", approvals: ALL }));
  assert.match(beginner, /Not assessable · No race result entered/);
  const trainingTest = text(render(planOf("R-10K", { base: { refs: [ref(5, 26, "2026-12-05", "training_test")] } }), { locale: "en", approvals: ALL }));
  assert.match(trainingTest, /Only race results are used/);
});

test("short history: beginner provisional, experienced newcomer based on own details (DE/EN)", async () => {
  const { render } = await loadPackage1Renderer();
  const newcomer = planOf("HM-2h", { acts: hist(1, [[0, 40], [2, 45], [3, 40], [6, 80]], 360), profile: { currentWeeklyKm: 34, recentLongestKm: 13, recentConsistencyWeeks: 20 } });
  assert.match(render(newcomer, { locale: "en", approvals: ALL }), /data-class="S"/);
  assert.match(text(render(newcomer, { locale: "de-CH", approvals: ALL })), /Auf Basis deiner Angaben/);
  assert.match(text(render(newcomer, { locale: "en", approvals: ALL })), /Four weeks of recorded runs are needed first/);
  assert.match(render(planOf("B-5K"), { locale: "en", approvals: ALL }), /data-class="A"/);
  assert.match(render(planOf("M-4:20"), { locale: "en", approvals: ALL }), /data-class="D"/);
});

test("Codex P2 regression in the UI: after a one-off 90-min step the panel still shows 85 min and no sufficient state", async () => {
  const { render } = await loadPackage1Renderer();
  const { codexHmCase, confirmLongSteps } = await import("./support/package1Fixtures.mjs");
  const [step] = await confirmLongSteps(codexHmCase(), 1);
  const html = render(step.plan, { locale: "de-CH", approvals: ALL });
  assert.match(html, /data-testid="p1-capacity" data-state="future_possible"/);
  const body = text(html);
  assert.match(body, /Aktueller Planwert: 85 min/);
  assert.match(body, /langer Lauf 85 min \(Planwert\)/);
  assert.doesNotMatch(body, /\b90 min\b(?! langer Lauf)/, "the one-off 90 min appears only as the recommendation, never as plan value");
});
