// Phase 9.5d.8b.4a – rein diagnostischer Runner (Dokumentation, keine Produktivlogik, kein Test).
//
// Frage: Wie verhalten sich Long-Run-Schritte (progress_long) bei WIEDERHOLTEN Plan-Checks, insbesondere in
// Entlastungs- und Taperwochen (Befund B-2)? Nutzt unverändert die Fixtures aus ../repro-9-5d8b3/profiles.json und
// die ECHTE Engine (adaptScientificPlan, read-only). Schreibt nur auf stdout.
//
// Aufruf (Node 22, im Repository-Root):
//   node --experimental-strip-types --no-warnings docs/scientific-training/repro-9-5d8b4a/progression-diagnostics.mjs > out.json
//
// Szenarien (ausdrücklich idealisiert, wie repro-9-5d8b3 «longitudinal»): jede geplante Einheit vor dem Check-Tag
// wurde exakt in geplanter Dauer gelaufen (RPE 3 bzw. 6, Erholung normal, keine Beschwerden), Check-in «frisch»,
// JEDE Vorschau wird bestätigt.
//   weekly – ein Plan-Check pro Woche (Montag 08:00Z), identisch zu repro-9-5d8b3
//   daily  – ein Plan-Check pro Kalendertag (08:00Z); bildet Nutzer ab, die den Coach täglich öffnen
// Zusätzlich gezählt: progress_quality / intro_quality je Wochentyp (B-2-Umfang).
// Jede übernommene Vorschau hat validateScientificRevision (dieselbe Prüfung wie der Server) bereits bestanden.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const rootArg = process.argv.indexOf("--root");
const root = rootArg > 0 ? resolve(process.argv[rootArg + 1]) : resolve(here, "../../..");
const sci = (name) => import(join(root, "shared/domain/peki/scientific", name));
const { generateScientificPlan } = await sci("planner.ts");
const { adaptScientificPlan } = await sci("adapt.ts");
const { TEST_ONLY_CONTEXT, SCIENTIFIC_ENGINE_VERSION, H } = await sci("config.ts");

const fx = JSON.parse(readFileSync(join(here, "../repro-9-5d8b3/profiles.json"), "utf8"));
const C = fx.common;
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const minutes = (w) => (w.scientific?.durationSeconds ?? 0) / 60;
const goalOf = (km) => (km === 5 ? "5k" : km === 10 ? "10k" : km < 30 ? "hm" : "m");

function weekType(plan, date) {
  const week = plan.weeks.find((w) => date >= w.startsOn && date <= w.endsOn);
  if (!week) return "none";
  if ((week.scientific?.reasonCodes ?? []).includes("TAPER_PROTECT")) return "taper";
  if (week.scientific?.deload) return "deload";
  return "loading";
}

function run(f, step) {
  const first = generateScientificPlan({ profile: f.profile, activities: f.activities, now: C.now, context: TEST_ONLY_CONTEXT, planId: C.planId, createdAt: C.createdAt });
  if (first.status !== "planCandidate") return { id: f.id, status: first.status };
  const planLongs = first.plan.weeks.flatMap((w) => w.workouts).filter((w) => w.kind === "long");
  const maxPlannedLong = planLongs.length ? Math.max(...planLongs.map(minutes)) : null;
  const paces = f.activities.map((a) => a.duration / a.distance).sort((a, b) => a - b);
  const pace = paces[Math.floor(paces.length / 2)];
  let state = { schemaVersion: 1, plan: first.plan, history: [] };
  const activities = [...f.activities];
  const steps = [];
  const otherGrowth = { progress_quality: { loading: 0, deload: 0, taper: 0 }, intro_quality: { loading: 0, deload: 0, taper: 0 } };
  for (let day = "2026-06-15"; day < f.profile.eventDate; day = addDays(day, step)) {
    const next = structuredClone(state.plan);
    for (const w of next.weeks.flatMap((x) => x.workouts)) {
      if (w.kind === "race" || w.date >= day || w.status === "completed") continue;
      w.status = "completed";
      w.feedback = { rpe: (w.scientific?.qualityWorkSeconds ?? 0) > 0 ? 6 : 3, recovery: "normal", pain: "none", savedAt: w.date + "T18:00:00.000Z" };
      const m = Math.round(minutes(w));
      activities.push({ id: `pg-${f.id}-${w.id}`, type: "running", date: w.date + "T05:00:00.000Z", duration: m, distance: Math.round(m / pace * 10) / 10, source: "screenshot", validationStatus: "user_confirmed" });
    }
    state = { ...state, plan: next };
    const a = adaptScientificPlan({ state, activities, now: day + "T08:00:00.000Z", context: TEST_ONLY_CONTEXT, requestId: `pg-${f.id}-${day}`,
      readiness: { reportedAt: day + "T07:30:00.000Z", recovery: "fresh", complaints: "none" } });
    if (a.status === "proposals" && a.preview?.ok) {
      for (const p of a.proposals.filter((x) => x.action === "progress_long")) {
        const before = Number(/· (\d+) min/.exec(p.before)?.[1]), after = Number(/· (\d+) min/.exec(p.after)?.[1]);
        steps.push({ check: day, workoutDate: p.date, weekType: weekType(state.plan, p.date), before, after });
      }
      for (const p of a.proposals.filter((x) => x.action === "progress_quality" || x.action === "intro_quality")) {
        const t = weekType(state.plan, p.date); if (t !== "none") otherGrowth[p.action][t] += 1;
      }
      state = a.preview.next;
    }
  }
  const finalLongs = state.plan.weeks.flatMap((w) => w.workouts).filter((w) => w.kind === "long");
  const byType = (t) => { const xs = finalLongs.filter((w) => weekType(state.plan, w.date) === t).map(minutes); return xs.length ? Math.max(...xs) : null; };
  const perWorkout = new Map();
  for (const s of steps) perWorkout.set(s.workoutDate, (perWorkout.get(s.workoutDate) ?? 0) + 1);
  const goal = goalOf(f.profile.distanceKm), level = first.plan.scientific.basis.level;
  const [absMin] = H.longRunAbsoluteCaps.value[goal][level === "X" ? "X" : level === "E" ? "E" : "I"];
  const d30 = first.plan.scientific.basis.d30Minutes;
  return { id: f.id, level, maxPlannedLong,
    maxLongAfter: { loading: byType("loading"), deload: byType("deload"), taper: byType("taper") },
    plannedDeloadLongMax: (() => { const xs = planLongs.filter((w) => weekType(first.plan, w.date) === "deload").map(minutes); return xs.length ? Math.max(...xs) : null; })(),
    plannedTaperLongMax: (() => { const xs = planLongs.filter((w) => weekType(first.plan, w.date) === "taper").map(minutes); return xs.length ? Math.max(...xs) : null; })(),
    stepCount: steps.length, stepsInDeloadOrTaper: steps.filter((s) => s.weekType !== "loading").length,
    maxStepsOnOneWorkout: Math.max(0, ...perWorkout.values()),
    otherGrowthByWeekType: otherGrowth,
    serverValidationLongRunBoundMinutes: d30 === undefined ? null : Math.min(absMin, d30 * H.personalDurationFactor.value),
    steps };
}

const out = { schema: "cp-scientific-repro-9-5d8b4a/v1", engineVersion: SCIENTIFIC_ENGINE_VERSION, fixtures: "../repro-9-5d8b3/profiles.json", scenarios: {} };
for (const [name, step] of [["weekly", 7], ["daily", 1]]) out.scenarios[name] = fx.profiles.map((f) => run(f, step));
process.stdout.write(JSON.stringify(out, null, 1) + "\n");
