import type { PlannedWorkout } from "../../../shared/domain/peki/pekiEngine.ts";
import type { Activity } from "../../../shared/domain/activity/activity.ts";
import { kindOfZone, plannedWork, qualityResult, type PlannedWork, type QualityAnswer, type QualityNote } from "../../../shared/domain/peki/scientific/qualityEvidence.ts";
import { canonicalRuns } from "../../../shared/domain/peki/scientific/observation.ts";
import { pekiAddDays } from "../../../shared/domain/peki/pekiRunEligibility.ts";
import { formatDurationSeconds } from "./pekiDisplay";
import { t, tFormat, type TranslationKey } from "../../i18n/i18n";

/** Optional question after a quality session of a development plan (stage 4): what was really run. No answer is fine. */
const work = (w: PlannedWorkout, development: boolean): PlannedWork | null => { const p = development ? plannedWork(w) : null; return p && kindOfZone(p.zone) ? p : null; };
const sizeText = (plan: PlannedWork, each: number) => plan.meters ? `${each} m` : formatDurationSeconds(each) + " min";
const partsText = (plan: PlannedWork, reps: number, each: number) => !plan.uniform ? tFormat("Quality parts", { n: reps }) : plan.reps === 1 && reps === 1 ? sizeText(plan, each) : `${reps} × ${sizeText(plan, each)}`;
const paceKey: Record<"slower" | "planned" | "faster", TranslationKey> = { slower: "Quality pace slower", planned: "Quality pace planned", faster: "Quality pace faster" };
const noteKey: Partial<Record<QualityNote, TranslationKey>> = { IMPLAUSIBLE: "Quality note IMPLAUSIBLE", NO_RUN: "Quality note NO_RUN", CONFLICT: "Quality note CONFLICT", LONGER_REST: "Quality note LONGER_REST" };

/** The same numbers as planned are the answer "as planned". */
const tidy = (plan: PlannedWork, a: QualityAnswer): QualityAnswer => a.done !== "different" ? { done: a.done }
  : (a.reps ?? plan.reps) === plan.reps && (a.each ?? plan.meters ?? plan.seconds) === (plan.meters ?? plan.seconds) && (a.pace ?? "planned") === "planned" ? { done: "planned" } : a;
export const qualityAnswerOf = (workout: PlannedWorkout, development: boolean, answer: QualityAnswer | null): { quality?: QualityAnswer } => {
  const plan = work(workout, development);
  return plan && answer ? { quality: tidy(plan, answer) } : {};
};

function Stepper({ label, value, text, min, max, step, onChange, testId }: { label: string; value: number; text: string; min: number; max: number; step: number; onChange: (value: number) => void; testId: string }) {
  return <div className="peki-quality-step" role="group" aria-label={label} data-testid={testId}><span>{label}</span>
    <button type="button" aria-label={tFormat("Quality less", { what: label })} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>
    <output aria-live="polite">{text}</output>
    <button type="button" aria-label={tFormat("Quality more", { what: label })} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>+</button></div>;
}
export function PekiQualityQuestion({ workout, development, value, onChange }: { workout: PlannedWorkout; development: boolean; value: QualityAnswer | null; onChange: (value: QualityAnswer | null) => void }) {
  const plan = work(workout, development);
  if (!plan) return null;
  const size = plan.meters ?? plan.seconds, reps = value?.reps ?? plan.reps, each = value?.each ?? size, pace = value?.pace, step = plan.meters ? 100 : plan.seconds < 300 ? 30 : 60;
  const set = (next: Partial<QualityAnswer>) => onChange({ done: "different", reps, ...(pace ? { pace } : {}), ...(plan.uniform ? { each } : {}), ...next });
  return <><fieldset className="peki-chips" data-testid="peki-feedback-quality"><legend>{tFormat("Quality question", { plan: partsText(plan, plan.reps, size) })}</legend>
    {([["planned", "Quality as planned"], ["different", "Quality different"], ["none", "Quality none"]] as Array<[QualityAnswer["done"], TranslationKey]>).map(([done, key]) => <button type="button" key={done} aria-pressed={value?.done === done} className={value?.done === done ? "is-on" : ""}
      onClick={() => value?.done === done ? onChange(null) : done === "different" ? set({}) : onChange({ done })}>{t(key)}</button>)}
    <small className="peki-muted">{t("Quality optional")}</small></fieldset>
    {value?.done === "different" ? <div className="peki-quality" data-testid="peki-quality-details">
      {plan.reps > 1 || plan.uniform ? <Stepper label={t(plan.uniform ? "Quality reps" : "Quality sections")} value={reps} text={String(reps)} min={1} max={plan.uniform ? 40 : plan.reps} step={1} onChange={(n) => set({ reps: n })} testId="peki-quality-reps" /> : null}
      {plan.uniform ? <Stepper label={t("Quality length")} value={each} text={sizeText(plan, each)} min={step} max={plan.meters ? 10_000 : 5400} step={step} onChange={(n) => set({ each: n })} testId="peki-quality-each" /> : null}
      <fieldset className="peki-chips" data-testid="peki-quality-pace"><legend>{t("Quality pace")}</legend>{(["slower", "planned", "faster"] as const).map((p) => <button type="button" key={p} aria-pressed={pace === p} className={pace === p ? "is-on" : ""} onClick={() => set({ pace: pace === p ? undefined : p })}>{t(paceKey[p])}</button>)}</fieldset>
    </div> : null}</>;
}

/** What was recognised in a completed quality session and where it comes from; nothing is claimed without an answer. */
export function PekiQualityRecognised({ workout, development, activities }: { workout: PlannedWorkout; development: boolean; activities: Activity[] }) {
  const plan = work(workout, development);
  if (!plan || workout.status !== "completed") return null;
  const run = workout.linkedActivityId ? canonicalRuns(activities, pekiAddDays(workout.date, -1), pekiAddDays(workout.date, 1)).byId.get(workout.linkedActivityId) : undefined, result = qualityResult({ unit: workout, ...(run ? { run } : {}) });
  if (!result) return null;
  const answer = workout.feedback?.quality, notes = result.notes.flatMap((n) => noteKey[n] ? [t(noteKey[n]!)] : []);
  const text = !answer ? t("Quality unknown") : answer.done === "planned" ? t("Quality as planned") : answer.done === "none" ? t("Quality none")
    : tFormat("Quality done", { done: partsText(plan, answer.reps ?? plan.reps, answer.each ?? plan.meters ?? plan.seconds), plan: partsText(plan, plan.reps, plan.meters ?? plan.seconds) }) + (answer.pace && answer.pace !== "planned" ? ", " + t(paceKey[answer.pace]) : "");
  return <p data-testid="peki-quality-recognised"><b>{t("Quality recognised")}:</b> {text}{answer ? " · " + t("Quality source own") : ""}{notes.length ? ". " + notes.join(" ") : ""}</p>;
}
