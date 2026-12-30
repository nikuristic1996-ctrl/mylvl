/**
 * Coach Peki – 119 complete preparations (17 synthetic runners × 7 behaviours) over the real server path (preview → confirm).
 * One Monday per week: basis review, pace, progression, plan check; every possible proposal is confirmed. All packages run
 * only in the synthetic test context; MED-P3-1…3, SW-P2-08 and SW-P2-11 stay locked. No production data.
 *
 *   node --experimental-strip-types docs/scientific-training/repro-progression/progression-sim.mjs --shard 0/4 --out a.json
 *   [--root <other checkout>] [--only <profile regex>] [--beh <behaviour regex>]
 *   --stage3: opens the stage-3 rules (stage3.ts) in the synthetic context; without it every stage-3 approval stays closed.
 *   --set extra: the additional scenarios of load model stage 2/3 (20-km long runs, re-entry without plan check, weeks of
 *   20–75 min, single against repeated misses, illness) instead of the 119 preparations.
 */
import { writeFileSync } from "node:fs";
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const root = arg("--root") ?? new URL("../../..", import.meta.url).pathname.replace(/\/$/, "");
const sci = (n) => import(`${root}/shared/domain/peki/scientific/${n}.ts`);
const { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } = await sci("config");
const { handleScientificAction } = await sci("server");
const { validatePlanInvariants, workoutsOf } = await sci("revision");
const { validateScientificDocument } = await sci("planDocument");
const { P3_ALL_APPROVALS, progressionReview } = await sci("package3");
const { P4_ALL_APPROVALS } = await sci("package4");
const protection = await sci("protection");
const { goalCapacity } = await sci("package1");
const { RUNNING_FOUNDATIONS } = await sci("runningFoundations");
const { pekiAddDays, pekiMondayOf } = await import(`${root}/shared/domain/peki/pekiRunEligibility.ts`);
const { createScientificDb } = await import(`${root}/tests/support/scientificDbFake.mjs`);
const START = "2026-12-28", USER = "00000000-0000-4000-8000-0000000000b5", HM = 21.0975, M = 42.195;
const DIST = { "5k": 5, "10k": 10, hm: HM, m: M };
const RACE = { "5k": "2027-04-04", "10k": "2027-04-11", hm: "2027-04-18", m: "2027-04-18" };
const keys = Object.keys(RUNNING_FOUNDATIONS);
const FOUNDATIONS = { documented: new Set(keys.flatMap((k) => RUNNING_FOUNDATIONS[k].approvals)),
  values: Object.fromEntries(keys.map((k) => [k, Object.fromEntries(Object.keys(RUNNING_FOUNDATIONS[k].parameters).map((n) => [n, 1]))])), enabled: new Map(keys.map((k) => [k, "sim"])) };
const p2 = { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS, approvals: new Set(["SW-P2-01","SW-P2-02","SW-P2-03","SW-P2-04","SW-P2-05","SW-P2-07","SW-P2-09","SW-P2-10"]) };
const p3 = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_ALL_APPROVALS) };
// Load model stage 3: draft rules, opened only here for the comparison (or by a test).
const s3mod = await sci("stage3").catch(() => null);
let stage3On = process.argv.includes("--stage3");
export const setStage3 = (on) => { stage3On = on; };
const s3ctx = () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(stage3On ? s3mod.S3_ALL_APPROVALS : []) });
const s3rules = () => s3mod?.stage3Rules(s3ctx());
const p4 = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P4_ALL_APPROVALS), foundations: FOUNDATIONS };
const at = (d, t = "07:00") => `${d}T${t}:00.000Z`;
const r1 = (x) => Math.round(x * 10) / 10;
const run = (id, d, min, pace) => ({ id, type: "running", date: at(d, "05:00"), duration: r1(min), distance: Math.round(min * 6000 / pace) / 100, source: "screenshot", validationStatus: "user_confirmed" });
const OFF = { 1: [6], 2: [2, 6], 3: [1, 3, 6], 4: [1, 2, 4, 6], 5: [1, 2, 3, 4, 6] };
const hist = (ws, pace, gapWeeks = 0) => ws.flatMap((w, i) => w.map((m, j) => run(`h${i}-${j}`, pekiAddDays(START, -7 * (ws.length - i + gapWeeks) + OFF[w.length][j]), m, pace)));
const same = (w, n = 4) => Array.from({ length: n }, () => w);
const TD = { 2: [3, 0], 3: [2, 4, 0], 4: [2, 3, 5, 0], 5: [1, 2, 3, 5, 0] };
const perf = (distanceKm, timeMinutes, date) => ({ distanceKm, timeMinutes, date, kind: "race_best", source: "self_reported" });
const P = (goal, exp, days, pace, ws, o = {}) => ({ goal, exp, days, pace, acts: hist(ws, pace, o.gap), self: o.self ?? {}, race: o.race ?? RACE[goal], ref: o.ref, ev: o.ev, breakSince: o.breakSince });
export const PROFILES = {
  "5k-Anfaenger": P("5k", "beginner", 3, 450, same([20, 20, 30]), { ref: [5, 36], ev: [5, 34.5] }),
  "5k-Freizeit": P("5k", "experienced", 3, 375, same([30, 30, 45]), { ref: [5, 27], ev: [5, 26] }),
  "5k-Erfahren": P("5k", "experienced", 4, 330, same([40, 45, 40, 65]), { ref: [5, 21.5], ev: [5, 21], self: { recentConsistencyWeeks: 20, currentWeeklyKm: 34, recentLongestKm: 12 } }),
  "10k-Anfaenger": P("10k", "beginner", 3, 450, same([20, 25, 30]), { ref: [5, 36], ev: [5, 34.5] }),
  "10k-Freizeit": P("10k", "experienced", 3, 375, same([35, 40, 60]), { ref: [10, 54], ev: [10, 52.5] }),
  "10k-Erfahren": P("10k", "experienced", 5, 330, same([45, 45, 40, 45, 80]), { ref: [10, 44], ev: [10, 43], self: { recentConsistencyWeeks: 20, currentWeeklyKm: 46, recentLongestKm: 14 } }),
  "HM-Anfaenger": P("hm", "beginner", 3, 450, same([25, 25, 35]), { ref: [5, 36], ev: [5, 34.5] }),
  "HM-Freizeit": P("hm", "experienced", 4, 375, same([40, 45, 40, 75]), { ref: [10, 55], ev: [10, 53.5] }),
  "HM-Erfahren": P("hm", "experienced", 5, 330, same([45, 55, 45, 50, 100]), { ref: [10, 44], ev: [10, 43], self: { recentConsistencyWeeks: 20, currentWeeklyKm: 53, recentLongestKm: 18 } }),
  "M-Anfaenger": P("m", "beginner", 3, 450, same([25, 25, 35]), { ref: [5, 36], ev: [5, 34.5] }),
  "M-Anfaenger-42Wo": P("m", "beginner", 3, 450, same([25, 25, 35]), { ref: [5, 36], ev: [5, 34.5], race: "2027-10-17" }),
  "M-Freizeit": P("m", "experienced", 4, 390, same([45, 45, 45, 80]), { ref: [HM, 128], ev: [HM, 125] }),
  "M-Erfahren": P("m", "experienced", 5, 330, same([50, 60, 50, 60, 125]), { ref: [HM, 98], ev: [HM, 96], self: { recentConsistencyWeeks: 20, currentWeeklyKm: 62, recentLongestKm: 23 } }),
  "S-M-Ausreisser150": P("m", "experienced", 4, 405, [[45, 45, 45, 80], [45, 45, 45, 150], [45, 45, 45, 80], [45, 45, 45, 80]], { ref: [HM, 130], ev: [HM, 127], self: { currentWeeklyKm: 30, recentLongestKm: 15 } }),
  "S-M-Langlaeufer150": P("m", "experienced", 4, 360, same([50, 50, 50, 150]), { ref: [HM, 110], ev: [HM, 108], self: { recentConsistencyWeeks: 20, currentWeeklyKm: 50, recentLongestKm: 25 } }),
  "S-HM-KurzeHistorie": P("hm", "experienced", 4, 340, [[45, 50, 45, 95]], { ref: [10, 50], ev: [10, 49], self: { recentConsistencyWeeks: 16, currentWeeklyKm: 40, recentLongestKm: 18 } }),
  "S-HM-Wiedereinstieg": P("hm", "experienced", 4, 360, same([40, 45, 40, 80]), { gap: 3, ref: [10, 54], ev: [10, 55] , self: { currentWeeklyKm: 0, recentLongestKm: 0 } }),
};
const LONG20 = same([45, 55, 45, 50, 120]), SELF20 = { recentConsistencyWeeks: 20, currentWeeklyKm: 52, recentLongestKm: 20 };
/** Additional scenarios (not part of the 119 comparable preparations): [profile, behaviours]. */
export const EXTRA = {
  "X-20km-Longruns": [P("hm", "experienced", 5, 360, LONG20, { ref: [10, 47], race: "2027-06-06", self: SELF20 }), ["gut", "pause", "pauseOhneCheck", "krank", "pause14", "pause35", "pauseUnbekannt", "pauseVerpasst", "pauseSchlecht", "pauseSchlecht2"]],
  "X-20km-Freizeit": [P("hm", "experienced", 4, 360, same([45, 45, 40, 120]), { ref: [10, 50], race: "2027-06-06" }), ["pause"]],
  "X-Klein-20": [P("5k", "beginner", 2, 480, same([20]), { ref: [5, 39] }), ["gut", "einzeln", "wiederholt"]],
  "X-Klein-40": [P("5k", "beginner", 2, 480, same([20, 20]), { ref: [5, 39] }), ["gut", "einzeln", "wiederholt", "schlecht"]],
  "X-Klein-60": [P("10k", "beginner", 3, 465, same([20, 20, 20]), { ref: [5, 37] }), ["gut", "einzeln", "wiederholt", "schlecht", "pause", "krank"]],
  "X-Klein-75": [P("10k", "beginner", 3, 450, same([20, 25, 30]), { ref: [5, 36] }), ["gut", "einzeln", "wiederholt", "schlecht"]],
  "HM-Freizeit": [null, ["einzeln", "wiederholt", "krank"]],
  "M-Anfaenger-42Wo": [null, ["wiederholt", "krank"]],
};
for (const [k, [profile]] of Object.entries(EXTRA)) { if (profile) Object.defineProperty(PROFILES, k, { value: profile, enumerable: false }); else EXTRA[k][0] = PROFILES[k]; }
// behaviours: per week w (0-based) and running unit counter n
const OK = { recovery: "fresh", complaints: "none" };
export const BEH = {
  gut: {},
  verpasst: { missed: (n) => n % 8 === 5 },
  schwankung: { factor: (n) => [1, 1.06, 0.95, 1.08, 1, 0.92, 1.05][n % 7] },
  schlecht: { bad: [4, 5, 6] },
  schmerz: { pain: 5 },
  leistung: { event: 6 },
  pause: { off: [5, 6, 7] },
};
export const EXTRA_BEH = {
  // Healthy breaks of two, three and five weeks and their variants after the return.
  pause14: { off: [6, 7] }, pause35: { off: [5, 6, 7, 8, 9], reason: "everyday" },
  pauseUnbekannt: { off: [5, 6, 7], reason: "unspecified" },
  pauseVerpasst: { off: [5, 6, 7], missed: (n, w, i) => w >= 8 && w <= 14 && i === 1 },
  pauseSchlecht: { off: [5, 6, 7], bad: [10] }, pauseSchlecht2: { off: [5, 6, 7], bad: [10, 13] },
  einzeln: { missed: (n, w, i) => w === 5 && i === 1 },
  wiederholt: { missed: (n, w, i) => w >= 4 && w <= 8 && i !== 1 },
  // Two or three weeks off with an infection: the check-in on the return names the complaints.
  krank: { off: [5, 6, 7], ill: 7 },
  pauseOhneCheck: { off: [5, 6, 7], noCheck: true },
};
const FB = { rpe: 4, recovery: "normal", pain: "none" };
let seq = 0;
export async function simulate(key, beh, { trace } = {}) {
  const p = PROFILES[key], b = BEH[beh] ?? EXTRA_BEH[beh], race = p.race;
  // Reason of the break, as the runner names it in the plan check and the basis review.
  const reason = b.reason ?? (b.ill !== undefined ? "illness" : b.pain !== undefined ? "injury" : b.off && !b.noCheck ? "everyday" : undefined);
  const sim = { state: null, acts: [...p.acts], links: [], violations: [] };
  const step = async (now, kind, extra = {}, readiness = OK) => {
    const db = createScientificDb({ userId: USER, now: () => now, state: sim.state, activities: sim.acts });
    db.links = structuredClone(sim.links); db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
    const deps = () => ({ ...db.deps(), package2Context: () => p2, package3Context: () => p3, package4Context: () => p4, stage3Context: s3ctx });
    const requestId = "req-prog-" + String(++seq).padStart(7, "0");
    const call = (body) => handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, requestId, ...body }, deps());
    const pv = await call({ action: "preview", kind, readiness, ...extra });
    if (pv.body.status !== "preview") return { ok: false, body: pv.body };
    const cf = await call({ action: "confirm" });
    if (cf.status !== 200) return { ok: false, body: cf.body };
    sim.state = db.state; return { ok: true, body: pv.body };
  };
  const profile = { eventName: key, eventDate: race, distanceKm: DIST[p.goal], experience: p.exp, trainingDays: TD[p.days], longRunDay: 0, performanceResults: p.ref ? [perf(p.ref[0], p.ref[1], "2026-12-13")] : [], currentWeeklyKm: 0, recentLongestKm: 0, ...p.self };
  const created = await step(at(START, "18:00"), "create", { profile });
  if (!created.ok) return { key, beh, error: JSON.stringify(created.body).slice(0, 300) };
  const plan0 = structuredClone(sim.state.plan), taperFrom = plan0.scientific.phases.find((x) => x.phase === "taper")?.from ?? race;
  const units = (pl) => workoutsOf(pl).filter((w) => w.scientific && w.kind !== "race");
  const min = (u) => u.scientific.durationSeconds / 60;
  // W21 "in long" (level X) is a long run with race-pace blocks: it counts as the long run of its week.
  const isLong = (u) => u.kind === "long" || (u.scientific.templateId === "W21" && u.scientific.variant === "X-2x10-in-long");
  const wk = (pl, m) => { const us = units(pl).filter((u) => pekiMondayOf(u.date) === m), c = pl.weeks.find((x) => pekiMondayOf(x.startsOn) === m);
    return { m, plan: Math.round(us.reduce((s, u) => s + min(u), 0)), long: Math.round(Math.max(0, ...us.filter(isLong).map(min))), n: us.length, u: us.map((u) => u.date.slice(5) + " " + u.scientific.templateId + "/" + u.scientific.variant + " " + Math.round(min(u)) + (u.scientific.qualityWorkSeconds > 0 ? "Q" : "")).join(", "), q: us.filter((u) => u.scientific.qualityWorkSeconds > 0).map((u) => u.scientific.templateId), qm: r1(us.reduce((s, u) => s + (u.scientific.qualityWorkSeconds ?? 0) / 60, 0)), phase: c?.phase, mark: c?.scientific?.deload ? "E" : pekiAddDays(m, 6) >= taperFrom ? "T" : "" }; };
  const cap = (pl) => { const c = goalCapacity(pl, FOUNDATIONS); return c?.status === "enabled" ? c.state : c?.status ?? "–"; };
  const out = { key, beh, goal: p.goal, race, level0: plan0.scientific.basis.level, basis0: { w: plan0.scientific.basis.weeklyMinutes, d: plan0.scientific.basis.d30Minutes }, gap: (plan0.warnings ?? []).length, cap0: cap(plan0), weeks: [], steps: [], reviews: [], log: [], violations: sim.violations };
  let n = 0, w = 0, capEnd = out.cap0;
  for (let monday = START; monday <= race; monday = pekiAddDays(monday, 7), w++) {
    const before = wk(sim.state.plan, monday); let doneMin = 0, doneLong = 0, doneN = 0;
    const evDay = b.event === w && p.ev ? pekiAddDays(monday, 6) : null;
    if (evDay) { sim.acts.push({ ...run("race-" + evDay, evDay, p.ev[1], p.ev[1] * 60 / p.ev[0]), distance: p.ev[0] }); doneMin += p.ev[1]; }
    const bad = b.bad?.includes(w), painW = b.pain === w, offW = b.off?.includes(w) || (b.pain !== undefined && w === b.pain + 1);
    let i = 0;
    for (const u of units(sim.state.plan)) {
      if (u.status !== "planned" || pekiMondayOf(u.date) !== monday || u.date <= START || u.date >= race) continue;
      i++; const k = n++;
      if (offW || b.missed?.(k, w, i) || (bad && i % 3 === 1) || (evDay && Math.abs(Date.parse(evDay) - Date.parse(u.date)) <= 864e5)) continue;
      const f = bad ? 0.8 : b.factor?.(k) ?? 1, m = min(u) * f, a = run("a-" + u.id, u.date, m, p.pace);
      sim.acts.push(a); sim.links.push({ activity_id: a.id, workout_id: u.id });
      const fb = bad ? { rpe: 8, recovery: "very_tired", pain: "none" } : painW && u.kind === "long" || (painW && i === 1) ? { rpe: 7, recovery: "tired", pain: "mild" } : FB;
      Object.assign(u, { status: "completed", linkedActivityId: a.id, feedback: { ...fb, savedAt: at(u.date, "08:00") } });
      doneMin += m; doneN++; if (isLong(u)) doneLong = Math.max(doneLong, m);
    }
    out.weeks.push({ ...before, done: Math.round(doneMin), doneLong: Math.round(doneLong), doneN });
    const today = pekiAddDays(monday, 7), now = at(today);
    if (today >= race) break;
    const readiness = bad ? { recovery: "very_tired", complaints: "none" } : painW ? { recovery: "tired", complaints: "affects_running" } : b.ill === w ? { recovery: "tired", complaints: "mild" } : b.pain !== undefined && w === b.pain + 1 ? { recovery: "normal", complaints: "mild" } : OK;
    const back = b.off ? w >= b.off[0] + 1 && w <= b.off.at(-1) + 2 : b.pain !== undefined && w === b.pain + 1;
    const done = [];
    const go = async (kind, extra) => { const x = await step(now, kind, { ...extra, ...(reason && s3mod && back && (kind === "basis_review" || kind === "revision") ? { breakReason: reason } : {}) }, readiness); if (x.ok) done.push(kind); if (x.body.error) sim.violations.push(`${today}:${kind}:${x.body.violation ?? x.body.error}`); return x; };
    const bb = sim.state.plan.scientific.basis;
    const br = await go("basis_review");
    const ba = sim.state.plan.scientific.basis;
    if (br.ok) out.steps.push({ w: w + 1, today, kind: "basis", dec: br.body.package2?.decision ?? br.body.package2?.details?.decision, from: [bb.level, bb.weeklyMinutes, bb.d30Minutes], to: [ba.level, ba.weeklyMinutes, ba.d30Minutes] });
    const pu = await go("pace_update", evDay ? { performance: perf(p.ev[0], p.ev[1], evDay) } : {});
    if (pu.ok) out.steps.push({ w: w + 1, today, kind: "pace", dec: pu.body.package4?.decision });
    // E7/O4: is the return hint shown in the regular view, without an opened plan check?
    if (protection.returnHintDue?.(sim.state, sim.acts, now)) out.steps.push({ w: w + 1, today, kind: "hint", dec: "INTERRUPTION_REVIEW" });
    const review = progressionReview({ state: sim.state, activities: sim.acts, now, readiness: { reportedAt: now, ...readiness } }, { ...p3, package2: { ...p2, ...(s3rules() ? { stage3: s3rules() } : {}) }, ...(s3rules() ? { stage3: s3rules() } : {}) });
    const planBefore = sim.state.plan;
    const pr = await go("progression");
    // Phantom check: does the confirmed step raise its axis in the next three regular weeks of the plan?
    const axisMax = (pl, axis) => { const ms = [...new Set(units(pl).filter((u) => u.date >= pekiAddDays(today, 7)).map((u) => pekiMondayOf(u.date)))].sort().map((m) => wk(pl, m)).filter((x) => !x.mark).slice(0, 3);
      return Math.max(0, ...ms.map((x) => axis === "long" ? x.long : axis === "frequency" ? x.n : x.plan)); };
    if (review) { const c = review.corridor; out.reviews.push({ w: w + 1, today, dec: review.decision, applied: pr.ok, axis: review.axis, reasons: [...new Set([...(review.reasons ?? []), ...(review.blockers ?? [])])], srv: pr.ok ? undefined : pr.body.reasons, dose: review.doseBefore && [review.doseBefore.weeklyMinutes, review.doseBefore.long, review.doseBefore.runs], after: review.doseAfter && [review.doseAfter.weeklyMinutes, review.doseAfter.long, review.doseAfter.runs], corr: c && [c.ceiling, c.longCap, c.longCapBy], basis: [ba.level, ba.weeklyMinutes, ba.d30Minutes] }); }
    if (pr.ok) out.steps.push({ w: w + 1, today, kind: "P3", dec: review.decision, axis: review.axis, ...(review.decision.startsWith("develop") || (review.decision === "change_frequency" && review.doseAfter.runs > review.doseBefore.runs) ? { reaches: axisMax(sim.state.plan, review.axis) > axisMax(planBefore, review.axis) } : {}), from: [review.doseBefore.weeklyMinutes, review.doseBefore.long, review.doseBefore.runs], to: [review.doseAfter.weeklyMinutes, review.doseAfter.long, review.doseAfter.runs] });
    // The plan check runs every Monday; only right after a confirmed growth step it is left out (one step at a time).
    if (!b.noCheck && !(pr.ok && (review.decision.startsWith("develop") || (review.decision === "change_frequency" && review.doseAfter.runs > review.doseBefore.runs)))) { const rv = await go("revision"); if (rv.ok) out.steps.push({ w: w + 1, today, kind: "check", dec: (rv.body.proposals ?? []).filter((x) => x.requiresConfirmation).map((x) => x.action + ":" + x.reason).join(",") });
      const info = (rv.body.proposals ?? []).map((x) => x.reason); out.reviews.at(-1).check = [...new Set(info)]; }
    const v = validateScientificDocument(sim.state, today) ?? validatePlanInvariants({ ...sim.state.plan, weeks: sim.state.plan.weeks.filter((x) => x.startsOn >= pekiAddDays(monday, 14)) }, today);
    if (v) sim.violations.push(today + ":" + v);
    if (units(sim.state.plan).some((u) => u.kind === "long" && u.status === "planned" && u.date < taperFrom)) { // P1 on a view "as of today"
      capEnd = cap({ ...sim.state.plan, scientific: { ...sim.state.plan.scientific, today } }); }
  }
  const f = sim.state.plan.scientific;
  return { ...out, capEnd, level1: f.basis.level, basis1: { w: f.basis.weeklyMinutes, d: f.basis.d30Minutes }, mode: f.package2?.mode ?? "race_plan", specific: f.package4?.raceSpecific ?? false, dose1: f.package3?.dose ?? null };
}
if (process.argv[1]?.endsWith("progression-sim.mjs")) {
  const [i, m] = (arg("--shard") ?? "0/1").split("/").map(Number), only = new RegExp(arg("--only") ?? "."), beh = new RegExp(arg("--beh") ?? ".");
  const all = arg("--set") === "extra" ? Object.entries(EXTRA).flatMap(([k, [, bs]]) => bs.map((b) => [k, b])) : Object.keys(PROFILES).flatMap((k) => Object.keys(BEH).map((b) => [k, b]));
  const jobs = all.filter(([k, b]) => only.test(k) && beh.test(b)).filter((_, j) => j % m === i);
  const res = []; for (const [k, b] of jobs) { try { res.push(await simulate(k, b)); } catch (e) { res.push({ key: k, beh: b, error: String(e?.stack ?? e).slice(0, 600) }); } }
  writeFileSync(arg("--out"), JSON.stringify(res));
}
