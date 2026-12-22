// Phase 9.5d.8b.3 – rein diagnostischer Reproduktionsrunner (Dokumentation, keine Produktivlogik).
//
// Führt die synthetischen Praxisprofile und die F6-Kalenderanalyse mit dem ECHTEN Planer der Engine aus.
// Liest nur die JSON-Fixtures in diesem Ordner und importiert die Engine-Module read-only; schreibt nichts, ausser
// auf stdout. Ist kein Test (Dateiname passt nicht auf die Muster von `node --test`) und wird von keinem Build genutzt.
//
// Aufruf (Node 22, im Repository-Root):
//   node --experimental-strip-types --no-warnings docs/scientific-training/repro-9-5d8b3/run-diagnostics.mjs > out.json
// Optional gegen einen anderen Checkout (z. B. einen Worktree des Base-Commits):
//   ... run-diagnostics.mjs --root /pfad/zum/checkout
//
// Abschnitte der Ausgabe:
//   profiles     – Engine-Ausgabe (generateScientificPlan) je Profil, Eingaben unverändert aus profiles.json
//   sensitivity  – dieselben Profile OHNE recentConsistencyWeeks (zeigt den Einfluss der Selbstauskunft)
//   longitudinal – wöchentliche Plan-Checks (adaptScientificPlan) unter ausdrücklich idealisierten Annahmen
//   taper        – F6: tatsächliche Reduktion je Ziel und Wettkampfwochentag
//   hypothetical – NICHT Engine-Verhalten: Paket-A-Ampel (nicht freigegeben) auf Basis von longitudinal
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const rootArg = process.argv.indexOf("--root");
const root = rootArg > 0 ? resolve(process.argv[rootArg + 1]) : resolve(here, "../../..");
const sci = (name) => import(join(root, "shared/domain/peki/scientific", name));
const { generateScientificPlan } = await sci("planner.ts");
const { adaptScientificPlan } = await sci("adapt.ts");
const { TEST_ONLY_CONTEXT, SCIENTIFIC_ENGINE_VERSION } = await sci("config.ts");

const fixtures = JSON.parse(readFileSync(join(here, "profiles.json"), "utf8"));
const taperFixture = JSON.parse(readFileSync(join(here, "taper-calendar.json"), "utf8"));
const addDays = (day, n) => { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const minutes = (w) => (w.scientific?.durationSeconds ?? 0) / 60;
const C = fixtures.common;

function plan(profile, activities, common = C) {
  return generateScientificPlan({ profile, activities, now: common.now, context: TEST_ONLY_CONTEXT, planId: common.planId, createdAt: common.createdAt });
}

/** Compact, complete-enough summary of one engine result (all values read from the engine output). */
function summarize(result) {
  if (result.status !== "planCandidate") return { status: result.status, reasons: result.reasons ?? [] };
  const p = result.plan, s = p.scientific, b = s.basis;
  const weeks = p.weeks.map((w) => {
    const runs = w.workouts.filter((x) => x.kind !== "race");
    return { number: w.number, startsOn: w.startsOn, phase: w.phase, deload: !!w.scientific?.deload, reasons: w.scientific?.reasonCodes ?? [],
      runs: runs.length, minutes: Math.round(runs.reduce((t, x) => t + minutes(x), 0)),
      longRun: runs.filter((x) => x.kind === "long").map((x) => Math.round(minutes(x)))[0] ?? null,
      quality: runs.filter((x) => (x.scientific?.qualityWorkSeconds ?? 0) > 0).map((x) => x.scientific.templateId) };
  });
  const full = weeks.slice(1).filter((w) => w.phase !== "race");
  const qualityCount = {};
  for (const w of weeks) for (const t of w.quality) qualityCount[t] = (qualityCount[t] ?? 0) + 1;
  return {
    status: result.status, engineVersion: p.engineVersion,
    level: b.level, basisSource: b.source, consistencyHint: b.consistencyHint, weeklyMinutesBasis: b.weeklyMinutes ?? null,
    d30Minutes: b.d30Minutes ?? null, l30Km: b.l30Km ?? null,
    observedBlocks: b.blocks.map((x) => ({ from: x.from, to: x.to, runs: x.runs, minutes: x.minutes, coverage: x.coverage })),
    safetyState: s.safety ?? null, planReasons: result.reasons ?? [], scientificReasons: s.reasonCodes ?? [], preparationGap: s.preparationGap,
    // Engine race-pace band (only from a same-distance reference ≤ 56 days, C06). NOT the goal-time display field.
    racePaceBandSecondsPerKm: s.pace?.racePaceBand ?? null,
    raceReference: s.pace?.raceReference ?? null,
    // Scientific planner: midpoint of racePaceBand (planner.ts), i.e. from the reference, never from the goal time.
    racePaceMidpointSecondsPerKm: p.racePaceSecondsPerKm ?? null,
    weeksTotal: weeks.length,
    fullWeekMinutes: { min: Math.min(...full.map((w) => w.minutes)), max: Math.max(...full.map((w) => w.minutes)) },
    longRun: { min: Math.min(...full.map((w) => w.longRun ?? Infinity).filter(Number.isFinite)) || null, max: Math.max(0, ...full.map((w) => w.longRun ?? 0)) || null },
    runsPerWeekMax: Math.max(...full.map((w) => w.runs)),
    qualityCount, weeks,
  };
}

// ---- profiles + sensitivity ------------------------------------------------------------------------------
const profiles = fixtures.profiles.map((f) => ({ id: f.id, label: f.label, result: summarize(plan(f.profile, f.activities)) }));
const sensitivity = fixtures.profiles.filter((f) => f.profile.recentConsistencyWeeks !== undefined).map((f) => {
  const { recentConsistencyWeeks, ...withoutSelfReport } = f.profile;
  const r = summarize(plan(withoutSelfReport, f.activities));
  return { id: f.id, removed: { recentConsistencyWeeks }, level: r.level, longRunMax: r.longRun?.max ?? null, fullWeekMinutesMax: r.fullWeekMinutes?.max ?? null, qualityCount: r.qualityCount };
});

// ---- longitudinal: idealised weekly plan-checks ------------------------------------------------------------
// Annahmen (ausdrücklich, idealisiert): Plan-Check jeden Montag 08:00Z ab 2026-06-15; jede vorher geplante Einheit
// wurde exakt in geplanter Dauer gelaufen (Aktivität mit Distanz = Dauer / Median-Pace der Fixture-Läufe); Feedback
// RPE 3 (easy/long) bzw. 6 (Qualität), Erholung normal, keine Beschwerden; Check-in «frisch»; jede Vorschau wird
// bestätigt. Keine Zusatzsportlast über die Profilangaben hinaus. Ergebnis = Obergrenze unter heutigen Regeln.
function longitudinal(f, profile = f.profile) {
  const first = plan(profile, f.activities);
  if (first.status !== "planCandidate") return { id: f.id, status: first.status };
  const paces = f.activities.map((a) => a.duration / a.distance).sort((a, b) => a - b);
  const pace = paces[Math.floor(paces.length / 2)];
  let state = { schemaVersion: 1, plan: first.plan, history: [] };
  let activities = [...f.activities];
  const checks = [];
  for (let day = "2026-06-15"; day < profile.eventDate; day = addDays(day, 7)) {
    const next = structuredClone(state.plan);
    for (const w of next.weeks.flatMap((x) => x.workouts)) {
      if (w.kind === "race" || w.date >= day || w.status === "completed") continue;
      w.status = "completed";
      w.feedback = { rpe: (w.scientific?.qualityWorkSeconds ?? 0) > 0 ? 6 : 3, recovery: "normal", pain: "none", savedAt: w.date + "T18:00:00.000Z" };
      const m = Math.round(minutes(w));
      activities.push({ id: `lg-${f.id}-${w.id}`, type: "running", date: w.date + "T05:00:00.000Z", duration: m, distance: Math.round(m / pace * 10) / 10, source: "screenshot", validationStatus: "user_confirmed" });
    }
    state = { ...state, plan: next };
    const a = adaptScientificPlan({ state, activities, now: day + "T08:00:00.000Z", context: TEST_ONLY_CONTEXT, requestId: `lg-${f.id}-${day}`,
      readiness: { reportedAt: day + "T07:30:00.000Z", recovery: "fresh", complaints: "none" } });
    if (a.status === "proposals" && a.preview?.ok) state = a.preview.next;
    const week = state.plan.weeks.find((w) => w.workouts.some((x) => x.date >= day && x.date < addDays(day, 7)));
    const runs = (week?.workouts ?? []).filter((x) => x.kind !== "race");
    checks.push({ day, phase: week?.phase ?? null, deload: !!week?.scientific?.deload, taper: (week?.scientific?.reasonCodes ?? []).includes("TAPER_PROTECT"),
      status: a.status, proposals: (a.proposals ?? []).filter((p) => p.reason !== "ACTUAL_NOT_LINKED").map((p) => `${p.action}:${p.reason}${p.after ? " → " + p.after : ""}`),
      weekMinutes: Math.round(runs.reduce((t, x) => t + minutes(x), 0)), longRun: runs.filter((x) => x.kind === "long").map((x) => Math.round(minutes(x)))[0] ?? null });
  }
  const loading = checks.filter((c) => !c.deload && !c.taper && c.phase !== "race");
  return { id: f.id, assumedPaceMinPerKm: Math.round(pace * 100) / 100, checks,
    maxLongRunLoadingWeeks: Math.max(0, ...loading.map((c) => c.longRun ?? 0)) || null,
    maxWeekMinutesLoadingWeeks: Math.max(0, ...loading.map((c) => c.weekMinutes)) || null,
    stepsInDeloadOrTaper: checks.filter((c) => (c.deload || c.taper) && c.proposals.some((p) => p.startsWith("progress_long"))).map((c) => c.day),
    weekBudgetSignals: checks.filter((c) => c.proposals.some((p) => p.includes("WEEK_BUDGET_REVIEW"))).map((c) => c.day) };
}
const longitudinalResults = fixtures.profiles.map((f) => longitudinal(f));
for (const row of sensitivity) {
  const f = fixtures.profiles.find((x) => x.id === row.id);
  const { recentConsistencyWeeks, ...withoutSelfReport } = f.profile;
  const L = longitudinal(f, withoutSelfReport);
  row.longitudinalMaxLongRun = L.maxLongRunLoadingWeeks ?? null;
  row.longitudinalMaxWeekMinutes = L.maxWeekMinutesLoadingWeeks ?? null;
}

// ---- hypothetical Paket-A evaluation (NOT engine behaviour, NOT approved) ----------------------------------
const PROPOSAL = { hm: { longRun: 90, week: 150 }, m: { longRun: 120, week: 210 }, tightShare: 0.8 }; // Paket A, not_approved
const goalOf = (km) => (km === 5 ? "5k" : km === 10 ? "10k" : km < 30 ? "hm" : "m");
const hypothetical = fixtures.profiles.map((f) => {
  const goal = goalOf(f.profile.distanceKm);
  const L = longitudinalResults.find((x) => x.id === f.id);
  const P = profiles.find((x) => x.id === f.id).result;
  const reachLong = L.maxLongRunLoadingWeeks ?? 0, reachWeek = L.maxWeekMinutesLoadingWeeks ?? 0;
  let capacity = "nicht beurteilt";
  if (PROPOSAL[goal]) {
    const share = Math.min(reachLong / PROPOSAL[goal].longRun, reachWeek / PROPOSAL[goal].week);
    capacity = share >= 1 ? "ausreichend" : share >= PROPOSAL.tightShare ? "knapp" : "nicht ausreichend";
  }
  const observedWeeksWithRun = P.observedBlocks.filter((b) => b.runs >= 1).length;
  const sameDistance = (f.profile.performanceResults ?? []).filter((r) => r.distanceKm === f.profile.distanceKm);
  let goalTime = "keine Zielzeit";
  if (f.profile.goalTimeMinutes) {
    if (!sameDistance.length) goalTime = "nicht beurteilbar (keine Referenz gleicher Distanz)";
    else { const ref = sameDistance[0].timeMinutes; goalTime = (ref - f.profile.goalTimeMinutes) / ref > 0.05 ? "ambitioniert" : "plausibel"; }
  }
  return { id: f.id, goal, basis: "longitudinal (idealisierte Obergrenze unter heutigen Regeln)", reachableLongRun: reachLong, reachableWeekMinutes: reachWeek,
    capacity, observedWeeksWithRun, shortHistory: observedWeeksWithRun < 4, goalTime };
});

// ---- taper calendar (F6) ------------------------------------------------------------------------------------
const taper = [];
const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
for (const [goal, g] of Object.entries(taperFixture.goals)) for (let k = 0; k < 7; k += 1) {
  const race = addDays(taperFixture.firstMonday, 7 * g.weeksFromMonday + k);
  const r = plan({ eventName: "taper-" + goal, eventDate: race, distanceKm: g.distanceKm, ...taperFixture.profileTemplate }, taperFixture.activities, taperFixture.common);
  const runs = r.plan.weeks.flatMap((w) => w.workouts.filter((x) => x.kind !== "race"));
  const sum = (from, to) => Math.round(runs.filter((x) => x.date >= from && x.date <= to).reduce((t, x) => t + minutes(x), 0));
  const weeks = r.plan.weeks.slice(1).map((w) => ({ startsOn: w.startsOn, deload: !!w.scientific?.deload, taper: (w.scientific?.reasonCodes ?? []).includes("TAPER_PROTECT"),
    minutes: Math.round(w.workouts.filter((x) => x.kind !== "race").reduce((t, x) => t + minutes(x), 0)) }));
  const loading = weeks.filter((w) => !w.deload && !w.taper).map((w) => w.minutes).sort((a, b) => a - b);
  const reference = loading[Math.floor(loading.length / 2)];
  const taperWeeks = weeks.filter((w) => w.taper);
  const specFrom = r.plan.scientific.phases.find((p) => p.phase === "taper").from;
  const lastLoading = weeks.filter((w) => !w.taper).pop();
  taper.push({ goal, race, weekday: WD[new Date(race + "T00:00:00Z").getUTCDay()], specifiedTaperFrom: specFrom, effectiveReductionFrom: taperWeeks[0]?.startsOn,
    reducedDaysBeforeRace: Math.round((Date.parse(race) - Date.parse(taperWeeks[0]?.startsOn)) / 864e5), referenceWeekMinutes: reference,
    reductionLast7DaysPct: Math.round(100 * (1 - sum(addDays(race, -7), addDays(race, -1)) / reference)),
    reductionDays8to14Pct: Math.round(100 * (1 - sum(addDays(race, -14), addDays(race, -8)) / reference)),
    runsInRaceWeekBeforeRace: runs.filter((x) => x.date >= (taperWeeks[taperWeeks.length - 1]?.startsOn ?? race) && x.date < race).length,
    deloadWeekDirectlyBeforeTaper: !!lastLoading?.deload, taperWeekMinutes: taperWeeks.map((w) => w.minutes) });
}

console.log(JSON.stringify({ schema: "cp-scientific-repro-9-5d8b3-output/v1", engineVersion: SCIENTIFIC_ENGINE_VERSION, root: "(Repository-Checkout)",
  profiles, sensitivity, longitudinal: longitudinalResults, hypothetical, taper }, null, 1));
