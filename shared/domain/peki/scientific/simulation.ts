import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiProfile, PlannedWorkout } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "./config.ts";
import type { HealthStatus } from "./health.ts";
import { loadState } from "./loadState.ts";
import { S4_ALL_APPROVALS, type Ability, type GoalView } from "./development.ts";
import { workoutsOf } from "./revision.ts";
import type { CommitResult, PreviewRow, ScientificServerDeps, ServerResponse } from "./server.ts";
import type { PaceTable, TrainingPacing } from "./trainingPace.ts";

/**
 * Hypothetical course of a whole preparation for a preview-only account ("what would the complete engine do if I trained
 * like this?"), planned with the development plan of stage 4 (development.ts). Nothing here decides anything about training: the same server core as always (`act` = handleScientificAction,
 * preview → confirm) runs week by week against a store that lives in the memory of one request.
 *
 * Separation from real training:
 *  - The input is plain data. No client, no real `ScientificServerDeps`, no request id gets in, so nothing can be stored.
 *  - The synthetic `test_only` approvals are private to this module and only ever attached to the memory store below.
 *  - The returned plan has no plan id, no adjustments, no links and no feedback, and is marked as a simulation.
 *  - Saved health entries are passed on unchanged: a real stop or hold also stops the simulated growth.
 *
 * Opened here is only the draft of stage 4. The approvals of the packages 2–4 and of stage 3 stay closed: a development plan
 * has its own weekly review and does not use them.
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

export type SimulationStep = { kind: "development" | "check"; decision: string; reasons: string[] };
export type SimulationWeek = {
  from: string; phase: string; deload: boolean; taper: boolean; paused: boolean;
  /** As planned at the start of this week. Kilometres are estimated per segment (trainingPace.ts). */
  sessions: number; minutes: number; longMinutes: number; km: number; longKm: number; qualityMinutes: number;
  /** Assumed to be run. Never more than what the scenario really "ran". */
  doneSessions: number; doneMinutes: number; doneLongMinutes: number; doneKm: number;
  /** Quality units of the week (template and minutes of quality work). */
  quality: Array<{ template: string; variant: string; minutes: number }>;
  /** Evidenced weekly load after this week and what the review on the following Monday did. */
  load?: number; steps: SimulationStep[];
  /** Pace ranges the week was planned with. */
  paces?: PaceTable;
  /** Why the plan was not changed on the following Monday (codes of the engine). */
  held: string[];
};
export type SimulationSummary = {
  firstWeekMinutes: number; highestWeekMinutes: number; firstLongMinutes: number | null; longestLongMinutes: number | null;
  highestWeekKm: number; longestLongKm: number | null; totalMinutes: number; totalKm: number; doneMinutes: number; doneKm: number;
  /** Weekly reviews that changed the plan, and those that lowered it. */
  adjustments: number; reductions: number; qualitySessions: number; sessions: number; doneSessions: number;
  goalStart: GoalView; goalEnd: GoalView; ability: Ability; pacing: Pick<TrainingPacing, "source" | "confidence" | "testSuggested" | "race" | "reference">;
};
export type SimulationResult =
  | { ok: true; scenario: SimulationScenario; plan: PekiPlan; weeks: SimulationWeek[]; summary: SimulationSummary; pause?: { from: string; to: string } }
  | { ok: false; error: "simulation_unavailable" | "simulation_too_short" } | { ok: false; error: "simulation_too_long"; weeks: number; maxWeeks: number };
/** `activities`: the runs of the last twelve months (the plan basis itself only looks at the last weeks). */
export type SimulationInput = { profile: PekiProfile; activities: readonly Activity[]; health: HealthStatus; now: string; scenario: SimulationScenario };
type Act = (body: unknown, deps: ScientificServerDeps) => Promise<ServerResponse>;

/** Synthetic approval of stage 4. Private: no other module can import it. */
const syntheticContext = (): Pick<ScientificServerDeps, "developmentContext"> => ({ developmentContext: () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(S4_ALL_APPROVALS) }) });

/** Stored and read like jsonb: a copy, never the same object. */
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
/** The "database" of one request: plain variables, gone with the answer. */
function memoryStore(health: HealthStatus) {
  const store = { now: "", state: null as SavedPekiState | null, activities: [] as Activity[], links: [] as string[], preview: null as PreviewRow | null };
  const deps: ScientificServerDeps = {
    ...syntheticContext(),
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
  return { store, deps };
}

const round = (v: number, digits = 0) => Math.round(v * 10 ** digits) / 10 ** digits;
const unitsOf = (plan: PekiPlan) => workoutsOf(plan).filter((w) => w.scientific && w.kind !== "race");
const minutesOf = (w: PlannedWorkout) => w.scientific!.durationSeconds / 60;
const isQuality = (w: PlannedWorkout) => (w.scientific!.qualityWorkSeconds ?? 0) > 0;
const isLong = (w: PlannedWorkout) => w.kind === "long";
const at = (day: string, time: string) => `${day}T${time}:00.000Z`;

export async function simulateTraining({ profile, activities, health, now, scenario }: SimulationInput, act: Act): Promise<SimulationResult> {
  const today = pekiLocalDay(now)!, race = profile.eventDate, A = SIMULATION_ASSUMPTIONS;
  const start = pekiMondayOf(today), weeksTotal = Math.round((Date.parse(pekiMondayOf(race)) - Date.parse(start)) / 6048e5) + 1;
  // Before the first calculated week.
  if (weeksTotal > MAX_WEEKS) return { ok: false, error: "simulation_too_long", weeks: weeksTotal, maxWeeks: MAX_WEEKS };
  const { store, deps } = memoryStore(health);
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
  const goalStart = sci().development!.goal, taperFrom = sci().phases.find((p) => p.phase === "taper")?.from ?? race, km = (us: PlannedWorkout[]) => round(us.reduce((s, u) => s + u.distanceKm, 0), 1);
  let counter = 0;
  const weeks: SimulationWeek[] = [];
  for (let w = 0, monday = start; monday <= race; w += 1, monday = pekiAddDays(monday, 7)) {
    const units = unitsOf(plan()).filter((u) => pekiMondayOf(u.date) === monday), planWeek = plan().weeks.find((x) => pekiMondayOf(x.startsOn) === monday);
    const paused = scenario === "break" && w >= pauseAt && w < pauseAt + A.break.weeks;
    const minutes = units.reduce((s, u) => s + minutesOf(u), 0), long = Math.max(0, ...units.filter(isLong).map(minutesOf));
    const row: SimulationWeek = {
      from: monday, phase: planWeek?.phase ?? "race", deload: Boolean(planWeek?.scientific?.deload), taper: pekiAddDays(monday, 6) >= taperFrom, paused,
      sessions: units.length, minutes: round(minutes), longMinutes: round(long), doneSessions: 0, doneMinutes: 0, doneLongMinutes: 0, doneKm: 0, km: km(units), longKm: km(units.filter(isLong)),
      qualityMinutes: round(units.reduce((s, u) => s + u.scientific!.qualityWorkSeconds, 0) / 60, 1),
      quality: units.filter(isQuality).map((u) => ({ template: u.scientific!.templateId, variant: u.scientific!.variant, minutes: round(u.scientific!.qualityWorkSeconds! / 60, 1) })),
      steps: [], held: [], paces: { zones: sci().development!.pacing.zones, race: sci().development!.pacing.race.band },
    };
    weeks.push(row);
    let done = 0, doneLong = 0;
    for (const u of units) {
      if (u.date < today || u.date >= race || paused) continue;
      const n = counter++, R = A.realistic, slot = n % R.cycle;
      if (scenario === "realistic" && slot === R.missed) continue;
      const share = (scenario !== "realistic" ? 1 : slot === R.shortened ? R.share : R.variation[n % R.variation.length]), ran = minutesOf(u) * share;
      const id = "simulated-" + u.id;
      store.activities.push({ id, type: "Running", date: at(u.date, "05:00"), duration: round(ran, 1), xp: 0, source: "screenshot", validationStatus: "user_confirmed", distance: round(u.distanceKm * share, 2) });
      store.links.push(u.id);
      Object.assign(u, { status: "completed", linkedActivityId: id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(u.date, "08:00") } });
      done += ran; row.doneSessions += 1; row.doneKm = round(row.doneKm + u.distanceKm * share, 1); if (isLong(u)) doneLong = Math.max(doneLong, ran);
    }
    row.doneMinutes = round(done); row.doneLongMinutes = round(doneLong);
    // The review of the following Monday, in the order of the app: development plan, then the plan check (safety).
    const day = pekiAddDays(monday, 7), check = at(day, "07:00");
    if (day >= race) break;
    // Nobody opens a plan check on holiday: the first one is on the Monday of the return.
    if (paused && w < pauseAt + A.break.weeks - 1) continue;
    const readiness = { recovery: "fresh", complaints: "none" };
    const reason = scenario === "break" && w >= pauseAt && w <= pauseAt + A.break.weeks + 1 ? { breakReason: "everyday" } : {};
    const codes = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    const step = async (kind: string) => {
      const result = await go(check, kind, { readiness, ...reason });
      // A change the server itself refused is never hidden.
      if (result.body.error) row.held.push(`SERVER_REFUSED:${kind}:${String(result.body.violation ?? result.body.error)}`);
      return result;
    };
    const review = await step("development"), found = (review.body.development ?? {}) as { decision?: { kind?: string; reasons?: unknown } };
    if (review.ok) row.steps.push({ kind: "development", decision: found.decision?.kind ?? "continue", reasons: codes(found.decision?.reasons) }); else row.held.push(...codes(review.body.reasons));
    const revision = await step("revision");
    const proposals = Array.isArray(revision.body.proposals) ? revision.body.proposals as Array<{ action?: string; reason?: string; requiresConfirmation?: boolean }> : [];
    if (revision.ok) row.steps.push({ kind: "check", decision: "plan_check", reasons: proposals.filter((p) => p.requiresConfirmation).map((p) => `${p.action}:${p.reason}`) });
    row.load = round(loadState(plan(), store.activities, day).weeklyMinutes ?? 0);
  }
  // Weeks of the break were planned but never run: they count in no total, peak or longest run.
  const run = weeks.filter((x) => !x.paused), regular = run.filter((x) => !x.taper && !x.deload), full = regular.filter((x) => x.from >= today), first = full[0] ?? regular[0] ?? run[0] ?? weeks[0];
  // The first regular long run on its own: the first full week can be one without a long run.
  const longs = run.filter((x) => x.longMinutes > 0), firstLong = longs.find((x) => regular.includes(x)) ?? longs[0];
  const reviews = weeks.flatMap((x) => x.steps).filter((s) => s.kind === "development"), dev = sci().development!;
  const { planId: _planId, ...shown } = plan();
  return {
    ok: true, scenario, weeks,
    ...(scenario === "break" ? { pause: { from: pekiAddDays(start, 7 * pauseAt), to: pekiAddDays(start, 7 * (pauseAt + A.break.weeks) - 1) } } : {}),
    // Display copy: as planned in each week, without the invented runs and answers.
    plan: { ...shown, adjustments: [], weeks: shown.weeks.map((x) => ({ ...x, workouts: x.workouts.map(({ linkedActivityId: _l, feedback: _f, ...rest }) => ({ ...rest, status: "planned" as const })) })) } as PekiPlan,
    summary: {
      firstWeekMinutes: first.minutes, highestWeekMinutes: Math.max(0, ...run.map((x) => x.minutes)),
      firstLongMinutes: firstLong?.longMinutes ?? null, longestLongMinutes: longs.length ? Math.max(...longs.map((x) => x.longMinutes)) : null,
      highestWeekKm: Math.max(0, ...run.map((x) => x.km)), longestLongKm: longs.length ? Math.max(...longs.map((x) => x.longKm)) : null,
      totalMinutes: run.reduce((s, x) => s + x.minutes, 0), totalKm: round(run.reduce((s, x) => s + x.km, 0), 1),
      doneMinutes: run.reduce((s, x) => s + x.doneMinutes, 0), doneKm: round(run.reduce((s, x) => s + x.doneKm, 0), 1),
      adjustments: reviews.length, reductions: reviews.filter((s) => s.decision === "reduce" || s.decision === "rebuild").length,
      qualitySessions: run.reduce((s, x) => s + x.quality.length, 0), sessions: weeks.reduce((s, x) => s + x.sessions, 0), doneSessions: weeks.reduce((s, x) => s + x.doneSessions, 0),
      goalStart, goalEnd: dev.goal, ability: dev.ability, pacing: { source: dev.pacing.source, confidence: dev.pacing.confidence, testSuggested: dev.pacing.testSuggested, race: dev.pacing.race, ...(dev.pacing.reference ? { reference: dev.pacing.reference } : {}) },
    },
  };
}
