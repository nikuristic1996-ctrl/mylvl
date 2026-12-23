// Package 2 decision template – reproducible simulation (analysis only, no product code).
// Run: node --experimental-strip-types --no-warnings docs/scientific-training/repro-package2/package2-sim.mjs
// Uses the REAL engine (planner, basis assessment, Package 1 capacity check). The Package 2 rules marked [PROPOSAL]
// exist only in this script; they are candidates for the decision template, not product behaviour.
import { writeFileSync } from "node:fs";
import { TEST_ONLY_CONTEXT, H } from "../../../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan, longRunCaps, phaseCalendar } from "../../../shared/domain/peki/scientific/planner.ts";
import { assessBasis } from "../../../shared/domain/peki/scientific/observation.ts";
import { goalCapacity } from "../../../shared/domain/peki/scientific/package1.ts";
import { RUNNING_FOUNDATIONS } from "../../../shared/domain/peki/scientific/runningFoundations.ts";
import { longVariants, template, totalSeconds } from "../../../shared/domain/peki/scientific/library.ts";
import { pekiAddDays, pekiMondayOf } from "../../../shared/domain/peki/pekiRunEligibility.ts";

const START = "2026-12-23";
const MON0 = pekiMondayOf(START);
const DIST = { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 };
const at = (d, t = "18:00") => `${d}T${t}:00.000Z`;
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const act = (id, day, min, pace, extra = {}) => ({ id, type: "running", date: at(day, "05:00"), duration: Math.round(min * 10) / 10,
  distance: Math.round(min * 60 / pace * 100) / 100, source: "screenshot", validationStatus: "user_confirmed", ...extra });
const hist = (weeks, pattern, pace) => {
  const a = [];
  for (let w = 1; w <= weeks; w++) for (const [d, m] of pattern) a.push(act(`h${w}-${d}`, pekiAddDays(MON0, -7 * w + d), m, pace));
  return a;
};
const CAP_CTX = { documented: new Set(RUNNING_FOUNDATIONS.goal_capacity_check.approvals),
  values: { goal_capacity_check: Object.fromEntries(Object.keys(RUNNING_FOUNDATIONS.goal_capacity_check.parameters).map((n) => [n, 1])) },
  enabled: new Map([["goal_capacity_check", "sim"]]) };

// Profiles (decision template §6). pace = easy pace s/km used to turn executed minutes into documented km.
// behaviour: how the synthetic runner executes the plan (always tolerated feedback unless stated).
const PROFILES = {
  "B-5K": { label: "Anfänger, 5-km-Ziel", goal: "5k", exp: "beginner", race: "2027-06-12", td: [2, 4, 6], pace: 450, acts: hist(3, [[1, 20], [3, 20], [5, 30]], 450) },
  "B-M": { label: "Anfänger, Marathonziel", goal: "m", exp: "beginner", race: "2027-10-17", td: [2, 4, 6], pace: 450, acts: hist(3, [[1, 20], [3, 20], [5, 30]], 450) },
  "S-HM": { label: "Erfahren, kurze App-Historie", goal: "hm", exp: "experienced", race: "2027-05-02", td: [1, 3, 4, 0], pace: 340,
    self: { currentWeeklyKm: 40, recentLongestKm: 18, recentConsistencyWeeks: 16 }, acts: hist(1, [[1, 45], [3, 50], [6, 95]], 340) },
  "R-10K": { label: "Regelmässiger 10-km-Läufer", goal: "10k", exp: "experienced", race: "2027-04-18", td: [2, 4, 0], pace: 375, acts: hist(4, [[1, 35], [3, 40], [6, 60]], 375) },
  "HM-2h": { label: "Halbmarathon unter 2 h", goal: "hm", exp: "experienced", race: "2027-05-02", td: [1, 3, 4, 0], pace: 360, acts: hist(4, [[0, 40], [2, 45], [3, 40], [6, 80]], 360) },
  "M-4:20": { label: "Erstmarathon 4:20 h", goal: "m", exp: "experienced", race: "2027-05-16", td: [1, 2, 4, 6], pace: 370, acts: hist(4, [[1, 45], [2, 50], [4, 45], [6, 105]], 370),
    behaviour: { oneOffLongStepWeek: 2, oneOffMinutes: 110 } },
  "BRK-HM": { label: "Unterbrechung (3 Wochen)", goal: "hm", exp: "experienced", race: "2027-06-06", td: [1, 3, 4, 0], pace: 360, acts: hist(4, [[0, 40], [2, 45], [3, 40], [6, 80]], 360),
    behaviour: { breakWeeks: [5, 6, 7] } },
  "DEC-10K": { label: "Stagnierend/rückläufig", goal: "10k", exp: "experienced", race: "2027-05-30", td: [2, 4, 0], pace: 375, acts: hist(4, [[1, 35], [3, 40], [6, 60]], 375),
    behaviour: { fromWeek: 3, fixedRunMinutes: 30, skipLong: true } },
};

function profileOf(key, p, today) {
  return { eventName: key, eventDate: p.race, distanceKm: DIST[p.goal], currentWeeklyKm: 0, recentLongestKm: 0, experience: p.exp, trainingDays: p.td,
    footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], ...(p.self ?? {}),
    readiness: { reportedAt: at(today, "06:00"), recovery: "fresh", complaints: "none" } };
}
const plan = (key, p, acts, today) => {
  const r = generateScientificPlan({ profile: profileOf(key, p, today), activities: acts, now: at(today), context: TEST_ONLY_CONTEXT, planId: "11111111-2222-4333-8444-555555555555", idPrefix: `s${today}` });
  if (!r.plan) throw new Error(`${key}: ${r.status} ${r.reasons}`);
  return r.plan;
};
const units = (pl) => pl.weeks.flatMap((w) => w.workouts).filter((w) => w.scientific && w.kind !== "race");
/** Planned minutes and longest run of the first full calendar week starting at `monday`. */
function weekShape(pl, monday) {
  const us = units(pl).filter((w) => w.date >= monday && w.date <= pekiAddDays(monday, 6));
  return { minutes: Math.round(us.reduce((s, w) => s + w.scientific.durationSeconds / 60, 0)), long: Math.max(0, ...us.filter((w) => w.kind === "long").map((w) => w.scientific.durationSeconds / 60)),
    phase: us[0]?.scientific?.phase ?? "-", deload: us.some((w) => (w.scientific.reasonCodes ?? []).includes("DELOAD_WEEK")) };
}

// ---------- [PROPOSAL] Package 2 rules (simulation only) ----------
const P2 = {
  checkpointWeeks: 4, // basis_rebasing: review after every 4 complete calendar weeks (and after a deload)
  upwardCapRatio: 1.10, // documented weekly basis may rise at most +10 % per review [P, SW-open]
  downwardTrigger: 0.90, // documented median < 90 % of current basis → lower basis proposed
  longRefRepeats: 2, // long-run reference = longest duration reached at least twice (tolerated) in the 4 weeks
};
/**
 * beginner_plan [PROPOSAL]: I progression inside the I caps. One change per two load weeks (= two tolerated executions
 * of the current dose), axes in turn: easy dose (W02 → W03 → W04 20/25/30), third session (20 min, then like the easy
 * dose), long run (+min(5 min, 10 %)). Long-run cap = min(I absolute cap, km cap, 1.10 × longest documented run of
 * the last review). grid = 5 (today's W07 variants) or 1 (finer grid, open decision). Deload/taper weeks never step.
 */
const EASY_LADDER = [["W02", "5x1/2"], ["W03", "5x1.5/1.5"], ["W04", "20"], ["W04", "25"], ["W04", "30"]];
const easySeconds = (i) => { const [id, key] = EASY_LADDER[i]; return totalSeconds(template(id).variants.find((x) => x.key === key).segments); };
function applyIProgression(pl, p, basis, fromDay, st, grid) {
  const caps = longRunCaps(p.goal, "I", basis);
  const kmMinutes = caps.kmCap * p.pace / 60;
  const longCap = Math.min(caps.absoluteMinutes, kmMinutes, (basis.d30Minutes ?? 0) * H.personalDurationFactor.value);
  const all = units(pl);
  const weeks = [...new Set(all.filter((w) => w.date >= fromDay).map((w) => pekiMondayOf(w.date)))].sort();
  for (const monday of weeks) {
    const us = units(pl).filter((w) => pekiMondayOf(w.date) === monday);
    const off = us.some((w) => ["taper", "race"].includes(w.scientific.phase) || (w.scientific.reasonCodes ?? []).includes("DELOAD_WEEK"));
    if (!us.length) continue;
    if (!off) {
      st.loadWeeks += 1;
      if (st.loadWeeks % 2 === 0) {
        const order = ["easy", "third", "long"];
        for (let k = 0; k < 3; k++) {
          const axis = order[(st.next + k) % 3];
          if (axis === "easy" && st.easy < EASY_LADDER.length - 1) { st.easy += 1; st.next = (st.next + k + 1) % 3; st.log.push(`${monday} locker ${EASY_LADDER[st.easy].join("/")}`); break; }
          if (axis === "third" && st.third < EASY_LADDER.length - 1 && st.easy >= 3) { st.third = st.third < 2 ? 2 : st.third + 1; st.next = (st.next + k + 1) % 3; st.log.push(`${monday} 3. Einheit ${EASY_LADDER[st.third].join("/")}`); break; }
          if (axis === "long") {
            const step = grid === 1 ? Math.min(5, Math.floor(st.long * 0.1)) : 5;
            if (st.long + step <= longCap + 1e-6) { st.long += step; st.next = (st.next + k + 1) % 3; st.log.push(`${monday} langer Lauf ${st.long}`); break; }
            st.blocked = `langer Lauf ${st.long} → ${st.long + step} > Grenze ${Math.round(longCap * 10) / 10} min`;
          }
        }
      }
    }
    const f = off ? 0.8 : 1;
    for (const w of us) w.scientific.durationSeconds = w.kind === "long" ? st.long * 60 * f : easySeconds(st.easy) * f;
    if (st.third >= 0 && !off) {
      const used = new Set(us.map((w) => w.date));
      const free = Array.from({ length: 7 }, (_, i) => pekiAddDays(monday, i)).find((d) => d >= fromDay && !used.has(d) && p.td.includes(new Date(d + "T12:00:00Z").getUTCDay())
        && ![...used].some((u) => Math.abs(dayDiff(u, d)) <= 1));
      if (free) pl.weeks[0].workouts.push({ ...structuredClone(us[0]), id: `third-${free}`, date: free, kind: "easy", status: "planned", scientific: { ...structuredClone(us[0].scientific), durationSeconds: easySeconds(st.third), reasonCodes: [] } });
    }
  }
}
/** basis_rebasing review at a checkpoint: documented 4 complete calendar weeks → proposal with reasons. */
function rebasingReview(acts, today, current, profile, plannedMedian) {
  const fresh = assessBasis({ profile, activities: acts.map(clipStep), today, now: at(today) });
  const withSpike = assessBasis({ profile, activities: acts, today, now: at(today) });
  const window = acts.filter((a) => { const d = a.date.slice(0, 10); return d >= pekiAddDays(today, -28) && d < today; });
  const durations = window.filter((a) => !a.oneOffStep).map((a) => a.duration).sort((x, y) => y - x);
  const longRef = durations.find((d) => durations.filter((x) => x >= d - 1e-6).length >= P2.longRefRepeats);
  const reasons = [];
  if (fresh.level === "R") return { decision: "interruption", level: "R", reasons: ["INTERRUPTION_REVIEW: Wiedereinstieg über bestehenden R-Pfad"], fresh, withSpike };
  const complete = fresh.blocks.every((b) => b.coverage === "observed" && b.kmComplete);
  if (!complete) reasons.push("UNVOLLSTÄNDIGE_WOCHEN");
  if (!fresh.consistencyHint) reasons.push("REGELMÄSSIGKEIT_FEHLT (<2 Läufe in ≥3 von 4 Wochen)");
  const median = fresh.weeklyMinutes ?? 0;
  const proposedWeekly = Math.round(Math.min(median, current.weeklyMinutes * P2.upwardCapRatio));
  let decision = "unchanged";
  // Decline = documented clearly below what was PLANNED in the same weeks (adherence), not below the stored basis:
  // an I plan deliberately plans less than the basis, which is no decline.
  if (median < plannedMedian * P2.downwardTrigger) decision = "lower";
  else if (median > current.weeklyMinutes + 1 && complete && fresh.consistencyHint) decision = "raise";
  const est = H.establishedBase.value;
  let levelCandidate = current.level === "I" && fresh.level === "E" && complete && (longRef ?? 0) >= est.longestMinutes ? "E" : current.level === "I" ? "I" : fresh.level;
  // Hysteresis [PROPOSAL]: a lower level only with a documented decline against the plan (or R), never because planned
  // deload/taper weeks lowered the median.
  const rank = { I: 1, E: 2, X: 3 };
  if (rank[levelCandidate] < rank[current.level] && decision !== "lower") { reasons.push(`HYSTERESE: ${current.level} bleibt (keine Abweichung vom Plan)`); levelCandidate = current.level; }
  // Self-reported basis is replaced by the documented one at the first complete review (both directions, upward ≤ +10 %).
  if ((current.source === "self_reported" || current.source === "combined") && complete && fresh.consistencyHint && Math.abs(median - current.weeklyMinutes) > 1 && decision === "unchanged") {
    decision = "replace"; reasons.push(`SELBSTANGABE ${current.weeklyMinutes} → dokumentiert ${Math.round(median)} min`);
  }
  if (current.level === "I" && levelCandidate === "I") {
    if (proposedWeekly < est.weeklyMinutes) reasons.push(`E-SCHWELLE Woche: ${proposedWeekly} < ${est.weeklyMinutes} min`);
    if ((longRef ?? 0) < est.longestMinutes) reasons.push(`E-SCHWELLE langer Lauf (2× erreicht): ${longRef ?? 0} < ${est.longestMinutes} min`);
  }
  return { decision: levelCandidate !== current.level && decision === "unchanged" ? "level" : decision, level: levelCandidate, weekly: decision === "lower" || (decision === "replace" && median < current.weeklyMinutes) ? Math.round(median) : proposedWeekly,
    capBinding: median > current.weeklyMinutes * P2.upwardCapRatio, longRef, d30Raw: withSpike.d30Minutes, d30Clean: fresh.d30Minutes, reasons, fresh, withSpike };
}

/** A confirmed one-off long-run step counts with its PLANNED duration for every basis value (no artificial rise). */
const clipStep = (a) => a.oneOffStep ? { ...a, duration: a.plannedMinutes, distance: Math.round(a.distance * a.plannedMinutes / a.duration * 100) / 100 } : a;
function execute(pl, p, acts, from, to, state) {
  const b = p.behaviour ?? {};
  for (const w of units(pl).filter((u) => u.date >= from && u.date < to).sort((x, y) => x.date.localeCompare(y.date))) {
    const week = Math.floor(dayDiff(MON0, w.date) / 7);
    if (b.breakWeeks?.includes(week)) continue;
    let min = w.scientific.durationSeconds / 60;
    if (b.fromWeek !== undefined && week >= b.fromWeek) {
      if (b.skipLong && w.kind === "long") continue;
      min = Math.min(min, b.fixedRunMinutes);
    }
    const extra = {};
    if (b.oneOffLongStepWeek === week && w.kind === "long" && !state.stepDone) { extra.plannedMinutes = min; min = b.oneOffMinutes; extra.oneOffStep = true; state.stepDone = true; }
    acts.push(act(`x-${w.id}`, w.date, min, p.pace, extra));
  }
}

function simulate(key, p, variant, grid = 5) {
  const acts = [...p.acts];
  let pl = plan(key, p, acts, START);
  const initial = { level: pl.scientific.basis.level, weeklyMinutes: pl.scientific.basis.weeklyMinutes, d30: pl.scientific.basis.d30Minutes, source: pl.scientific.basis.source };
  let current = { level: initial.level, weeklyMinutes: initial.weeklyMinutes ?? 0, source: pl.scientific.basis.weeklyMinutesSource ?? "none" };
  const firstMonday = pekiAddDays(MON0, 7);
  const ip = { easy: 3, third: -1, long: 30, next: 1, loadWeeks: 0, log: [] };
  if (current.level === "I") {
    const firstEasy = units(pl).find((w) => w.kind !== "long");
    ip.easy = Math.max(0, EASY_LADDER.findIndex(([id, k]) => firstEasy?.scientific.templateId === id && firstEasy?.scientific.variant === k));
    ip.long = Math.max(0, ...units(pl).filter((w) => w.kind === "long").map((w) => w.scientific.durationSeconds / 60));
  }
  if (variant === "p2" && current.level === "I") applyIProgression(pl, p, pl.scientific.basis, firstMonday, ip, grid);
  const rows = [{ date: START, event: "Start", level: initial.level, weekly: initial.weeklyMinutes, d30: initial.d30, plan: weekShape(pl, firstMonday), capacity: capacity(pl) }];
  const taperFrom = pekiAddDays(p.race, -H.taper.value[p.goal].days);
  const exec = {};
  let cursor = pekiAddDays(START, 1);
  for (let k = 1; k <= 12; k++) {
    const checkpoint = pekiAddDays(firstMonday, 7 * P2.checkpointWeeks * k);
    if (checkpoint >= taperFrom) break;
    execute(pl, p, acts, cursor, checkpoint, exec);
    cursor = checkpoint;
    const prof = profileOf(key, p, checkpoint);
    const plannedWeeks = [1, 2, 3, 4].map((k2) => weekShape(pl, pekiAddDays(checkpoint, -7 * k2)).minutes).sort((x, y) => x - y);
    const review = rebasingReview(acts, checkpoint, current, prof, (plannedWeeks[1] + plannedWeeks[2]) / 2);
    const weeksLeft = Math.floor(dayDiff(checkpoint, taperFrom) / 7);
    const row = { date: checkpoint, weeksToTaper: weeksLeft, diagnostic: { level: review.withSpike.level, weekly: review.withSpike.weeklyMinutes, d30: review.withSpike.d30Minutes }, review: { decision: review.decision, level: review.level, weekly: review.weekly, longRef: review.longRef, capBinding: review.capBinding, reasons: review.reasons, d30Raw: review.d30Raw, d30Clean: review.d30Clean } };
    if (variant !== "today" && ["raise", "lower", "level", "interruption", "replace"].includes(review.decision)) {
      // Preview + confirmation (simulated "confirm"): re-plan from the checkpoint with the documented history; one-off
      // long-run steps are left out of the long-run reference. The race date and goal stay unchanged.
      const before = weekShape(pl, checkpoint);
      const next = plan(key, p, acts.map(clipStep), checkpoint);
      // The confirmed review decides the level (hysteresis); the planner re-derives everything else from documented data.
      const keep = review.level !== next.scientific.basis.level && review.reasons.some((x) => x.startsWith("HYSTERESE"));
      current = { level: keep ? review.level : next.scientific.basis.level, weeklyMinutes: next.scientific.basis.weeklyMinutes ?? current.weeklyMinutes, source: next.scientific.basis.weeklyMinutesSource ?? "none" };
      row.levelNote = keep ? `Engine-Neuplanung ergäbe ${next.scientific.basis.level}; Vorschlag hält ${review.level}` : undefined;
      if (current.level === "I") applyIProgression(next, p, next.scientific.basis, checkpoint, ip, grid);
      pl = next;
      row.confirmed = { before, after: weekShape(pl, checkpoint), level: current.level, basisWeekly: current.weeklyMinutes, d30: next.scientific.basis.d30Minutes };
    }
    row.plan = weekShape(pl, checkpoint);
    row.capacity = capacity(pl, checkpoint);
    row.raceWindowOk = transitionWindowOk(p, checkpoint);
    rows.push(row);
  }
  return { initial, rows, ladder: ip.log, blocked: ip.blocked };
}
function capacity(pl, today) {
  const view = structuredClone(pl);
  if (today) view.scientific.today = today;
  const c = goalCapacity(view, CAP_CTX);
  return c.status === "enabled" ? c.state ?? c.reason : c.status;
}
/** build_up_plan → race plan only if the remaining time still holds the minimum build + specific windows. */
function transitionWindowOk(p, today) {
  const { min } = H.phaseWindows.value[p.goal];
  const taperFrom = pekiAddDays(p.race, -H.taper.value[p.goal].days);
  return Math.floor(dayDiff(today, taperFrom) / 7) >= min[1] + min[2];
}

const out = {};
for (const [key, p] of Object.entries(PROFILES)) out[key] = { label: p.label, goal: p.goal, race: p.race, today: simulate(key, p, "today"), p2: simulate(key, p, "p2", 5), p2fine: simulate(key, p, "p2", 1) };
writeFileSync(new URL("./package2-sim-results.json", import.meta.url), JSON.stringify(out, null, 1));
for (const [key, r] of Object.entries(out)) {
  console.log(`\n## ${key} – ${r.label} (${r.goal}, Rennen ${r.race})`);
  const i = r.today.initial;
  console.log(`Start: Stufe ${i.level}, Basis ${i.weekly ?? i.weeklyMinutes} min/Woche, längster Lauf ${i.d30} min (${i.source})`);
  for (const variant of ["today", "p2", "p2fine"]) {
    console.log(`  [${variant}]${r[variant].blocked ? " blockiert: " + r[variant].blocked : ""}${r[variant].ladder.length ? " Stufen: " + r[variant].ladder.join(", ") : ""}`);
    for (const row of r[variant].rows) {
      if (row.event) { console.log(`    ${row.date} Start      Plan ${row.plan.minutes} min/LR ${row.plan.long} | Kapazität ${row.capacity}`); continue; }
      const rv = row.review;
      const conf = row.confirmed ? ` → bestätigt: Stufe ${row.confirmed.level}, Basis ${row.confirmed.basisWeekly}` : "";
      console.log(`    ${row.date} T-${String(row.weeksToTaper).padStart(2)}W  Doku ${row.diagnostic.level}/${row.diagnostic.weekly}/${row.diagnostic.d30} | Prüfung ${rv.decision} ${rv.level} ${rv.weekly ?? ""} LR2×=${rv.longRef ?? "-"}${rv.capBinding ? " (+10%-Grenze)" : ""}${conf} | Plan ${row.plan.minutes}/${row.plan.long}${row.plan.deload ? " (Deload)" : ""} | Kap. ${row.capacity} | Rennplan-Fenster ${row.raceWindowOk ? "ja" : "nein"}${rv.reasons.length ? " | " + rv.reasons.join("; ") : ""}`);
    }
  }
}
