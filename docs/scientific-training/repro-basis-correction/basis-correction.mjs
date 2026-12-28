// Basis correction (28.12.2026) – before/after comparison and progression trace with the REAL server path. Synthetic data only.
// Run (absolute path!): node --experimental-strip-types --no-warnings "$PWD/docs/scientific-training/repro-basis-correction/basis-correction.mjs"
//   --root /path/to/other/checkout   run the same runners with another engine version (e.g. main before the correction)
//   --trace <runner>                 weekly progression trace (blocking rules) instead of the overview
//   --no-one-off                     trace without the one-off long-run/quality steps of the plan check
//   --no-self-report                 trace without the runner's own weekly/longest details
// Packages 1–4 are evaluated with the synthetic test_only context; the medical locks MED-P3-1…3, SW-P2-08 and SW-P2-11 stay
// closed. SIM: every planned unit is run as planned with good feedback and every proposal is confirmed.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] ?? true : null; };
const root = resolve(arg("--root") ?? fileURLToPath(new URL("../../..", import.meta.url)));
const sci = (name) => import(`${root}/shared/domain/peki/scientific/${name}.ts`);
const { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } = await sci("config");
const { handleScientificAction } = await sci("server");
const { validatePlanInvariants, workoutsOf } = await sci("revision");
const { validateScientificDocument } = await sci("planDocument");
const { P3_ALL_APPROVALS, progressionReview } = await sci("package3");
const { P4_ALL_APPROVALS } = await sci("package4");
const { goalCapacity } = await sci("package1");
const { RUNNING_FOUNDATIONS } = await sci("runningFoundations");
const { pekiAddDays, pekiMondayOf } = await import(`${root}/shared/domain/peki/pekiRunEligibility.ts`);
const { createScientificDb } = await import(`${root}/tests/support/scientificDbFake.mjs`);

const START = "2026-12-28", PACE = 405, USER = "00000000-0000-4000-8000-0000000000b5";
const RACE = { "5k": "2027-04-04", "10k": "2027-04-04", hm: "2027-04-18", m: "2027-04-18" };
const DISTANCE = { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 };
const keys = Object.keys(RUNNING_FOUNDATIONS);
const FOUNDATIONS = {
  documented: new Set(keys.flatMap((k) => RUNNING_FOUNDATIONS[k].approvals)),
  values: Object.fromEntries(keys.map((k) => [k, Object.fromEntries(Object.keys(RUNNING_FOUNDATIONS[k].parameters).map((n) => [n, 1]))])),
  enabled: new Map(keys.map((k) => [k, "sim"])),
};
const P2_APPROVALS = ["SW-P2-01", "SW-P2-02", "SW-P2-03", "SW-P2-04", "SW-P2-05", "SW-P2-07", "SW-P2-09", "SW-P2-10"];
const p2 = { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS, approvals: new Set(P2_APPROVALS) };
const p3 = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_ALL_APPROVALS) };
const p4 = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P4_ALL_APPROVALS), foundations: FOUNDATIONS };
const VARIANTS = { "Basis/P1": 1, "+P2": 2, "+P3": 3, "+P4": 4 }; // Package 1 is display only: same plan as the basis

const at = (day, time = "07:00") => `${day}T${time}:00.000Z`;
const run = (id, day, minutes) => ({ id, type: "running", date: at(day, "05:00"), duration: minutes, distance: Math.round(minutes * 60 / PACE * 100) / 100,
  source: "screenshot", validationStatus: "user_confirmed" });
/** Weeks oldest first; the last run of a week is the Sunday long run. */
const weeks = (list) => list.flatMap((w, i) => w.map((m, j) => run(`h${i}-${j}`, pekiAddDays(START, -7 * (list.length - i) + (j === w.length - 1 ? 6 : [1, 2, 4][j])), m)));
const same = (w, n = 4) => Array.from({ length: n }, () => w);
const once = (w, long) => [w, [...w.slice(0, -1), long], w, w];
const self = { currentWeeklyKm: 30, recentLongestKm: 15 };
export const RUNNERS = {
  "M-Ausreisser": { goal: "m", acts: weeks(once([45, 45, 45, 80], 150)), self },
  "M-zweimal-150": { goal: "m", acts: weeks([[45, 45, 45, 150], [45, 45, 45, 80], [45, 45, 45, 150], [45, 45, 45, 80]]), self },
  "M-regelmaessig-150": { goal: "m", acts: weeks(same([45, 45, 45, 150])), self },
  "HM-Ausreisser": { goal: "hm", acts: weeks(once([35, 35, 60], 110)), self },
  "HM-regelmaessig-100": { goal: "hm", acts: weeks(same([40, 40, 100])), self },
  "10k-Ausreisser": { goal: "10k", acts: weeks(once([30, 30, 45], 85)), self },
  "5k-Ausreisser": { goal: "5k", acts: weeks(once([25, 25, 40], 75)), self },
  "HM-eine-Woche": { goal: "hm", acts: weeks([[45, 50, 95]]), self: { currentWeeklyKm: 40, recentLongestKm: 18, recentConsistencyWeeks: 16 } },
  "HM-vier-Wochen-Import": { goal: "hm", acts: weeks(same([45, 50, 95])), self: { currentWeeklyKm: 40, recentLongestKm: 18, recentConsistencyWeeks: 16 } },
  "M-nur-Selbstangabe": { goal: "m", acts: [], self: { currentWeeklyKm: 60, recentLongestKm: 25, recentConsistencyWeeks: 20 } },
};

let seq = 0;
export async function simulate(key, level, { oneOff = true, selfReport = true, onWeek } = {}) {
  const r = RUNNERS[key], race = RACE[r.goal];
  const sim = { state: null, acts: [...r.acts], links: [], violations: [] };
  const step = async (now, kind, extra = {}) => {
    const db = createScientificDb({ userId: USER, now: () => now, state: sim.state, activities: sim.acts });
    db.links = structuredClone(sim.links); db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
    const deps = () => ({ ...db.deps(), ...(level > 1 ? { package2Context: () => p2 } : {}), ...(level > 2 ? { package3Context: () => p3 } : {}), ...(level > 3 ? { package4Context: () => p4 } : {}) });
    const requestId = "req-basis-" + String(++seq).padStart(6, "0");
    const call = (body) => handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, requestId, ...body }, deps());
    const preview = await call({ action: "preview", kind, readiness: { recovery: "fresh", complaints: "none" }, ...extra });
    if (preview.body.status !== "preview") return { ok: false, body: preview.body };
    const confirm = await call({ action: "confirm" });
    if (confirm.status !== 200) return { ok: false, body: confirm.body };
    sim.state = db.state;
    return { ok: true, body: preview.body };
  };
  const profile = { eventName: key, eventDate: race, distanceKm: DISTANCE[r.goal], experience: "experienced", trainingDays: [0, 2, 3, 5], longRunDay: 0, performanceResults: [],
    currentWeeklyKm: 0, recentLongestKm: 0, ...(selfReport ? r.self : {}) };
  const created = await step(at(START, "18:00"), "create", { profile });
  if (!created.ok) throw new Error(key + ": " + JSON.stringify(created.body));
  const initial = structuredClone(sim.state.plan);
  for (let monday = START; monday <= race; monday = pekiAddDays(monday, 7)) {
    for (const u of workoutsOf(sim.state.plan)) {
      if (!u.scientific || u.kind === "race" || u.status !== "planned" || pekiMondayOf(u.date) !== monday || u.date <= START) continue;
      const a = run("a-" + u.id, u.date, u.scientific.durationSeconds / 60);
      sim.acts.push(a); sim.links.push({ activity_id: a.id, workout_id: u.id });
      Object.assign(u, { status: "completed", linkedActivityId: a.id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(u.date, "08:00") } });
    }
    const today = pekiAddDays(monday, 7), now = at(today);
    if (today > race) break;
    const done = [];
    const go = async (kind) => { const x = await step(now, kind); if (x.ok) done.push(kind); if (x.body.error) sim.violations.push(`${today}:${kind}:${x.body.violation ?? x.body.error}`); return x; };
    if (level > 1) await go("basis_review");
    if (level > 3) await go("pace_update");
    const review = level > 2 ? progressionReview({ state: sim.state, activities: sim.acts, now, readiness: { reportedAt: now, recovery: "fresh", complaints: "none" } }, { ...p3, package2: p2 }) : null;
    const progressed = level > 2 ? (await go("progression")).ok : false;
    const check = oneOff && !progressed ? await go("revision") : null;
    const violation = validateScientificDocument(sim.state, today) ?? validatePlanInvariants({ ...sim.state.plan, weeks: sim.state.plan.weeks.filter((w) => w.startsOn >= pekiAddDays(today, 7)) }, today);
    if (violation) sim.violations.push(today + ":" + violation);
    onWeek?.({ today, done, review, check });
  }
  return { initial, final: sim.state.plan, violations: sim.violations };
}
/** minutes / long run (units), E = deload, T = taper or race week. */
export const weeksOf = (plan) => plan.weeks.map((w) => {
  const us = w.workouts.filter((u) => u.kind !== "race"), min = (u) => u.scientific.durationSeconds / 60;
  const mark = w.scientific?.deload ? "E" : (w.scientific?.reasonCodes ?? []).includes("TAPER_PROTECT") ? "T" : "";
  return { minutes: Math.round(us.reduce((s, u) => s + min(u), 0)), long: Math.max(0, ...us.filter((u) => u.kind === "long").map(min)), units: us.length, mark };
});
const line = (plan) => weeksOf(plan).map((w) => `${w.minutes}/${w.long}(${w.units})${w.mark}`).join(" ");

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const trace = arg("--trace");
  if (trace) {
    const options = { oneOff: !process.argv.includes("--no-one-off"), selfReport: !process.argv.includes("--no-self-report") };
    for (const [name, level] of [["Basis/P1", 1], ["+P3", 3]]) {
      console.log(`=== ${trace} ${name}`);
      const r = await simulate(trace, level, { ...options, onWeek: ({ today, done, review, check }) => {
        const c = review?.corridor, d = review?.doseBefore;
        console.log(`${today} | bestätigt: ${done.join(", ") || "–"}` + (review ? ` | P3 ${review.decision} (${[...new Set([...review.reasons, ...review.blockers])].join(", ")}) Dosis ${d.weeklyMinutes}/${d.long}, Wochendecke ${c?.ceiling}, Long-Run-Deckel ${c?.longCap} (${c?.longCapBy})` : "")
          + (check ? ` | Plan-Check: ${(check.body.proposals ?? []).map((p) => p.reason).join(", ") || "kein Vorschlag"}` : ""));
      } });
      console.log(line(r.final), "| Regelverletzungen", r.violations.length);
    }
  } else for (const key of Object.keys(RUNNERS)) {
    for (const [name, level] of Object.entries(VARIANTS)) {
      const r = await simulate(key, level), b = r.initial.scientific.basis, cap = goalCapacity(r.initial, FOUNDATIONS);
      if (level === 1) console.log(`=== ${key}: Stufe ${b.level}, Woche ${b.weeklyMinutes}, Maximum ${b.d30Minutes ?? "–"} min/${b.l30Km ?? "–"} km, P1 ${cap?.state ?? "–"}\ninitial    ${line(r.initial)}`);
      console.log(`${name.padEnd(10)} ${line(r.final)} | Regelverletzungen ${r.violations.length}`);
    }
  }
}
