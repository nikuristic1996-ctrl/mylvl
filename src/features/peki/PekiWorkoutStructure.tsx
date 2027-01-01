import type { PlannedWorkout } from "../../../shared/domain/peki/pekiEngine.ts";
import type { Activity } from "../../../shared/domain/activity/activity.ts";
import { formatShortDuration, t, tFormat } from "../../i18n/i18n";
import { tt, type TrainingTextKey } from "../../i18n/pekiTrainingCopy";
import { formatKm } from "./pekiDisplay";
import { estimatedKm, paceBandText, rpeText, sectionDuration } from "./scientificDisplay";
import { linkedRun } from "./weekOverview";
import { blockHeight, blockWidth, type BlockRole, type StructureBlock, type StructureGroup, type WorkoutStructure } from "./workoutStructure";
import "./pekiTraining.css";

const roleKey: Record<BlockRole, TrainingTextKey> = { warmup: "warmup", work: "roleWork", recover: "roleRecover", easy: "roleEasy", cooldown: "cooldown", walk: "roleWalk", walkRun: "roleWalkRun", race: "roleRace" };
const zoneText: Record<NonNullable<StructureBlock["zone"]>, TrainingTextKey> = {
  walk: "walk", easy: "workEasy", moderate: "workModerate", threshold: "workThreshold", fastAerobic: "workFastAerobic", racePace: "workRacePace", strides: "workStrides", none: "pause", race: "race", controlled: "workControlled",
};
const meters = (value: number) => tFormat("{meters} m", { meters: value });
const range = (min: number, max?: number) => max && max > min ? `${Math.round(min)}–${formatShortDuration(max)}` : formatShortDuration(min);

/** Length of one block in the dimension the runner follows. */
function amount(b: StructureBlock): string {
  if (b.meters) return meters(b.meters);
  if (b.km !== undefined) return formatKm(b.km);
  return b.maxSeconds ? range((b.seconds ?? 0) / 60, b.maxSeconds / 60) : sectionDuration(b.seconds ?? 0);
}
const workName = (b: StructureBlock, type: WorkoutStructure["type"]) => tt(type === "tempo" && b.zone === "threshold" ? "workTempo" : zoneText[b.zone ?? "easy"]);

/** "5 × 400 m schnell, kontrolliert", "Einlaufen", "Locker laufen" – the length of a single block stands at the end of the line. */
function groupTitle(g: StructureGroup, type: WorkoutStructure["type"]): { title: string; length: string } {
  const b = g.block;
  if (b.role === "work") {
    if (g.varied) return { title: tt("sections", { count: g.count }) + " " + workName(b, type), length: g.varied.map(amount).join(" · ") };
    if (g.count > 1) return { title: `${g.count} × ${amount(b)} ${workName(b, type)}`, length: "" };
    const name = workName(b, type);
    return { title: name[0].toLocaleUpperCase() + name.slice(1), length: amount(b) };
  }
  const title = b.role === "easy" ? tt(b.km !== undefined ? "wholeRun" : type === "recovery" ? "recoveryRun" : "easyRun") : tt(roleKey[b.role]);
  return { title, length: amount(b) };
}
function groupDetails(g: StructureGroup): string[] {
  const b = g.block;
  return [b.pace ? paceBandText(b.pace) : "", b.rpe ? rpeText(b.rpe) : "", b.estimatedTime && b.seconds && !g.varied ? tt("each", { time: sectionDuration(b.seconds) }) : ""].filter(Boolean);
}
function recoverText({ block, count }: NonNullable<StructureGroup["recover"]>): string {
  const length = amount(block) + (block.meters && block.seconds ? ` (≈ ${sectionDuration(block.seconds)})` : "");
  return [tt(block.role === "walk" ? "pauseWalk" : "pauseRun", { count, amount: length }), block.rpe ? rpeText(block.rpe) : ""].filter(Boolean).join(" · ");
}

/** Reusable graphic of a session: one bar per section on one basis (time or distance). Colour, height and the list name each section. */
export function WorkoutStructureChart({ structure }: { structure: WorkoutStructure }) {
  const { blocks, basis, groups, type } = structure;
  if (!blocks.length) return null;
  const total = blocks.reduce((sum, b) => sum + blockWidth(b, basis), 0);
  const label = tt("chart") + ": " + groups.map((g) => { const x = groupTitle(g, type); return [x.title, x.length, g.recover ? recoverText(g.recover) : ""].filter(Boolean).join(", "); }).join("; ");
  const roles = [...new Set(blocks.map((b) => b.role))];
  const end = basis === "distance" ? formatKm(total) : (structure.duration?.estimated ? "≈ " : "") + (structure.source === "text" ? range(structure.duration!.minutes, structure.duration!.maxMinutes) : formatShortDuration(total / 60));
  return <figure className="peki-structure-chart" data-testid="peki-structure-chart" data-basis={basis}>
    <div className={"peki-structure-bars" + (blocks.length > 16 ? " is-dense" : "")} role="img" aria-label={label}>{blocks.map((b, index) =>
      <span key={index} className={"peki-structure-block is-" + b.role} data-role={b.role} style={{ flexGrow: total ? blockWidth(b, basis) / total : 1, height: blockHeight(b) + "%" }} />)}</div>
    <div className="peki-structure-axis" aria-hidden="true"><span>0</span><span>{end}</span></div>
    <figcaption>
      <ul className="peki-structure-legend">{roles.map((role) => <li key={role}><i className={"peki-structure-swatch is-" + role} aria-hidden="true" />{tt(roleKey[role])}</li>)}</ul>
      {blocks.length > 1 ? <small>{tt(basis === "distance" ? "basisDistance" : structure.timeEstimated ? "basisTimeEstimated" : "basisTime")} · {tt("height")}</small> : null}
    </figcaption>
  </figure>;
}

function Kind({ estimated }: { estimated: boolean }) {
  return <span className={"peki-value-kind " + (estimated ? "is-estimate" : "is-target")}>{tt(estimated ? "estimate" : "target")}</span>;
}

/** Instruction of the planned session. It names only what the session contains; the pace line depends on the ranges really shown. */
export function workoutInstruction(structure: WorkoutStructure, paceShown: boolean): string[] {
  const { type } = structure;
  const text = tt(type === "race" ? "raceDay" : type);
  if (type === "rest" || type === "race") return [text];
  const pace = type === "walkRun" || type === "recovery" ? "" : tt(structure.hasPace || paceShown ? type === "fartlek" ? "paceFeel" : "paceBands" : "paceNone");
  const guide = structure.guide === "repetitions" ? t("Plan figures primary distance") : structure.guide === "distance" ? tt("guideTotalDistance")
    : structure.guide === "time" ? structure.distance?.estimated ? t("Plan figures primary time") : tt("guideTimeOnly") : "";
  return [text, pace, guide].filter(Boolean);
}

/**
 * The whole description of one planned session: graphic, sections with repetitions and recoveries, totals with their kind
 * (target or estimate) and a short instruction. Used for saved plans and for previews. `original` is the stored text of a
 * session of the earlier engine; it stays visible because it is the actual instruction of that plan.
 */
export function PekiWorkoutStructure({ structure, original, paceShown = false }: { structure: WorkoutStructure; original?: string; paceShown?: boolean }) {
  const { groups, sections, duration, distance, type } = structure;
  return <div className="peki-structure" data-testid="peki-structure" data-type={type} data-source={structure.source}>
    <WorkoutStructureChart structure={structure} />
    {groups.length > 0 && <ol className="peki-structure-steps" data-testid="peki-workout-steps">{groups.map((g, index) => {
      const { title, length } = groupTitle(g, type), details = groupDetails(g);
      return <li key={index}><i className={"peki-structure-swatch is-" + g.block.role} aria-hidden="true" />
        <div><p><b>{title}</b>{length ? <span>{length}</span> : null}</p>
          {details.length > 0 && <small>{details.join(" · ")}</small>}
          {g.recover ? <small className="peki-structure-pause"><i className={"peki-structure-swatch is-" + g.recover.block.role} aria-hidden="true" />{recoverText(g.recover)}</small> : null}</div></li>; })}</ol>}
    {(duration || distance) && <dl className="peki-structure-totals" data-testid="peki-structure-totals">
      <div><dt>{tt("duration")}</dt><dd>{duration ? <><b>{(duration.estimated ? "≈ " : "") + range(duration.minutes, duration.maxMinutes)}</b> <Kind estimated={duration.estimated} /></> : <span className="cp-muted">{tt("noDuration")}</span>}</dd></div>
      <div><dt>{tt("distance")}</dt><dd>{distance ? <><b>{!distance.estimated ? formatKm(distance.km) : distance.maxKm ? tFormat("≈ {min}–{max} km", { min: distance.km.toFixed(1), max: distance.maxKm.toFixed(1) }) : estimatedKm(distance.km)}</b> <Kind estimated={distance.estimated} />{distance.rough ? <small> {tt("distanceRough")}</small> : null}</> : <span className="cp-muted">{tt("noDistance")}</span>}</dd></div>
      {sections.length > 1 && <div className="is-wide"><dt>{tt("composition")}</dt><dd data-testid="peki-structure-parts">{sections.map((x) => `${tt(x.section)} ${sectionDuration(x.seconds)}${x.km !== undefined ? ` (${estimatedKm(x.km)})` : ""}`).join(" + ")}</dd></div>}
    </dl>}
    <div className="peki-instruction" data-testid="peki-instruction"><b>{tt("howTo")}</b><p>{(structure.adapted ? [tt("adapted")] : []).concat(workoutInstruction(structure, paceShown)).join(" ")}</p></div>
    {original ? <p className="cp-muted"><b>{structure.adapted ? tt("originalStructure") + ":" : null}</b> {original}</p> : null}
  </div>;
}

/** What was really run: only the run linked to this session. Planned values are never repeated as a result. */
export function PekiActualRun({ workout, activities }: { workout: PlannedWorkout; activities: readonly Activity[] }) {
  if (workout.status !== "completed") return null;
  const run = linkedRun(workout, activities);
  return <p data-testid="peki-actual-run"><b>{tt("actual")}:</b> {run ? tt("actualRun", { figures: runFigures(run.minutes, run.km) }) : tt("actualNoRun")}</p>;
}
export const runFigures = (minutes: number, km: number | null) => [formatShortDuration(minutes), km ? formatKm(km) : ""].filter(Boolean).join(" · ");
