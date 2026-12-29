// Safety package B-2 / B-4 / F6: staged comparison of the running-core matrix (tests/support/runningCoreMatrix.mjs).
//
// Base: main after Running Only (959d12e, spec B-2 §8 level 8, order A). The Running Only record
// (peki-running-core-matrix.golden.json + .deviations.json, base 9e7d2df) stays the evidence for that step; this file links
// it: every output of 959d12e equals either the 9e7d2df golden output or its classified Running Only deviation.
//
// Each safety stage (one commit per task) is compared with the previous stage by tests/tools/peki-safety-matrix.mjs. A
// case may only change in a stage if the change satisfies that stage's predicate below; anything else is "unexplained"
// and nothing is recorded. The test (tests/pekiRunningCoreMatrix.test.mjs) re-checks the chain of hashes.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildRunningCoreMatrix, firstDifference, NOW, sha256 } from "./runningCoreMatrix.mjs";

/** The version label of the record: later engine versions are compared with it, only the label is replaced (every byte counts). */
export const RECORD_ENGINE_VERSION = "2.0.0";
/** Builds the matrix from a temporary copy of `sharedDir` whose engine version label is the one of the record. */
export async function matrixWithRecordVersion(sharedDir) {
  const root = mkdtempSync(join(tmpdir(), "peki-matrix-"));
  try {
    cpSync(sharedDir, join(root, "shared"), { recursive: true });
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    const file = join(root, "shared/domain/peki/scientific/config.ts"), source = readFileSync(file, "utf8");
    const label = /SCIENTIFIC_ENGINE_VERSION = "[^"]+"/g;
    if (source.match(label)?.length !== 1) throw new Error("exactly one version constant expected");
    writeFileSync(file, source.replace(label, `SCIENTIFIC_ENGINE_VERSION = "${RECORD_ENGINE_VERSION}"`));
    return await buildRunningCoreMatrix(root);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

export const SAFETY_BASE_COMMIT = "959d12e58203a3f4db2e6935a05331c67d76dfa4";
export const SAFETY_REASONS = {
  "B-2": "No load increase in deload, taper and race periods (rules cp-b2-1). Allowed differences against the previous stage: (marker) the audit marker \"rules\":\"cp-b2-1\" in revision/undo change entries and the next-state digest derived from it; (growth-blocked) a growth proposal (progress_quality, progress_long, intro_quality) whose target day is protected is replaced by an info TAPER_PROTECT / DELOAD_WEEK for that day. Plans and upgrades are unchanged.",
  "B-4": "Evidence is used once (B-4). Allowed differences against the previous stage: (marker) the evidence record of a growth revision in its change entry and the next-state digest derived from it; (evidence-consumed) a growth proposal whose evidence was already consumed is replaced by the info EVIDENCE_CONSUMED. Plans and upgrades are unchanged.",
  F6: "Taper anchored to the race date (F6). Allowed differences against the previous stage: only the transition week (the week containing the first taper day) and later weeks of a plan; every earlier week, the phases, the profile, the pace basis and the plan metadata stay byte-identical; no week gains a unit (K-Z). Adaptations change only through their F6-changed input plan, and never in proposals before the transition week. Legacy plans are unchanged.",
  "B-3": "Calendar-week budget and executed-unit spacing (B-3, B-5). Allowed differences against the previous stage: (calendar-blocks) the basis blocks are Monday–Sunday calendar weeks, so only the blocks (dates, and runs that move into another calendar week) and the digests derived from them change while every derived basis value (weekly base, level, axes, long run) stays identical; (week-1-budget) in addition only the first plan week (the week that contains today) may lose running time for minutes already run in that calendar week (B-5): no unit added, total duration not higher; (budget-signal) an adaptation loses a WEEK_BUDGET_REVIEW proposal (rolling 8 days replaced by the calendar week) or gains a reduction for SAME_OR_ADJACENT_HARD_DAY / QUALITY_SPACING next to an executed unit; nothing else changes. Legacy plans are unchanged.",
  "P3-D": "Level-I deload weeks derived from the regular week (Package 3, planner defect fix). Allowed differences against the previous stage: (deload-week) only deload weeks of a plan change; every other week, the phases, the profile, the pace basis and the plan metadata stay byte-identical; a changed deload week has no more units than the nearest earlier loading week and at most 90 % of its minutes (≤ 80 % where the library allows; never above the regular week); (input-plan) an adaptation changes only through its changed input plan, never in proposals outside deload weeks. Legacy plans are unchanged.",
  "LM-2": "Shared load model, stage 2 (E3, O5). Allowed differences against the previous stage: (load-model) in a plan only weeks change, everything else stays byte-identical; in a changed week the same days are used, an easy run may become longer (W05, at most 60 min) while the week stays inside its budget (≤ 105 % of the weekly basis), and a demanding unit that did not fit the budget may become a shorter easy run; an unchanged unit stays byte-identical; no quality unit and no long run is added or longer; only in the last week before the taper (it contains the first taper day) an easy run may be planned on another training day before the taper, at most as much as the loading week before; (input-plan) an adaptation changes only through its changed input plan. Legacy plans are unchanged.",
};

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Masks one audit marker inside change strings and the digest of the next state (which covers the change string). */
function maskMarker(output, pattern) {
  const walk = (v, key) => {
    if (typeof v === "string") return key === "nextDigest" ? "DIGEST" : v.replace(pattern, "");
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(clone(output));
}
const RULES = /,"rules":"cp-b2-1"/g;
const EVIDENCE = /,"evidence":\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g;
const GROWTH = new Set(["progress_quality", "progress_long", "intro_quality"]);

/** Monday (YYYY-MM-DD) of the week that contains the first taper day; weeks before it are outside F6. */
export function transitionMonday(plan, taperDays) {
  const d = new Date(plan.profile.eventDate + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - taperDays);
  const day = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
  return d.toISOString().slice(0, 10);
}
/** K-U: everything of a plan except the weeks from the transition week on is byte-identical. */
function unchangedOutsideTaper(a, b, taper) {
  if (!a?.weeks || !b?.weeks) return equal(a, b);
  const t = transitionMonday(a, taper[goalOf(a)].days);
  const { weeks: wa, ...ra } = a, { weeks: wb, ...rb } = b;
  if (!equal(ra, rb) || wa.length !== wb.length) return false;
  for (let i = 0; i < wa.length; i += 1) {
    if (wa[i].startsOn !== wb[i].startsOn || wa[i].scientific?.deload !== wb[i].scientific?.deload) return false;
    if (wa[i].startsOn < t && !equal(wa[i], wb[i])) return false;
  }
  return true;
}
/** K-Z: no week gains a training unit and no unit lies on a non-training day, the race day or later. */
function noExtraUnits(a, b) {
  if (!a?.weeks || !b?.weeks) return true;
  const units = (w) => w.workouts.filter((x) => x.kind !== "race");
  const weekday = (d) => new Date(d + "T00:00:00Z").getUTCDay();
  return b.weeks.every((w, i) => units(w).length <= units(a.weeks[i]).length &&
    units(w).every((x) => x.date < b.profile.eventDate && b.profile.trainingDays.includes(weekday(x.date))));
}
const goalOf = (plan) => ({ 5: "5k", 10: "10k", 21.0975: "hm", 42.195: "m" })[plan.profile.distanceKm];

/**
 * Classifies the difference of one case between the previous stage (`prev`) and this stage (`cur`) for `reason`.
 * `ctx` gives the stage's plan case (same id suffix) on both sides and the engine helpers of this stage.
 * Returns the sub-class or null (unexplained).
 */
export function classifyStage(reason, prev, cur, ctx) {
  if (reason === "B-2") {
    if (cur.kind !== "adapt") return null;
    if (equal(maskMarker(prev.output, RULES), maskMarker(cur.output, RULES))) return "marker";
    if (!equal(ctx.planPrev.output, ctx.planCur.output)) return null;
    const plan = ctx.planCur.output.plan;
    const key = (p) => p.action + "|" + p.workoutId;
    const curKeys = new Set((cur.output.proposals ?? []).map(key));
    const removed = (prev.output.proposals ?? []).filter((p) => !curKeys.has(key(p)));
    if (!removed.length || !removed.every((p) => GROWTH.has(p.action) && ctx.protectionOf(plan, p.date) !== null &&
      (cur.output.proposals ?? []).some((q) => q.action === "info" && q.date === p.date && (q.reason === "TAPER_PROTECT" || q.reason === "DELOAD_WEEK")))) return null;
    return "growth-blocked";
  }
  if (reason === "B-4") {
    if (cur.kind !== "adapt") return null;
    if (equal(maskMarker(prev.output, EVIDENCE), maskMarker(cur.output, EVIDENCE))) return "marker";
    const key = (p) => p.action + "|" + p.workoutId;
    const curKeys = new Set((cur.output.proposals ?? []).map(key));
    const removed = (prev.output.proposals ?? []).filter((p) => !curKeys.has(key(p)));
    if (removed.length && removed.every((p) => GROWTH.has(p.action)) && (cur.output.proposals ?? []).some((q) => q.action === "info" && q.reason === "EVIDENCE_CONSUMED")) return "evidence-consumed";
    return null;
  }
  if (reason === "B-3") return classifyB3(prev, cur, ctx);
  if (reason === "P3-D") return classifyDeload(prev, cur, ctx);
  if (reason === "LM-2") return classifyLoadModel(prev, cur, ctx);
  if (reason === "F6") {
    if (cur.kind === "plan") return prev.output.status === "planCandidate" && cur.output.status === "planCandidate" && unchangedOutsideTaper(prev.output.plan, cur.output.plan, ctx.taper) &&
      noExtraUnits(prev.output.plan, cur.output.plan) ? "taper-weeks" : null;
    if (cur.kind === "upgrade") {
      if (!equal(prev.output.legacy, cur.output.legacy)) return null;
      const a = prev.output.upgrade, b = cur.output.upgrade;
      if (!a?.next || !b?.next) return null;
      const strip = (u) => ({ ...u, next: null, nextDigest: "DIGEST", weeks: null, added: null, kept: null, replaced: null, reasons: null });
      return equal(strip(a), strip(b)) && unchangedOutsideTaper(a.next.plan, b.next.plan, ctx.taper) && noExtraUnits(a.next.plan, b.next.plan) ? "taper-weeks" : null;
    }
    if (cur.kind === "adapt") {
      if (equal(ctx.planPrev.output, ctx.planCur.output)) return null;
      const plan = ctx.planCur.output.plan;
      const t = transitionMonday(plan, ctx.taper[goalOf(plan)].days);
      const early = (o) => (o.proposals ?? []).filter((p) => !p.date || p.date < t);
      return equal(early(prev.output), early(cur.output)) ? "input-plan" : null;
    }
    return null;
  }
  return null;
}

export const outputSha = (c) => sha256(JSON.stringify(c.output));
export { firstDifference };

/** B-3: masks the content of the basis blocks (calendar weeks now) and the digests that cover them; the basis derived from them stays compared. */
function maskBlocks(output) {
  const walk = (v, key) => {
    if (key === "nextDigest" && typeof v === "string") return "DIGEST";
    if (key === "blocks" && Array.isArray(v)) return v.map((b) => ({ index: b.index }));
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(clone(output));
}
/** Monday of the matrix day (the calendar week that contains today). */
const CURRENT_MONDAY = (() => { const d = new Date(NOW.slice(0, 10) + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
/** Plans equal after masking; only the week that contains today may lose running time (no unit added, duration not higher). */
function b3Plan(a, b) {
  if (!a?.weeks || !b?.weeks) return equal(a, b) ? "calendar-blocks" : null;
  const ma = maskBlocks(a), mb = maskBlocks(b);
  if (equal(ma, mb)) return "calendar-blocks";
  const { weeks: wa, ...ra } = ma, { weeks: wb, ...rb } = mb;
  if (!equal(ra, rb) || wa.length !== wb.length) return null;
  const i = wa.findIndex((w) => w.startsOn === CURRENT_MONDAY);
  if (i < 0 || !wa.every((w, j) => j === i || equal(w, wb[j]))) return null;
  const units = (w) => w.workouts.filter((x) => x.kind !== "race");
  const minutes = (w) => units(w).reduce((sum, x) => sum + (x.scientific?.durationSeconds ?? 0), 0);
  const head = (w) => ({ ...w, workouts: null, plannedKm: null, scientific: { ...w.scientific, plannedMinutes: null, qualityMinutes: null, reasonCodes: (w.scientific?.reasonCodes ?? []).filter((r) => r !== "WEEK_BUDGET_REVIEW") } });
  if (!equal(head(wa[i]), head(wb[i])) || units(wb[i]).length > units(wa[i]).length || minutes(wb[i]) > minutes(wa[i])) return null;
  const before = new Map(units(wa[i]).map((x) => [x.id, x]));
  return units(wb[i]).every((x) => equal(before.get(x.id), x)) ? "week-1-budget" : null;
}
function classifyB3(prev, cur, ctx) {
  if (cur.kind === "plan") return prev.output.status === cur.output.status ? b3Plan(prev.output.plan, cur.output.plan) : null;
  if (cur.kind === "upgrade") {
    if (!equal(prev.output.legacy, cur.output.legacy)) return null;
    const a = prev.output.upgrade, b = cur.output.upgrade;
    if (!a?.next || !b?.next) return null;
    const strip = (u) => ({ ...u, next: null, nextDigest: "DIGEST", weeks: null, added: null, kept: null, replaced: null, reasons: null });
    if (!equal(strip(a), strip(b))) return null;
    const { plan: pa, ...na } = a.next, { plan: pb, ...nb } = b.next;
    return equal(maskBlocks(na), maskBlocks(nb)) ? b3Plan(pa, pb) : null;
  }
  if (cur.kind === "adapt") {
    const key = (p) => p.action + "|" + p.reason + "|" + p.workoutId;
    const before = prev.output.proposals ?? [], after = cur.output.proposals ?? [];
    const removed = before.filter((p) => !after.some((q) => key(q) === key(p)));
    const added = after.filter((q) => !before.some((p) => key(p) === key(q)));
    if (!removed.every((p) => p.reason === "WEEK_BUDGET_REVIEW")) return null;
    if (!added.every((q) => q.action === "reduce" && (q.reason === "SAME_OR_ADJACENT_HARD_DAY" || q.reason === "QUALITY_SPACING"))) return null;
    const { preview: va, proposals: _pa, status: sa, ...ra } = prev.output, { preview: vb, proposals: _pb, status: sb, ...rb } = cur.output;
    if (!equal(maskBlocks(ra), maskBlocks(rb))) return null;
    // The status follows the proposals: without an actionable proposal left it is noChange.
    if (removed.length || added.length) return sa === sb || (sb === "noChange" && after.every((q) => q.action === "info")) ? "budget-signal" : null;
    if (sa !== sb) return null;
    // Unchanged proposals: the preview may differ only through the B-3-changed input plan.
    if (equal(maskBlocks(va), maskBlocks(vb))) return "calendar-blocks";
    return equal(ctx.planPrev.output, ctx.planCur.output) ? null : "week-1-budget";
  }
  return null;
}

/** P3-D: only deload weeks change; each changed deload week stays below its nearest earlier loading week (≤ 90 %, no extra unit). */
function deloadPlan(a, b) {
  if (!a?.weeks || !b?.weeks) return equal(a, b) ? "deload-week" : null;
  const { weeks: wa, warnings: _xa, ...ra } = a, { weeks: wb, warnings: _xb, ...rb } = b;
  if (!equal(ra, rb) || wa.length !== wb.length) return null;
  const units = (w) => w.workouts.filter((x) => x.kind !== "race");
  const minutes = (w) => units(w).reduce((sum, x) => sum + (x.scientific?.durationSeconds ?? 0), 0);
  const head = (w) => ({ ...w, workouts: null, plannedKm: null, scientific: { ...w.scientific, plannedMinutes: null, longShare: null, reasonCodes: (w.scientific?.reasonCodes ?? []).filter((r) => r !== "WEEK_BUDGET_REVIEW" && r !== "LONG_SHARE_REVIEW") } });
  let changed = 0;
  for (let i = 0; i < wa.length; i += 1) {
    if (equal(wa[i], wb[i])) continue;
    if (!wb[i].scientific?.deload || !wa[i].scientific?.deload || !equal(head(wa[i]), head(wb[i]))) return null;
    let j = i - 1;
    while (j >= 0 && (wb[j].scientific?.deload || !units(wb[j]).length)) j -= 1;
    if (j >= 0 && (units(wb[i]).length > units(wb[j]).length || minutes(wb[i]) > 0.9 * minutes(wb[j]) + 1e-6)) return null;
    if (j < 0 && minutes(wb[i]) > minutes(wa[i])) return null;
    changed += 1;
  }
  return changed || equal(a, b) ? "deload-week" : null;
}
/** First taper day of a plan (YYYY-MM-DD). */
function pekiTaperStart(plan, taper) {
  const d = new Date(plan.profile.eventDate + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - taper[goalOf(plan)].days);
  return d.toISOString().slice(0, 10);
}
/** LM-2: only easy runs grow (W05 ≤ 60 min, week ≤ 105 % of the basis); a demanding unit may only become a shorter easy run. */
function loadModelPlan(a, b, taper) {
  if (!a?.weeks || !b?.weeks) return equal(a, b) ? "load-model" : null;
  const { weeks: wa, warnings: _xa, ...ra } = a, { weeks: wb, warnings: _xb, ...rb } = b;
  if (!equal(ra, rb) || wa.length !== wb.length) return null;
  const units = (w) => w.workouts.filter((x) => x.kind !== "race"), minutes = (x) => (x.scientific?.durationSeconds ?? (x.durationMinutes ?? 0) * 60) / 60;
  const head = (w) => ({ ...w, workouts: null, plannedKm: null, scientific: { ...w.scientific, plannedMinutes: null, qualityMinutes: null, longShare: null, reasonCodes: (w.scientific?.reasonCodes ?? []).filter((r) => r !== "WEEK_BUDGET_REVIEW" && r !== "LONG_SHARE_REVIEW") } });
  for (let i = 0; i < wa.length; i += 1) {
    if (equal(wa[i], wb[i])) continue;
    if (!equal(head(wa[i]), head(wb[i]))) return null;
    const taperFrom = pekiTaperStart(b, taper), sum = (w) => units(w).reduce((s, x) => s + minutes(x), 0);
    const lastBeforeTaper = wb[i].startsOn < taperFrom && transitionMonday(b, taper[goalOf(b)].days) <= wb[i].startsOn && i > 0 && sum(wb[i]) <= Math.max(...wb.slice(Math.max(0, i - 2), i).map(sum)) + 1e-6;
    const before = new Map(units(wa[i]).map((x) => [x.date, x])), weekly = b.scientific.basis.weeklyMinutes;
    for (const x of units(wb[i])) {
      const old = before.get(x.date);
      if (old && equal(old, x)) continue;
      if (!old && x.kind === "easy" && lastBeforeTaper && x.date < taperFrom && minutes(x) <= 60) continue;
      if (!old || x.kind !== "easy" || minutes(x) > 60) return null;
      if (old.kind !== "easy" && minutes(x) > minutes(old)) return null;
    }
    if (weekly !== undefined && units(wb[i]).reduce((s, x) => s + minutes(x), 0) > Math.max(weekly * 1.05, units(wa[i]).reduce((s, x) => s + minutes(x), 0)) + 1e-6) return null;
  }
  return "load-model";
}
function classifyLoadModel(prev, cur, ctx) {
  if (cur.kind === "plan") return prev.output.status === cur.output.status ? loadModelPlan(prev.output.plan, cur.output.plan, ctx.taper) : null;
  if (cur.kind === "upgrade") {
    if (!equal(prev.output.legacy, cur.output.legacy)) return null;
    const a = prev.output.upgrade, b = cur.output.upgrade;
    if (!a?.next || !b?.next) return null;
    const strip = (u) => ({ ...u, next: null, nextDigest: "DIGEST", weeks: null, added: null, kept: null, replaced: null, reasons: null });
    if (!equal(strip(a), strip(b))) return null;
    const { plan: pa, ...na } = a.next, { plan: pb, ...nb } = b.next;
    return equal(na, nb) ? loadModelPlan(pa, pb, ctx.taper) : null;
  }
  return cur.kind === "adapt" && !equal(ctx.planPrev.output, ctx.planCur.output) ? "input-plan" : null;
}
function classifyDeload(prev, cur, ctx) {
  if (cur.kind === "plan") return prev.output.status === cur.output.status ? deloadPlan(prev.output.plan, cur.output.plan) : null;
  if (cur.kind === "upgrade") {
    if (!equal(prev.output.legacy, cur.output.legacy)) return null;
    const a = prev.output.upgrade, b = cur.output.upgrade;
    if (!a?.next || !b?.next) return null;
    const strip = (u) => ({ ...u, next: null, nextDigest: "DIGEST", weeks: null, added: null, kept: null, replaced: null, reasons: null });
    if (!equal(strip(a), strip(b))) return null;
    const { plan: pa, ...na } = a.next, { plan: pb, ...nb } = b.next;
    return equal(na, nb) ? deloadPlan(pa, pb) : null;
  }
  if (cur.kind === "adapt") {
    if (equal(ctx.planPrev.output, ctx.planCur.output)) return null;
    const plan = ctx.planCur.output.plan;
    const deloadDays = new Set((plan?.weeks ?? []).filter((w) => w.scientific?.deload).flatMap((w) => Array.from({ length: 7 }, (_, k) => { const d = new Date(w.startsOn + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); })));
    const outside = (o) => (o.proposals ?? []).filter((p) => !p.date || !deloadDays.has(p.date));
    return equal(outside(prev.output), outside(cur.output)) ? "input-plan" : null;
  }
  return null;
}
