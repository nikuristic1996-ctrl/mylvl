import type { PekiPaceRecommendations } from "../../../shared/domain/peki/pekiPace.ts";
import type { ObservedPaceResult } from "../../../shared/domain/peki/pekiObservedPace.ts";
import { CpInfo } from "../../components/cp/ui";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "../../i18n/i18n";
import { formatPaceSeconds, paceRequirements, type PaceRequirement } from "./pekiDisplay";

type Props = { result: PekiPaceRecommendations; observed?: ObservedPaceResult | null };
const observedReasonLabels: Record<ObservedPaceResult["reason"], string> = {
  ready: "Observed in your easy runs",
  too_few_runs: "Too few suitable easy runs for an observed range",
  too_few_weeks: "Easy runs must cover at least 3 weeks",
  no_recent_run: "No suitable run in the last 21 days",
  recovery_signal: "Recent pain or high fatigue was reported",
};
export const zoneLabels: Record<string, string> = {
  recovery: "Training zone recovery", easy: "Training zone easy", long: "Training zone long", steady: "Training zone steady",
  tempo: "Training zone tempo", interval: "Training zone intervals", race: "Training zone race",
};
const reasonLabels: Record<string, string> = {
  missing_performance: "Race or test result missing",
  missing_performance_date: "Performance date required",
  old_performance: "Performance result is too old",
  invalid_performance: "Performance result is invalid or implausible",
  insufficient_recent_history: "Recent running history is insufficient",
  conflicting_load: "Recorded and reported training volume conflict",
  recent_recovery_signal: "Recent pain or high fatigue was reported",
  ready: "Estimated pace guidance",
};
export const paceWarningLabels: Record<string, string> = {
  "vdot-is-a-model-score-not-measured-vo2max": "Estimated VDOT model score; not measured VO₂max.",
  "pace-bands-are-estimates-use-effort-and-conditions": "Pace bands are estimates; effort and conditions still matter.",
  "other-sport-load-is-not-converted-to-running-load": "Other sport load is not converted to running load.",
  "goal-is-faster-than-current-same-distance-performance": "Goal is faster than current performance.",
  "goal-distance-not-matched-to-performance-anchor": "Goal distance does not match the performance result.",
  "race-or-test-result-missing": "Race or test result missing",
  "performance-date-required": "Performance date required",
  "performance-result-is-stale": "Performance result is too old",
  "performance-date-is-in-future": "Performance result is invalid or implausible",
  "performance-distance-time-outside-supported-range": "Performance result is invalid or implausible",
  "need-four-confirmed-runs-across-three-weeks-and-a-recent-run": "Recent running history is insufficient",
  "profile-and-recent-running-volume-conflict": "Recorded and reported training volume conflict",
  "recent-pain-or-high-fatigue-feedback": "Recent pain or high fatigue was reported",
  "performance-model-outside-supported-range": "Performance result is invalid or implausible",
};
/** Phase 8.4d: short checklist labels; every threshold of the requirement stays in the label. */
const requirementLabels: Record<PaceRequirement["key"], string> = {
  benchmark: "Race or test result, 1.5 km–half marathon, max. 60 days",
  history: "4 confirmed runs in 3 weeks, 1 in the last 21 days",
  load: "Recorded ≈ reported weekly volume",
  recovery: "No recent pain or very high fatigue",
};
/** Only warnings that change how a runner uses the numbers stay visible; model caveats live in the methodology. */
const visibleWarnings = new Set(["goal-is-faster-than-current-same-distance-performance", "goal-distance-not-matched-to-performance-anchor", "other-sport-load-is-not-converted-to-running-load"]);

/**
 * Phase 9.5e: one compact tile per existing pace range. Only values the pace model (estimated) or the observation
 * (observed) already returned are shown; a zone without a range shows RPE and the missing basis, never a number.
 */
export type PaceTile = { id: string; label: string; range: { minSecondsPerKm: number; maxSecondsPerKm: number } | null; meta: string; testId?: string };
export function paceTiles(result: PekiPaceRecommendations, observed?: ObservedPaceResult | null): PaceTile[] | null {
  if (result.status === "estimated") return result.zones.filter((zone) => zone.pace)
    .map((zone) => ({ id: zone.id, label: tSafe(zoneLabels[zone.id] ?? "Training pace zones"), range: zone.pace!, meta: tSafe(zone.effortKey) }));
  if (observed?.status !== "observed") return null;
  const tiles: PaceTile[] = ([["easy", observed.easy, "Needs runs linked to planned easy workouts"], ["long", observed.long, "Too few long runs"]] as const)
    .map(([id, range, missing]) => ({ id, label: tSafe(zoneLabels[id]), range: range?.band ?? null, meta: range ? tFormat("{count} runs observed", { count: range.runCount }) : t(missing) }));
  if (observed.general) tiles.push({ id: "general", label: t("General running pace"), range: observed.general.band, meta: tFormat("{count} runs observed", { count: observed.general.runCount }) + " · " + t("not a target"), testId: "peki-observed-general" });
  tiles.push({ id: "quality", label: t("Tempo and intervals"), range: null, meta: t("Needs a race or test result") });
  return tiles;
}
function PaceTileList({ tiles }: { tiles: PaceTile[] }) {
  return <ul className="peki-pace-tiles">{tiles.map((tile) => <li key={tile.id} className={"peki-pace-tile is-" + tile.id + (tile.range ? "" : " is-empty")} data-testid={tile.testId}>
    <small>{tile.label}</small>
    {tile.range ? <b>{formatPaceSeconds(tile.range.minSecondsPerKm)}–{formatPaceSeconds(tile.range.maxSecondsPerKm)}<span> {t("min/km")}</span></b> : <b>{t("RPE")}</b>}
    <span className="peki-pace-tile-meta">{tile.meta}</span>
  </li>)}</ul>;
}
/** Phase 9.5e: the same tiles in the training plan, only when individual ranges exist (estimated or observed). */
export function PekiPaceTiles({ result, observed }: { result: PekiPaceRecommendations; observed?: ObservedPaceResult | null }) {
  const tiles = paceTiles(result, observed);
  if (!tiles) return null;
  return <details className="peki-plan-paces" data-testid="peki-plan-paces">
    <summary><span>{t("Your pace ranges")}</span><span className="peki-step-chip">{t(result.status === "estimated" ? "Pace quality estimated" : "Observed paces")}</span></summary>
    <PaceTileList tiles={tiles} />
  </details>;
}

export function PekiTrainingPaces({ result, observed }: Props) {
  const estimated = result.status === "estimated";
  const tier = estimated ? 3 : observed?.status === "observed" ? 2 : 1;
  return <section className="peki-pace-panel" data-testid="peki-training-paces" aria-labelledby="peki-paces-title">
    <div className="peki-area-head">
      <h3 id="peki-paces-title">{t("Individual training paces")}</h3>
      <span className="peki-step-chip" data-testid="peki-pace-tier">{t(tier === 3 ? "Pace quality estimated" : tier === 2 ? "Observed paces" : "Effort-based guidance")}</span>
    </div>
    {estimated ? <>
      <PaceTileList tiles={paceTiles(result, observed) ?? []} />
      <div className="peki-pace-note">
        {result.performance ? <small className="peki-muted">{t("Based on")}: {formatLocaleNumber(result.performance.distanceKm, { maximumFractionDigits: 2 })} km · {formatLocaleNumber(result.performance.timeMinutes, { maximumFractionDigits: 1 })} {tSafe("min")} · {formatLocaleDate(result.performance.date + "T12:00:00Z", { day: "numeric", month: "short", year: "numeric" })} · {t("Self-reported")}</small> : null}
        <CpInfo label={t("How estimated paces work")}><p>{t("Pace bands are estimates; effort and conditions still matter.")}</p></CpInfo>
      </div>
    </> : <>
      {tier === 2 && observed ? <div data-testid="peki-observed-paces">
        <PaceTileList tiles={paceTiles(result, observed) ?? []} />
        <div className="peki-pace-note"><small className="peki-muted">{t("Observed, not a target. Effort and the talk test stay in charge.")}</small>
          <CpInfo label={t("How observed paces work")}><p>{t("Easy range only from runs linked to planned easy workouts; other runs are shown as general running pace without an intensity. Observed, not a target. Effort and the talk test stay in charge.")}</p></CpInfo></div>
      </div> : <p className="peki-pace-fallback">{tSafe(reasonLabels[result.reason] ?? "Recent running history is insufficient")} · {t("Until then, every run uses RPE and the talk test.")}</p>}
      {tier === 1 && observed && observed.reason !== "ready" && observed.suitableRunCount > 0 ? <small className="peki-muted">{tSafe(observedReasonLabels[observed.reason])}</small> : null}
      <details className="peki-pace-requirements" open={tier === 1}><summary>{t("What PEKI needs for calculated target paces")} <span className="cp-pill">{paceRequirements(result).filter((item) => item.met === true).length}/{paceRequirements(result).length}</span></summary>
      <ul className="peki-checklist" aria-label={t("What PEKI needs for pace ranges")}>
        {paceRequirements(result).map((item) => <li key={item.key} className={item.met === true ? "is-met" : item.met === false ? "is-missing" : "is-pending"}>
          <span aria-hidden="true">{item.met === true ? "✓" : item.met === false ? "✗" : "…"}</span>
          <span>{tSafe(requirementLabels[item.key])}</span>
          <small className={item.met === null ? undefined : "sr-only"}>{t(item.met === true ? "Met" : item.met === false ? "Missing" : "Checked once a result is saved")}</small>
        </li>)}
      </ul></details>
      {result.recentRunCount > 0 && <small className="peki-muted">{tFormat("Recent running history: {count} confirmed runs across {weeks} weeks", { count: result.recentRunCount, weeks: result.recentRunWeeks })}</small>}
    </>}
    {result.warnings.filter((warning) => visibleWarnings.has(warning)).map((warning) => <small className="peki-muted" key={warning}>{tSafe(paceWarningLabels[warning])}</small>)}
  </section>;
}
