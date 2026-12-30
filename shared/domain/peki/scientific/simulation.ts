import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiProfile, PlannedWorkout } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "./config.ts";
import type { HealthStatus } from "./health.ts";
import { loadState } from "./loadState.ts";
import { goalCapacity, type CapacityState, type GoalTimeResult } from "./package1.ts";
import type { P2ApprovalId } from "./package2.ts";
import { P3_ALL_APPROVALS } from "./package3.ts";
import { currentGoalCheck, P4_ALL_APPROVALS } from "./package4.ts";
import { workoutsOf } from "./revision.ts";
import { RUNNING_FOUNDATIONS, type FoundationContext, type FoundationKey } from "./runningFoundations.ts";
import type { CommitResult, PreviewRow, ScientificServerDeps, ServerResponse } from "./server.ts";
import { S3_ALL_APPROVALS } from "./stage3.ts";
import type { Package4Zones } from "./types.ts";

/**
 * Hypothetical course of a whole preparation for a preview-only account ("what would the complete engine do if I trained
 * like this?"). Nothing here decides anything about training: the same server core as always (`act` = handleScientificAction,
 * preview → confirm) runs week by week against a store that lives in the memory of one request.
 *
 * Separation from real training:
 *  - The input is plain data. No client, no real `ScientificServerDeps`, no request id gets in, so nothing can be stored.
 *  - The synthetic `test_only` approvals are private to this module and only ever attached to the memory store below.
 *  - The returned plan has no plan id, no adjustments, no links and no feedback, and is marked as a simulation.
 *  - Saved health entries are passed on unchanged: a real stop or hold also stops the simulated growth.
 *
 * Still closed here, as in every simulation so far: MED-P3-1…3, SW-P2-08 and SW-P2-11.
 */
export const SIMULATION_SCENARIOS = ["optimal", "realistic", "break"] as const;
export type SimulationScenario = typeof SIMULATION_SCENARIOS[number];
export const isSimulationScenario = (v: unknown): v is SimulationScenario => SIMULATION_SCENARIOS.includes(v as SimulationScenario);

/** Assumed behaviour. Deterministic, so the same data always gives the same course. */
export const SIMULATION_ASSUMPTIONS = Object.freeze({
  /** realistic: of eleven units in a row one is missed and one shortened to 80 %; the others vary by a few percent. Eleven
   *  shares no factor with 2–6 units per week, so the misses wander over all weekdays instead of always hitting the long run. */
  realistic: { cycle: 11, missed: 6, shortened: 2, share: 0.8, variation: [1, 1.04, 0.96, 1.02, 0.93, 1] },
  /** break: three whole weeks without a run after five weeks of training, reason "everyday" (holidays or no time).
   *  No plan check during the break, the first one on the Monday of the return. With fewer than twelve weeks to the race the
   *  break starts earlier, so that four weeks remain after it; with fewer than eight there is no break scenario. */
  break: { afterWeeks: 5, weeks: 3, minWeeksAfter: 4 },
});

/** Calendar weeks of one simulation, from the current week to the race week. The time grows faster than the number of
 *  weeks and one request has about 2 s of CPU, so a longer preparation is refused as a whole, never cut short.
 *  Only this module knows the limit: plans themselves have none. */
const MAX_WEEKS = 20;

type Dose = { week: number; long: number; runs: number };
export type SimulationStep = {
  kind: "basis" | "progression" | "pace" | "check";
  decision: string; from?: Dose; to?: Dose; reasons: string[];
};
export type SimulationWeek = {
  from: string; phase: string; deload: boolean; taper: boolean; paused: boolean;
  sessions: number; minutes: number; longMinutes: number;
  doneSessions: number; doneMinutes: number; doneLongMinutes: number;
  /** Estimated with the runner's own median easy pace. */
  km: number; longKm: number;
  /** Quality units of the week (template and minutes of quality work). */
  quality: Array<{ template: string; variant: string; minutes: number }>;
  /** Paces confirmed and still valid in this week (package 4); null: training by effort. */
  zones: Package4Zones | null; racePace: { min: number; max: number } | null;
  capacity: CapacityState | "not_assessed" | null;
  /** Evidenced weekly load after this week and what the check on the following Monday did. */
  load?: number; steps: SimulationStep[];
  /** Why no progression step was taken on the following Monday (codes of the engine). */
  held: string[];
};
export type SimulationGoal = { capacity: CapacityState | "not_assessed" | null; weeklyMinutes?: number; planLongRunMinutes?: number; time: Pick<GoalTimeResult, "category" | "estimateMinutes" | "goalDeviation" | "reason"> | null };
export type SimulationSummary = {
  firstWeekMinutes: number; highestWeekMinutes: number; firstLongMinutes: number | null; longestLongMinutes: number | null;
  progressionSteps: number; reductions: number; qualitySessions: number; sessions: number; doneSessions: number;
  goalStart: SimulationGoal; goalEnd: SimulationGoal;
};
export type SimulationResult =
  | { ok: true; scenario: SimulationScenario; plan: PekiPlan; weeks: SimulationWeek[]; summary: SimulationSummary; easyPaceSecondsPerKm: number; pause?: { from: string; to: string } }
  | { ok: false; error: "simulation_unavailable" | "simulation_too_short" } | { ok: false; error: "simulation_too_long"; weeks: number; maxWeeks: number };
export type SimulationInput = { profile: PekiProfile; activities: readonly Activity[]; health: HealthStatus; now: string; scenario: SimulationScenario };
type Act = (body: unknown, deps: ScientificServerDeps) => Promise<ServerResponse>;

/** Synthetic approvals. Private: no other module can import them. The parameter value is only a placeholder that marks a
 *  slot as filled; no planning code reads it. */
function syntheticContexts(): Pick<ScientificServerDeps, "package2Context" | "package3Context" | "package4Context" | "stage3Context"> & { foundations: FoundationContext } {
  const keys = Object.keys(RUNNING_FOUNDATIONS) as FoundationKey[];
  const foundations: FoundationContext = {
    documented: new Set(keys.flatMap((k) => [...RUNNING_FOUNDATIONS[k].approvals])),
    values: Object.fromEntries(keys.map((k) => [k, Object.fromEntries(Object.keys(RUNNING_FOUNDATIONS[k].parameters).map((n) => [n, 1]))])),
    enabled: new Map(keys.map((k) => [k, "simulation"])),
  };
  const p2: P2ApprovalId[] = ["SW-P2-01", "SW-P2-02", "SW-P2-03", "SW-P2-04", "SW-P2-05", "SW-P2-07", "SW-P2-09", "SW-P2-10"];
  return {
    foundations,
    package2Context: () => ({ scientific: TEST_ONLY_CONTEXT, foundations, approvals: new Set(p2) }),
    package3Context: () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_ALL_APPROVALS) }),
    package4Context: () => ({ scientific: TEST_ONLY_CONTEXT, foundations, approvals: new Set(P4_ALL_APPROVALS) }),
    stage3Context: () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(S3_ALL_APPROVALS) }),
  };
}

/** Stored and read like jsonb: a copy, never the same object. */
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
/** The "database" of one request: plain variables, gone with the answer. */
function memoryStore(health: HealthStatus) {
  const store = { now: "", state: null as SavedPekiState | null, activities: [] as Activity[], links: [] as string[], preview: null as PreviewRow | null };
  const { foundations, ...contexts } = syntheticContexts();
  const deps: ScientificServerDeps = {
    ...contexts,
    now: () => store.now,
    newPlanId: () => "00000000-0000-4000-8000-000000000000",
    readAccess: async () => ({ mode: "pilot", granted: true, optedIn: true }),
    readState: async () => copy(store.state),
    readBasis: async (since) => ({ fingerprint: String(store.activities.length), activities: store.activities.filter((a) => a.date >= since) }),
    readLinkedWorkoutIds: async () => [...store.links],
    readHealth: async () => health,
    recordHealth: async () => health,
    confirmHealth: async () => ({ ok: false, code: "failed" }),
    storePreview: async (row) => { store.preview = copy(row); return "stored"; },
    commit: async (requestId): Promise<CommitResult> => {
      if (store.preview?.requestId !== requestId) return { ok: false, code: "not_found" };
      store.state = store.preview.nextState; store.preview = null;
      return { ok: true, state: store.state, replayed: false };
    },
  };
  return { store, deps, foundations };
}

const round = (v: number, digits = 0) => Math.round(v * 10 ** digits) / 10 ** digits;
const unitsOf = (plan: PekiPlan) => workoutsOf(plan).filter((w) => w.scientific && w.kind !== "race");
const minutesOf = (w: PlannedWorkout) => w.scientific!.durationSeconds / 60;
const isQuality = (w: PlannedWorkout) => (w.scientific!.qualityWorkSeconds ?? 0) > 0;
/** A long run with race-pace blocks (W21 "in long") is the long run of its week. */
const isLong = (w: PlannedWorkout) => w.kind === "long" || (w.scientific!.templateId === "W21" && w.scientific!.variant.endsWith("in-long"));
const at = (day: string, time: string) => `${day}T${time}:00.000Z`;

export async function simulateTraining({ profile, activities, health, now, scenario }: SimulationInput, act: Act): Promise<SimulationResult> {
  const today = pekiLocalDay(now)!, race = profile.eventDate, A = SIMULATION_ASSUMPTIONS;
  const start = pekiMondayOf(today), weeksTotal = Math.round((Date.parse(pekiMondayOf(race)) - Date.parse(start)) / 6048e5) + 1;
  // Before the first calculated week.
  if (weeksTotal > MAX_WEEKS) return { ok: false, error: "simulation_too_long", weeks: weeksTotal, maxWeeks: MAX_WEEKS };
  const { store, deps, foundations } = memoryStore(health);
  store.activities = [...activities];
  let request = 0;
  const go = async (at: string, kind: string, extra: Record<string, unknown> = {}) => {
    store.now = at;
    const base = { clientEngine: SCIENTIFIC_ENGINE_VERSION, requestId: "simulation-" + ++request };
    const preview = await act({ action: "preview", kind, ...base, ...extra }, deps);
    if (preview.body.status !== "preview") return { ok: false, body: preview.body };
    const confirmed = await act({ action: "confirm", ...base }, deps);
    return { ok: confirmed.status === 200, body: confirmed.status === 200 ? preview.body : confirmed.body };
  };
  if (!(await go(now, "create", { profile })).ok) return { ok: false, error: "simulation_unavailable" };
  const pauseAt = Math.min(A.break.afterWeeks, weeksTotal - A.break.weeks - A.break.minWeeksAfter);
  if (scenario === "break" && pauseAt < 1) return { ok: false, error: "simulation_too_short" };
  const plan = () => store.state!.plan, sci = () => plan().scientific!;
  const pace = sci().basis.easyPaceSecondsPerKm, km = (minutes: number) => round(minutes * 60 / pace!, 1);
  // A run without a distance is no evidence for the engine: without the runner's own easy pace there is nothing to simulate.
  if (!pace) return { ok: false, error: "simulation_unavailable" };
  const goal = (day: string, at: string): SimulationGoal => {
    const view = { ...plan(), scientific: { ...sci(), today: day } };
    const c = goalCapacity(view, foundations, undefined, loadState(plan(), store.activities, day));
    const g = currentGoalCheck(plan(), store.activities, at, foundations);
    return {
      capacity: c?.status === "enabled" ? c.state : null, ...(c?.status === "enabled" ? { weeklyMinutes: c.weeklyMinutes, planLongRunMinutes: c.planLongRunMinutes } : {}),
      time: g ? { category: g.category, ...(g.estimateMinutes === undefined ? {} : { estimateMinutes: g.estimateMinutes }), ...(g.goalDeviation === undefined ? {} : { goalDeviation: g.goalDeviation }), ...(g.reason ? { reason: g.reason } : {}) } : null,
    };
  };
  const goalStart = goal(today, now), taperFrom = sci().phases.find((p) => p.phase === "taper")?.from ?? race;
  let goalEnd = goalStart, counter = 0;
  const weeks: SimulationWeek[] = [];
  /** The next (at most three) loading weeks of the plan; undefined when only the taper is left. */
  const doseOf = (from: string): Dose | undefined => {
    const all = unitsOf(plan()).filter((u) => u.date >= from && pekiAddDays(pekiMondayOf(u.date), 6) < taperFrom), byWeek = new Map<string, PlannedWorkout[]>();
    for (const u of all) { const m = pekiMondayOf(u.date); byWeek.set(m, [...(byWeek.get(m) ?? []), u]); }
    const loading = [...byWeek].filter(([m]) => !plan().weeks.find((w) => pekiMondayOf(w.startsOn) === m)?.scientific?.deload).slice(0, 3).map(([, us]) => us);
    if (!loading.length) return undefined;
    const max = (f: (us: PlannedWorkout[]) => number) => round(Math.max(0, ...loading.map(f)));
    return { week: max((us) => us.reduce((s, u) => s + minutesOf(u), 0)), long: max((us) => Math.max(0, ...us.filter(isLong).map(minutesOf))), runs: max((us) => us.length) };
  };
  for (let w = 0, monday = start; monday <= race; w += 1, monday = pekiAddDays(monday, 7)) {
    const units = unitsOf(plan()).filter((u) => pekiMondayOf(u.date) === monday), planWeek = plan().weeks.find((x) => pekiMondayOf(x.startsOn) === monday);
    const paused = scenario === "break" && w >= pauseAt && w < pauseAt + A.break.weeks;
    const minutes = units.reduce((s, u) => s + minutesOf(u), 0), long = Math.max(0, ...units.filter(isLong).map(minutesOf));
    const stored = sci().package4?.pacing, pacing = stored && stored.validUntil >= monday ? stored : null;
    const row: SimulationWeek = {
      from: monday, phase: planWeek?.phase ?? "race", deload: Boolean(planWeek?.scientific?.deload), taper: pekiAddDays(monday, 6) >= taperFrom, paused,
      sessions: units.length, minutes: round(minutes), longMinutes: round(long), doneSessions: 0, doneMinutes: 0, doneLongMinutes: 0, km: km(minutes), longKm: km(long),
      quality: units.filter(isQuality).map((u) => ({ template: u.scientific!.templateId, variant: u.scientific!.variant, minutes: round(u.scientific!.qualityWorkSeconds! / 60, 1) })),
      zones: pacing?.zones ?? null, racePace: pacing?.race?.band ?? null, capacity: null, steps: [], held: [],
    };
    weeks.push(row);
    let done = 0, doneLong = 0;
    for (const u of units) {
      if (u.date < today || u.date >= race || paused) continue;
      const n = counter++, R = A.realistic, slot = n % R.cycle;
      if (scenario === "realistic" && slot === R.missed) continue;
      const ran = minutesOf(u) * (scenario !== "realistic" ? 1 : slot === R.shortened ? R.share : R.variation[n % R.variation.length]);
      const id = "simulated-" + u.id;
      store.activities.push({ id, type: "Running", date: at(u.date, "05:00"), duration: round(ran, 1), xp: 0, source: "screenshot", validationStatus: "user_confirmed", distance: round(ran * 60 / pace, 2) });
      store.links.push(u.id);
      Object.assign(u, { status: "completed", linkedActivityId: id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(u.date, "08:00") } });
      done += ran; row.doneSessions += 1; if (isLong(u)) doneLong = Math.max(doneLong, ran);
    }
    row.doneMinutes = round(done); row.doneLongMinutes = round(doneLong);
    // The check of the following Monday, in the order of the app: basis, paces, progression, plan check.
    const day = pekiAddDays(monday, 7), check = at(day, "07:00");
    if (day >= race) { row.capacity = weeks.at(-2)?.capacity ?? goalStart.capacity; break; }
    // Nobody opens a plan check on holiday: the first one is on the Monday of the return.
    if (paused && w < pauseAt + A.break.weeks - 1) { row.capacity = goalEnd.capacity; continue; }
    const readiness = { recovery: "fresh", complaints: "none" };
    const reason = scenario === "break" && w >= pauseAt && w <= pauseAt + A.break.weeks + 1 ? { breakReason: "everyday" } : {};
    const codes = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    const step = async (kind: string, as: SimulationStep["kind"], extra: Record<string, unknown> = {}) => {
      const from = doseOf(pekiAddDays(day, 7)), result = await go(check, kind, { readiness, ...extra });
      // A change the server itself refused is never hidden.
      if (result.body.error) row.held.push(`SERVER_REFUSED:${kind}:${String(result.body.violation ?? result.body.error)}`);
      return { ...result, from, to: result.ok ? doseOf(pekiAddDays(day, 7)) : from, as };
    };
    const note = (s: Awaited<ReturnType<typeof step>>, decision: string, reasons: string[] = []) => row.steps.push({ kind: s.as, decision, ...(s.from && s.to ? { from: s.from, to: s.to } : {}), reasons });
    const details = (body: Record<string, unknown>, key: string) => (body[key] ?? {}) as { decision?: string; reasons?: unknown; details?: { decision?: string; recommendation?: string; reasons?: unknown } };
    const basis = await step("basis_review", "basis", reason);
    if (basis.ok) { const d = details(basis.body, "package2"); note(basis, d.details?.decision ?? "changed", codes(d.details?.reasons)); }
    const paces = await step("pace_update", "pace");
    if (paces.ok) { const d = details(paces.body, "package4"); note(paces, d.decision ?? "changed", codes(d.reasons)); }
    const growth = await step("progression", "progression");
    const decision = growth.ok ? details(growth.body, "package3").details?.decision ?? "changed" : "";
    if (growth.ok) note(growth, decision, codes(details(growth.body, "package3").details?.reasons)); else row.held.push(...codes(growth.body.reasons));
    // One step at a time: right after a confirmed growth step the plan check waits a week.
    if (!(growth.ok && (decision.startsWith("develop") || decision === "change_frequency"))) {
      const revision = await step("revision", "check", reason);
      const proposals = Array.isArray(revision.body.proposals) ? revision.body.proposals as Array<{ action?: string; reason?: string; requiresConfirmation?: boolean }> : [];
      if (revision.ok) note(revision, "plan_check", proposals.filter((p) => p.requiresConfirmation).map((p) => `${p.action}:${p.reason}`));
    }
    row.load = round(loadState(plan(), store.activities, day).weeklyMinutes ?? 0);
    const g = goal(day, check);
    // Before the taper only: afterwards no regular long run is planned any more and the check has nothing to look at.
    if (unitsOf(plan()).some((u) => u.kind === "long" && u.status === "planned" && u.date >= day && u.date < taperFrom)) goalEnd = g;
    row.capacity = goalEnd.capacity;
  }
  const regular = weeks.filter((x) => !x.taper && !x.deload), full = regular.filter((x) => x.from >= today), first = full[0] ?? regular[0] ?? weeks[0];
  // The first regular long run on its own: the first full week can be one without a long run.
  const longs = weeks.filter((x) => x.longMinutes > 0), firstLong = longs.find((x) => regular.includes(x)) ?? longs[0];
  const growthSteps = weeks.flatMap((x) => x.steps).filter((s) => s.kind === "progression");
  const { planId: _planId, ...shown } = plan();
  return {
    ok: true, scenario, weeks, easyPaceSecondsPerKm: round(pace),
    ...(scenario === "break" ? { pause: { from: pekiAddDays(start, 7 * pauseAt), to: pekiAddDays(start, 7 * (pauseAt + A.break.weeks) - 1) } } : {}),
    // Display copy: as planned in each week, without the invented runs and answers.
    plan: { ...shown, adjustments: [], weeks: shown.weeks.map((x) => ({ ...x, workouts: x.workouts.map(({ linkedActivityId: _l, feedback: _f, ...rest }) => ({ ...rest, status: "planned" as const })) })) } as PekiPlan,
    summary: {
      firstWeekMinutes: first.minutes, highestWeekMinutes: Math.max(...weeks.map((x) => x.minutes)),
      firstLongMinutes: firstLong?.longMinutes ?? null, longestLongMinutes: longs.length ? Math.max(...longs.map((x) => x.longMinutes)) : null,
      progressionSteps: growthSteps.filter((s) => s.decision.startsWith("develop") || (s.decision === "change_frequency" && (s.to?.runs ?? 0) > (s.from?.runs ?? 0))).length,
      reductions: growthSteps.filter((s) => s.decision === "reduce").length,
      qualitySessions: weeks.reduce((s, x) => s + x.quality.length, 0), sessions: weeks.reduce((s, x) => s + x.sessions, 0), doneSessions: weeks.reduce((s, x) => s + x.doneSessions, 0),
      goalStart, goalEnd,
    },
  };
}
