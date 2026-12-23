// Safety package B-2 / B-4 / F6: staged comparison of the running-core matrix (tests/support/runningCoreMatrix.mjs).
//
// Base: main after Running Only (959d12e, spec B-2 §8 level 8, order A). The Running Only record
// (peki-running-core-matrix.golden.json + .deviations.json, base 9e7d2df) stays the evidence for that step; this file links
// it: every output of 959d12e equals either the 9e7d2df golden output or its classified Running Only deviation.
//
// Each safety stage (one commit per task) is compared with the previous stage by tests/tools/peki-safety-matrix.mjs. A
// case may only change in a stage if the change satisfies that stage's predicate below; anything else is "unexplained"
// and nothing is recorded. The test (tests/pekiRunningCoreMatrix.test.mjs) re-checks the chain of hashes.
import { firstDifference, sha256 } from "./runningCoreMatrix.mjs";

export const SAFETY_BASE_COMMIT = "959d12e58203a3f4db2e6935a05331c67d76dfa4";
export const SAFETY_REASONS = {
  "B-2": "No load increase in deload, taper and race periods (rules cp-b2-1). Allowed differences against the previous stage: (marker) the audit marker \"rules\":\"cp-b2-1\" in revision/undo change entries and the next-state digest derived from it; (growth-blocked) a growth proposal (progress_quality, progress_long, intro_quality) whose target day is protected is replaced by an info TAPER_PROTECT / DELOAD_WEEK for that day. Plans and upgrades are unchanged.",
  "B-4": "Evidence is used once (B-4). Allowed differences against the previous stage: (marker) the evidence record of a growth revision in its change entry and the next-state digest derived from it; (evidence-consumed) a growth proposal whose evidence was already consumed is replaced by the info EVIDENCE_CONSUMED. Plans and upgrades are unchanged.",
  F6: "Taper anchored to the race date (F6). Allowed differences against the previous stage: only the transition week (the week containing the first taper day) and later weeks of a plan; every earlier week, the phases, the profile, the pace basis and the plan metadata stay byte-identical; no week gains a unit (K-Z). Adaptations change only through their F6-changed input plan, and never in proposals before the transition week. Legacy plans are unchanged.",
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
