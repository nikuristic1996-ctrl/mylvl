/**
 * Coach Peki – development plan (stage 4) over the real server path: create, then every Monday the weekly review and the
 * plan check, all proposals confirmed. Same synthetic runners and behaviours as repro-progression/progression-sim.mjs plus
 * runners without any recorded activity. Stage 4 is open only in the synthetic test context. No production data.
 *
 *   node --experimental-strip-types docs/scientific-training/repro-development/development-sim.mjs --out a.json
 *   [--shard 0/4] [--only <profile regex>] [--beh <behaviour regex>] [--print]
 */
import { writeFileSync } from "node:fs";
import { PROFILES, BEH, EXTRA, EXTRA_BEH } from "../repro-progression/progression-sim.mjs";
const root = new URL("../../..", import.meta.url).pathname.replace(/\/$/, ""), arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const sci = (n) => import(`${root}/shared/domain/peki/scientific/${n}.ts`);
const { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } = await sci("config");
const { handleScientificAction } = await sci("server");
const { workoutsOf } = await sci("revision");
const { validateScientificDocument } = await sci("planDocument");
const { S4_ALL_APPROVALS } = await sci("development");
const { pekiAddDays, pekiMondayOf } = await import(`${root}/shared/domain/peki/pekiRunEligibility.ts`);
const { createScientificDb } = await import(`${root}/tests/support/scientificDbFake.mjs`);
const START = "2026-12-28", USER = "00000000-0000-4000-8000-0000000000b5", HM = 21.0975, M = 42.195, DIST = { "5k": 5, "10k": 10, hm: HM, m: M };
const TD = { 2: [3, 0], 3: [2, 4, 0], 4: [2, 3, 5, 0], 5: [1, 2, 3, 5, 0] };
const at = (d, t = "07:00") => `${d}T${t}:00.000Z`, r1 = (x) => Math.round(x * 10) / 10;
const perf = (distanceKm, timeMinutes, date) => ({ distanceKm, timeMinutes, date, kind: "race_best", source: "self_reported" });
const own = (goal, exp, days, pace, self, o = {}) => ({ goal, exp, days, pace, acts: [], self, race: o.race ?? "2027-04-18", refs: o.refs ?? [], goalTime: o.goalTime });
const weeksOf = (shape, n, pace, longKm) => Array.from({ length: n }, (_, i) => shape.map((min, j) => ({ id: `d${i}-${j}`, type: "running", date: at(pekiAddDays(START, -7 * (n - i) + [1, 2, 4, 6][j]), "05:00"), duration: min, distance: Math.round(min * 6000 / pace) / 100, source: "screenshot", validationStatus: "user_confirmed" }))).flat();
/** §23: planning without recorded history. "Dok" is the same experienced runner with recorded runs. */
const SELF_M = { currentWeeklyKm: 45, recentLongestKm: 22, recentConsistencyWeeks: 30, trainingYears: 6, raceExperience: "marathon" };
export const OWN = {
  "O-M-Erfahren": own("m", "experienced", 4, 350, SELF_M, { goalTime: 240, refs: [perf(HM, 110, "2026-11-22")] }),
  "O-M-Erfahren-Dok": { ...own("m", "experienced", 4, 350, SELF_M, { goalTime: 240, refs: [perf(HM, 110, "2026-11-22")] }), acts: weeksOf([55, 50, 55, 125], 12, 370) },
  "O-M-OhneLeistung": own("m", "experienced", 4, 370, SELF_M, { goalTime: 240 }),
  "O-M-Anfaenger-Ehrgeiz": own("m", "beginner", 4, 440, { currentWeeklyKm: 10, recentLongestKm: 5, recentConsistencyWeeks: 6, trainingYears: 0, raceExperience: "none" }, { goalTime: 210 }),
  "O-M-Widerspruch": own("m", "pro", 5, 380, { currentWeeklyKm: 20, recentLongestKm: 30, recentConsistencyWeeks: 1, trainingYears: 0, raceExperience: "marathon" }, { goalTime: 180 }),
  "O-HM-Erfahren": own("hm", "experienced", 4, 340, { currentWeeklyKm: 40, recentLongestKm: 17, recentConsistencyWeeks: 26, trainingYears: 4, raceExperience: "hm" }, { goalTime: 105, refs: [perf(10, 48, "2026-12-06")] }),
  "O-10k-Freizeit": own("10k", "experienced", 3, 380, { currentWeeklyKm: 22, recentLongestKm: 9, recentConsistencyWeeks: 12, trainingYears: 2, raceExperience: "short" }, { goalTime: 55, race: "2027-03-28" }),
  "O-5k-Neustart": own("5k", "beginner", 3, 480, { currentWeeklyKm: 0, recentLongestKm: 0 }, { race: "2027-04-04" }),
  "O-5k-Erfahren-6": own("5k", "experienced", 6, 320, { currentWeeklyKm: 45, recentLongestKm: 14, recentConsistencyWeeks: 40, trainingYears: 8, raceExperience: "short" }, { goalTime: 20, refs: [perf(5, 20.6, "2026-12-12")], race: "2027-04-04" }),
  "O-M-6Wochen": own("m", "experienced", 4, 360, { currentWeeklyKm: 40, recentLongestKm: 21, recentConsistencyWeeks: 20, trainingYears: 3, raceExperience: "hm" }, { goalTime: 230, race: "2027-02-14" }),
};
const OK = { recovery: "fresh", complaints: "none" }, FB = { rpe: 4, recovery: "normal", pain: "none" };
const BEHAVIOURS = { ...BEH, ...EXTRA_BEH, ohneRueckmeldung: { silent: true } };
let seq = 0;
export async function simulate(key, beh, given) {
  const p = given ?? OWN[key] ?? PROFILES[key] ?? EXTRA[key][0], b = BEHAVIOURS[beh], race = p.race, days = p.trainingDays ?? TD[p.days] ?? [1, 2, 3, 4, 5, 0];
  const reason = b.reason ?? (b.ill !== undefined ? "illness" : b.pain !== undefined ? "injury" : b.off && !b.noCheck ? "everyday" : undefined);
  const sim = { state: null, acts: [...p.acts], links: [] }, violations = [];
  const step = async (now, kind, extra = {}, readiness = OK) => {
    const db = createScientificDb({ userId: USER, now: () => now, state: sim.state, activities: sim.acts });
    db.links = structuredClone(sim.links); db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
    const deps = () => ({ ...db.deps(), developmentContext: () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(S4_ALL_APPROVALS) }) }), requestId = "req-dev-" + String(++seq).padStart(7, "0");
    const call = (body) => handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, requestId, ...body }, deps());
    const pv = await call({ action: "preview", kind, ...(readiness ? { readiness } : {}), ...extra });
    if (pv.body.status !== "preview") return { ok: false, body: pv.body };
    const cf = await call({ action: "confirm" });
    if (cf.status !== 200) return { ok: false, body: cf.body };
    sim.state = db.state; return { ok: true, body: pv.body };
  };
  const profile = { eventName: key, eventDate: race, distanceKm: DIST[p.goal], experience: p.exp, trainingDays: days, longRunDay: 0, performanceResults: p.refs ?? (p.ref ? [perf(p.ref[0], p.ref[1], "2026-12-13")] : []), currentWeeklyKm: 0, recentLongestKm: 0, ...(p.goalTime ? { goalTimeMinutes: p.goalTime } : {}), ...p.self };
  const created = await step(at(START, "18:00"), "create", { profile });
  if (!created.ok) return { key, beh, error: JSON.stringify(created.body).slice(0, 300) };
  const units = (pl) => workoutsOf(pl).filter((w) => w.scientific && w.kind !== "race"), min = (u) => u.scientific.durationSeconds / 60;
  const first = sim.state.plan.scientific.development, out = { key, beh, goal: p.goal, days: days.length, category: first.ability.category, evidence: first.ability.evidence, notes: first.ability.notes, stated: first.ability.stated, load: first.ability.load, pacing: { source: first.pacing.source, confidence: first.pacing.confidence, test: first.pacing.testSuggested, race: first.pacing.race }, goal0: first.goal, weeks: [], violations };
  let n = 0, w = 0;
  for (let monday = START; monday <= race; monday = pekiAddDays(monday, 7), w += 1) {
    const own = units(sim.state.plan).filter((u) => pekiMondayOf(u.date) === monday), path = sim.state.plan.scientific.development.weeks.find((x) => x.monday === monday);
    const row = { m: monday, kind: path?.kind, plan: Math.round(own.reduce((s, u) => s + min(u), 0)), km: r1(own.reduce((s, u) => s + u.distanceKm, 0)), long: Math.max(0, ...own.filter((u) => u.kind === "long").map(min)), longKm: Math.max(0, ...own.filter((u) => u.kind === "long").map((u) => u.distanceKm)),
      q: r1(own.reduce((s, u) => s + u.scientific.qualityWorkSeconds / 60, 0)), n: own.length, done: 0, doneLong: 0, u: own.map((u) => ({ d: u.date, t: u.scientific.templateId, v: u.scientific.variant, min: min(u), km: u.distanceKm, q: u.scientific.qualityWorkSeconds, load: u.scientific.load })) };
    out.weeks.push(row);
    const evDay = b.event === w && p.ev ? pekiAddDays(monday, 6) : null, bad = b.bad?.includes(w), painW = b.pain === w, offW = b.off?.includes(w) || (b.pain !== undefined && w === b.pain + 1);
    if (evDay) { sim.acts.push({ id: "race-" + evDay, type: "running", date: at(evDay, "05:00"), duration: p.ev[1], distance: p.ev[0], source: "screenshot", validationStatus: "user_confirmed" }); row.done += p.ev[1]; row.doneLong = p.ev[1]; }
    let i = 0;
    for (const u of own) {
      if (u.status !== "planned" || u.date <= START || u.date >= race) continue;
      i += 1; const k = n++;
      if (offW || b.missed?.(k, w, i) || (bad && i % 3 === 1) || (evDay && Math.abs(Date.parse(evDay) - Date.parse(u.date)) <= 864e5)) continue;
      const f = bad ? 0.8 : b.factor?.(k) ?? 1, ran = r1(min(u) * f), id = "a-" + u.id;
      sim.acts.push({ id, type: "running", date: at(u.date, "05:00"), duration: ran, distance: Math.round(ran * 6000 / p.pace) / 100, source: "screenshot", validationStatus: "user_confirmed" });
      if (!b.silent) {
        sim.links.push({ activity_id: id, workout_id: u.id });
        const fb = bad ? { rpe: 8, recovery: "very_tired", pain: "none" } : painW && (u.kind === "long" || i === 1) ? { rpe: 7, recovery: "tired", pain: "mild" } : FB;
        Object.assign(u, { status: "completed", linkedActivityId: id, feedback: { ...fb, savedAt: at(u.date, "08:00") } });
      }
      row.done += ran; row.doneLong = Math.max(row.doneLong, ran);
    }
    row.done = Math.round(row.done);
    const today = pekiAddDays(monday, 7), now = at(today);
    if (today >= race) break;
    if (b.noCheck && offW) continue;
    const readiness = b.silent ? null : bad ? { recovery: "very_tired", complaints: "none" } : painW ? { recovery: "tired", complaints: "affects_running" } : b.ill === w ? { recovery: "tired", complaints: "mild" } : b.pain !== undefined && w === b.pain + 1 ? { recovery: "normal", complaints: "mild" } : OK;
    const back = b.off ? w >= b.off[0] + 1 && w <= b.off.at(-1) + 2 : b.pain !== undefined && w === b.pain + 1;
    const go = async (kind, extra = {}) => { const x = await step(now, kind, { ...extra, ...(reason && back ? { breakReason: reason } : {}) }, readiness); if (x.body.error) violations.push(`${today}:${kind}:${x.body.violation ?? x.body.error}`); return x; };
    const dv = await go("development", evDay ? { performance: perf(p.ev[0], p.ev[1], evDay) } : {});
    row.review = dv.ok ? [dv.body.development.decision.kind, ...dv.body.development.decision.reasons].join(":") : "– " + (dv.body.reasons ?? [dv.body.error]).join(":");
    const rv = await go("revision"); if (rv.ok) row.check = (rv.body.proposals ?? []).filter((x) => x.requiresConfirmation).map((x) => x.action + ":" + x.reason).join(",");
    const v = validateScientificDocument(sim.state, today); if (v) violations.push(today + ":" + v);
  }
  // Rules every course has to keep (against what was really run or counted, see developmentReference).
  let hard = null;
  for (const [i, x] of out.weeks.entries()) {
    const before = out.weeks.slice(Math.max(0, i - 4), i), best = Math.max(0, ...before.map((y) => Math.max(y.done, y.done >= y.plan * 0.7 ? y.plan : 0))), bestLong = Math.max(out.load.longest30 && i < 5 ? out.load.longest30 : 0, ...before.map((y) => Math.max(y.doneLong, y.doneLong >= y.long * 0.9 ? y.long : 0)));
    if (x.kind === "load" && before.length >= 2 && best > 60 && x.plan > Math.max(best * 1.1, best + 10) + 6 && !["pause", "krank", "schmerz"].some((k) => beh.startsWith(k))) violations.push(`${x.m}:week+${Math.round((x.plan / best - 1) * 100)}%`);
    if (x.long && before.length >= 2 && bestLong > 30 && x.long > bestLong * 1.1 + 1.01 && !["pause", "krank", "schmerz"].some((k) => beh.startsWith(k))) violations.push(`${x.m}:long+${Math.round((x.long / bestLong - 1) * 100)}%`);
    if (x.q > Math.max(9.1, x.plan * 0.151)) violations.push(`${x.m}:quality${x.q}/${x.plan}`);
    for (const u of x.u) { if (u.load === "demanding" || u.load === "high") { if (hard && Date.parse(u.d) - Date.parse(hard) <= 864e5) violations.push(u.d + ":adjacent"); hard = u.d; } }
  }
  out.end = { goal: sim.state.plan.scientific.development.goal, ability: sim.state.plan.scientific.development.ability };
  return out;
}
export const line = (r) => r.error ? `${r.key} ${r.beh} ERROR ${r.error}` : `${r.key.padEnd(22)} ${r.beh.padEnd(12)} ${r.category}/${r.evidence.slice(0, 4)} ${r.weeks.map((x) => x.plan + "/" + x.long + (x.kind === "deload" ? "d" : x.kind === "taper" ? "t" : "")).join(" ")}${r.violations.length ? " !! " + r.violations.join(" ") : ""}`;
if (process.argv[1]?.endsWith("development-sim.mjs")) {
  const [i, m] = (arg("--shard") ?? "0/1").split("/").map(Number), only = new RegExp(arg("--only") ?? "."), beh = new RegExp(arg("--beh") ?? ".");
  const jobs = [...Object.keys(PROFILES).filter((k) => !k.startsWith("X-")).flatMap((k) => Object.keys(BEH).map((b) => [k, b])), ...Object.entries(EXTRA).flatMap(([k, [, bs]]) => bs.map((b) => [k, b])),
    ...Object.keys(OWN).flatMap((k) => ["gut", "verpasst", "ohneRueckmeldung", "pause", "krank"].map((b) => [k, b])), ...["HM-Freizeit", "M-Erfahren", "5k-Anfaenger"].map((k) => [k, "ohneRueckmeldung"])];
  const res = []; for (const [k, b] of jobs.filter(([k, b]) => only.test(k) && beh.test(b)).filter((_, j) => j % m === i)) { try { res.push(await simulate(k, b)); } catch (e) { res.push({ key: k, beh: b, error: String(e?.stack ?? e).slice(0, 600) }); } if (process.argv.includes("--print")) console.log(line(res.at(-1))); }
  if (arg("--out")) writeFileSync(arg("--out"), JSON.stringify(res));
}
