import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PekiTrainingAnalysis } from "../../../shared/domain/peki/pekiAnalysis.ts";
import type { PekiProfile } from "../../../shared/domain/peki/pekiEngine.ts";
import {
  buildPekiRaceForecastSnapshot,
  forecastPekiRace,
  forecastRequirements,
  provisionalMarathonEstimate,
  type ForecastRequirement,
  type RaceForecast,
} from "../../../shared/domain/peki/pekiRaceForecast.ts";
import { CpInfo } from "../../components/cp/ui";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "../../i18n/i18n";
import { supabase } from "../../services/supabase";
import { isCurrentSessionScope, isSessionChange, requestForScope, type SessionScope } from "../../state/sessionScope.ts";
import { forecastStandardDistances } from "./pekiDisplay";
import { scrollBehavior } from "../../components/cp/motion";

type SnapshotRow = {
  id: string;
  captured_at: string;
  target_distance_km: number;
  current_low_seconds: number;
  current_high_seconds: number;
  race_day_low_seconds: number | null;
  race_day_high_seconds: number | null;
  data_quality: "limited" | "moderate";
  model_keys: string[];
};
type Props = {
  profile?: PekiProfile | null;
  analysis: PekiTrainingAnalysis;
  /** Sign-in the snapshot history belongs to; its token is used for every request. */
  scope: SessionScope;
  children?: ReactNode;
};
function timeText(value: number): string {
  const seconds = Math.max(0, Math.round(value));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}` :
    `${minutes}:${String(rest).padStart(2, "0")}`;
}
function rangeText(low: number, high: number): string {
  return low === high ? timeText(low) : `${timeText(low)}–${timeText(high)}`;
}
function reasonText(forecast: RaceForecast): string {
  const keys: Record<RaceForecast["reason"], string> = {
    ready: "This is a model-based reference, not a promise.",
    no_dated_benchmark: "Add a dated race best or explicit time trial to see a numeric forecast.",
    benchmark_stale: "The available benchmark is older than the current freshness window.",
    benchmark_invalid: "The saved performance result is incomplete or outside supported values.",
    conflicting_benchmarks: "The available race results or models disagree too much for a numeric forecast.",
    marathon_preparation_insufficient: "A short race result alone cannot support a marathon estimate; recent recorded marathon preparation is required.",
    training_history_limited: "Recent training coverage is too limited for a race-day reference.",
    goal_date_missing: "A valid analysis date is required.",
  };
  return keys[forecast.reason];
}
const shortReason: Record<RaceForecast["reason"], string> = {
  ready: "Model reference",
  no_dated_benchmark: "Result needed",
  benchmark_stale: "Result too old",
  benchmark_invalid: "Check result",
  conflicting_benchmarks: "Results disagree",
  marathon_preparation_insufficient: "Marathon preparation needed",
  training_history_limited: "Training history too limited",
  goal_date_missing: "Unavailable",
};
const requirementLabels: Record<ForecastRequirement["key"], string> = {
  fresh_benchmark: "Race or test result (max. 180 days)",
  consistent_training: "4 runs in 3 active weeks",
  marathon_runs: "8 usable runs",
  marathon_weeks: "6 active weeks",
  marathon_long_run: "Long run of at least 25 km",
  recovery_ok: "No recent pain or very high fatigue",
};
/** Phase 8.4d: which forecast distances a requirement applies to (one shared checklist instead of one per card). */
const requirementScope: Record<ForecastRequirement["key"], string> = {
  fresh_benchmark: "All distances", consistent_training: "5 km · 10 km · half marathon",
  marathon_runs: "Marathon", marathon_weeks: "Marathon", marathon_long_run: "Marathon", recovery_ok: "All distances",
};
const requirementOrder: ForecastRequirement["key"][] = ["fresh_benchmark", "consistent_training", "marathon_runs", "marathon_weeks", "marathon_long_run", "recovery_ok"];
const progressText = (item: ForecastRequirement) => !item.met && item.current !== null && item.needed !== null && item.key !== "fresh_benchmark"
  ? `${formatLocaleNumber(item.current, { maximumFractionDigits: 1 })}/${formatLocaleNumber(item.needed, { maximumFractionDigits: 1 })}` : "";
const distanceLabel = (distanceKm: number) => distanceKm === 21.0975 ? t("Half marathon") : distanceKm === 42.195 ? t("Marathon") : distanceKm === 10 ? t("10 km") : t("5 km");
function modelLabel(model: string): string {
  const labels: Record<string, string> = {
    "direct-self-reported-benchmark": "Direct self-reported benchmark",
    "direct-self-reported-marathon": "Direct marathon benchmark",
    "riegel-1.06": "Riegel equation (1.06)",
    "riegel-1.07-cohort-reference": "Riegel recreational reference (1.07)",
    "daniels-gilbert-vdot-equivalent": "Daniels-Gilbert VDOT equivalent",
    "riegel-1.06-down-projection": "Riegel down-projection",
    "personal-two-benchmark-exponent": "Personal exponent from two results",
    "vickers-vertosick-model-1": "Vickers-Vertosick marathon model (one race)",
    "vickers-vertosick-model-2": "Vickers-Vertosick marathon model (two races)",
  };
  return tSafe(labels[model] ?? "Models, data and limitations");
}
function historyChart(rows: SnapshotRow[]) {
  const points = [...rows].reverse();
  const values = points.map((row) => (row.current_low_seconds + row.current_high_seconds) / 2);
  const min = Math.min(...points.flatMap((row) => [row.current_low_seconds, row.current_high_seconds]));
  const max = Math.max(...points.flatMap((row) => [row.current_low_seconds, row.current_high_seconds]));
  const span = Math.max(60, max - min);
  const yFor = (value: number) => 96 - ((value - (min - span * 0.08)) / (span * 1.16)) * 76;
  const xFor = (index: number) => points.length < 2 ? 240 : 24 + (index / (points.length - 1)) * 432;
  return { points, values, yFor, xFor };
}
export function PekiRaceForecastPanel({ profile, analysis, scope, children }: Props) {
  const forecast = useMemo(() => forecastPekiRace(profile, analysis), [profile, analysis]);
  const rows = useMemo(() => forecastStandardDistances(profile, analysis), [profile, analysis]);
  const anyNumeric = rows.some((row) => row.forecast.currentAbility);
  const provisional = useMemo(() => provisionalMarathonEstimate(profile, analysis), [profile, analysis]);
  type HistoryView = { generation: number; rows: SnapshotRow[]; status: "loading" | "ready" | "error" | "unavailable"; warning: boolean };
  const [historyView, setHistoryView] = useState<HistoryView>(() => ({ generation: scope.generation, rows: [], status: "unavailable", warning: false }));
  // The history shown always belongs to the active sign-in, already on the first render after a switch.
  const ownView = historyView.generation === scope.generation;
  const history = ownView ? historyView.rows : [];
  const historyStatus = ownView ? historyView.status : (scope.userId && profile ? "loading" : "unavailable");
  const historyWarning = ownView && historyView.warning;
  const attempted = useRef(new Set<string>());
  const userId = scope.userId ?? "";
  const snapshot = buildPekiRaceForecastSnapshot(forecast);
  const target = profile?.distanceKm ?? 5;

  useEffect(() => {
    let live = true;
    const owner = scope;
    const generation = owner.generation;
    const owns = () => live && isCurrentSessionScope(owner);
    let warning = false;
    if (!supabase || !userId || !profile) {
      setHistoryView({ generation, rows: [], status: "unavailable", warning });
      return () => { live = false; };
    }
    setHistoryView({ generation, rows: [], status: "loading", warning });
    void (async () => {
      try {
        if (snapshot) {
          // One insert attempt per sign-in and forecast; sent with that sign-in's token or not at all.
          const attemptKey = generation + ":" + userId + ":" + snapshot.forecast_key;
          if (!attempted.current.has(attemptKey)) {
            attempted.current.add(attemptKey);
            const { error } = await requestForScope(owner, (client, authorization) => client.from("peki_race_forecast_snapshots")
              .insert({ ...snapshot, user_id: userId }).setHeader("Authorization", authorization));
            if (!owns()) return;
            if (error && error.code !== "23505") warning = true;
          }
        }
        const { data, error } = await requestForScope(owner, (client, authorization) => client.from("peki_race_forecast_snapshots")
          .select("id,captured_at,target_distance_km,current_low_seconds,current_high_seconds,race_day_low_seconds,race_day_high_seconds,data_quality,model_keys")
          .eq("user_id", userId).eq("target_distance_km", target)
          .order("captured_at", { ascending: false }).limit(24)
          .setHeader("Authorization", authorization));
        if (!owns()) return;
        setHistoryView(error ? { generation, rows: [], status: "error", warning } : { generation, rows: (data ?? []) as SnapshotRow[], status: "ready", warning });
      } catch (error) {
        if (owns() && !isSessionChange(error)) setHistoryView({ generation, rows: [], status: "error", warning });
      }
    })();
    return () => { live = false; };
  }, [scope.generation, userId, snapshot?.forecast_key, target, Boolean(profile)]);

  const chart = history.length >= 2 ? historyChart(history) : null;
  const openBenchmarkForm = () => {
    const form = document.getElementById("peki-benchmark-form");
    if (form instanceof HTMLDetailsElement) { form.open = true; form.scrollIntoView({ behavior: scrollBehavior(), block: "start" }); form.querySelector("input")?.focus({ preventScroll: true }); }
  };
  const requirementsByDistance = new Map(rows.map((row) => [row.distanceKm, forecastRequirements(profile, row.distanceKm, analysis)]));
  const checklist = requirementOrder.map((key) => [...requirementsByDistance.values()].flat().find((item) => item.key === key)).filter((item): item is ForecastRequirement => item !== undefined);
  const goalText = forecast.goalComparison === "faster_than_range" ? "Goal is faster than the current model range" :
    forecast.goalComparison === "within_range" ? "Goal falls within the current model range" :
    forecast.goalComparison === "slower_than_range" ? "Goal is slower than the current model range" : "Goal time is separate from the estimate";
  // Phase 9.5f: one shared status line instead of the same warning on every card; each card keeps what is missing for
  // its own distance. The race distance comes first with race-day reference and goal time; the other distances follow
  // as compact rows. All times are the existing model results; nothing is estimated here.
  const ordered = [...rows].sort((a, b) => Number(b.isTarget) - Number(a.isTarget));
  const statusTitle = forecast.status === "ready" ? t(forecast.quality === "moderate" ? "Forecast quality: moderate" : "Forecast quality: limited") :
    anyNumeric ? tFormat("Estimates available · {distance}: no race forecast yet", { distance: distanceLabel(target) }) : t("Forecast unavailable");
  const missingCount = checklist.filter((item) => !item.met).length;
  return <section className="peki-forecast" data-testid="peki-race-forecast" aria-labelledby="peki-race-forecast-title">
    <div className="peki-area-head">
      <h3 id="peki-race-forecast-title">{t("Race forecast")}</h3>
      <CpInfo label={t("Forecast terms")}>
        <ul className="peki-forecast-meta peki-forecast-legend" data-testid="peki-forecast-legend" aria-label={t("Forecast terms")}>
          <li><b>{t("Current estimate")}</b> {t("what the models suggest today")}</li>
          <li><b>{t("Race-day reference")}</b> {t("only for your race distance, once its prerequisites are met")}</li>
          <li><b>{t("Goal time")}</b> {t("your target, not a forecast")}</li>
        </ul>
      </CpInfo>
    </div>
    <div className={"peki-forecast-status is-" + (forecast.status === "ready" ? "ready" : anyNumeric ? "partial" : "missing")} data-testid="peki-forecast-status" role="status">
      <b>{statusTitle}</b>
      {!anyNumeric ? <p className="peki-forecast-reason">{tSafe(reasonText(forecast))}</p> : null}
      {missingCount > 0 ? <small className="cp-muted">{tFormat(missingCount === 1 ? "{count} prerequisite open" : "{count} prerequisites open", { count: missingCount })}</small> : null}
    </div>
    {(() => { const cards = ordered.map((row) => {
      const missing = (requirementsByDistance.get(row.distanceKm) ?? []).filter((item) => !item.met);
      const sameAsStatus = !anyNumeric && row.forecast.reason === forecast.reason;
      const restriction = row.forecast.currentAbility ? null : missing.length
        ? <span className="peki-forecast-missing" data-testid="peki-forecast-missing">{sameAsStatus ? "" : tSafe(shortReason[row.forecast.reason]) + " · "}{tFormat("{count} missing", { count: missing.length })}</span>
        : sameAsStatus ? null : <span className="peki-muted">{tSafe(shortReason[row.forecast.reason])}</span>;
      const value = row.forecast.currentAbility ? <strong>{rangeText(row.forecast.currentAbility.lowSeconds, row.forecast.currentAbility.highSeconds)}</strong>
        : row.distanceKm === 42.195 && provisional.status === "available" ? <span data-testid="peki-provisional-marathon"><strong>≈ {rangeText(provisional.lowSeconds!, provisional.highSeconds!)}</strong> <small>{t("provisional")}</small></span>
          : <strong className="is-empty" aria-label={t("No estimate")}>–</strong>;
      if (!row.isTarget) return <article key={row.distanceKm} className={"peki-forecast-card is-row" + (row.forecast.currentAbility ? " has-value" : "")} data-testid="peki-forecast-card" aria-label={distanceLabel(row.distanceKm)}>
        <b className="peki-forecast-distance">{distanceLabel(row.distanceKm)}</b>
        <div className="peki-forecast-value">{value}</div>
        {restriction}
      </article>;
      return <article key={row.distanceKm} className={"peki-forecast-card is-target" + (row.forecast.currentAbility ? " has-value" : "")} data-testid="peki-forecast-card" aria-label={distanceLabel(row.distanceKm)}>
        <header><b>{distanceLabel(row.distanceKm)}</b><span className="cp-pill">{t("Your race")}</span></header>
        <div className="peki-forecast-value">
          <small>{t("Current estimate")}</small>
          {value}
          {restriction}
        </div>
        <dl className="peki-forecast-target-rows">
          <div className="is-race"><dt>{t("Race-day reference")}</dt><dd>{row.forecast.raceDayReference ? <strong>{rangeText(row.forecast.raceDayReference.lowSeconds, row.forecast.raceDayReference.highSeconds)}</strong> :
            <span className="peki-muted">{t("Not yet; see missing prerequisites")}</span>}</dd></div>
          {forecast.goalTimeMinutes ? <div className="is-goal"><dt>{t("Your goal time")}</dt><dd><strong>{timeText(forecast.goalTimeMinutes * 60)}</strong> <small className="peki-muted">{t(goalText)}</small></dd></div> : null}
        </dl>
      </article>;
    });
    const targetCount = ordered.filter((row) => row.isTarget).length;
    return <div className="peki-forecast-cards">
      {cards.slice(0, targetCount)}
      {cards.length > targetCount ? <div className="peki-forecast-rows">
        {targetCount ? <small className="peki-label">{t("Other distances: current estimate")}</small> : <small className="peki-label">{t("Current estimate")}</small>}
        {cards.slice(targetCount)}
      </div> : null}
    </div>; })()}
    {checklist.some((item) => !item.met) ? <details className="peki-forecast-checklist" data-testid="peki-forecast-checklist" open={!anyNumeric}>
      <summary>{t("Prerequisites")} <span className="cp-pill">{checklist.filter((item) => item.met).length}/{checklist.length}</span></summary>
      <ul className="peki-checklist">{checklist.map((item) => <li key={item.key} className={item.met ? "is-met" : "is-missing"}>
        <span aria-hidden="true">{item.met ? "✓" : "✗"}</span>
        <span>{tSafe(requirementLabels[item.key])}{progressText(item) ? <b> {progressText(item)}</b> : null}<small> · {tSafe(requirementScope[item.key])}</small></span>
        <small className="sr-only">{t(item.met ? "Met" : "Missing")}</small>
        {item.key === "fresh_benchmark" && !item.met && children ? <button type="button" className="cp-mini-button" onClick={openBenchmarkForm}>{t("Add")}</button> : null}
      </li>)}</ul>
    </details> : null}
    <details className="peki-forecast-more" data-testid="peki-forecast-notes">
      <summary>{t("Models, data and limitations")}</summary>
      {anyNumeric && <p className="peki-forecast-meta">
        {t("Model ranges from your dated results, not a promise. Race-day reference assumes no further improvement.")}
        {forecast.modelNames.length > 0 ? " " + tFormat("Models used: {models}", { models: forecast.modelNames.map(modelLabel).join(", ") }) : ""}
      </p>}
      {provisional.status === "available" ? <p className="peki-forecast-meta" data-testid="peki-provisional-basis">{t("Provisional marathon extrapolation from your 10 km or half-marathon result and weekly volume. It stays unreliable while the regular forecast's prerequisites above are missing; it is not saved and not compared with your goal.")}
        {provisional.volumeBasis ? <>{" "}{tFormat("Volume basis: ⌀ {km} km per week over the {weeks} completed calendar weeks {from}–{to} ({active} with runs, {zero} without; weeks without runs count as 0 km).", {
          km: formatLocaleNumber(provisional.volumeBasis.meanWeeklyKm, { maximumFractionDigits: 1 }), weeks: provisional.volumeBasis.weekCount,
          from: formatLocaleDate(provisional.volumeBasis.windowStart + "T12:00:00Z", { day: "numeric", month: "short" }),
          to: formatLocaleDate(provisional.volumeBasis.windowEnd + "T12:00:00Z", { day: "numeric", month: "short" }),
          active: provisional.volumeBasis.activeWeekCount, zero: provisional.volumeBasis.zeroWeekCount })}
          {provisional.volumeBasis.trailingZeroWeekCount > 0 ? " " + tFormat("The last {count} completed weeks had no runs; fitness lost during a break is not modelled.", { count: provisional.volumeBasis.trailingZeroWeekCount }) : ""}
          {" "}{t("Uncertainty: population-based models, volume from only eight weeks, recorded marathon preparation still incomplete.")}</> : null}</p> : null}
      <p className="peki-forecast-meta">{t("Race or test result: a dated official race time, or a solo all-out time trial over 5 km, 10 km, half or full marathon. Ordinary training runs do not count.")}</p>
    </details>
    <details className="peki-test-protocol" data-testid="peki-5k-test">
      <summary>{t("Optional: 5 km time trial")}</summary>
      <ol>
        <li>{t("Only when you feel healthy and rested; replace an easy day, not a long run, and keep 48 hours to the next hard session.")}</li>
        <li>{t("Warm up 10–15 minutes easy, including a few short pickups.")}</li>
        <li>{t("Run 5 km on a flat, measured route or track at the best even effort you can hold.")}</li>
        <li>{t("Cool down 10 minutes easy, then save the time and date as a test result below.")}</li>
      </ol>
      <small>{t("PEKI never adds this test to your plan automatically.")}</small>
    </details>
    {children}
    {historyStatus === "loading" && <p role="status">{t("Loading forecast history…")}</p>}
    {historyStatus === "error" && <p role="status">{t("Forecast history is currently unavailable; the current estimate remains visible.")}</p>}
    {historyWarning && <p role="status">{t("This forecast could not be saved to history; it will not be backfilled later.")}</p>}
    {chart && <div className="peki-forecast-history">
      <h4>{t("Forecast history")}</h4>
      <p>{t("Only forecasts calculated after this feature is available appear here.")}</p>
      <svg viewBox="0 0 480 120" role="img" aria-label={t("Forecast history chart")}>
        {chart.points.map((row, index) => <g key={row.id}>
          <line x1={chart.xFor(index)} x2={chart.xFor(index)} y1={chart.yFor(row.current_high_seconds)} y2={chart.yFor(row.current_low_seconds)} className="peki-forecast-range" />
          <circle cx={chart.xFor(index)} cy={chart.yFor(chart.values[index])} r="4" className="peki-forecast-point" />
        </g>)}
        <polyline points={chart.values.map((value, index) => `${chart.xFor(index)},${chart.yFor(value)}`).join(" ")} className="peki-forecast-line" />
        <text x="24" y="116">{formatLocaleDate(chart.points[0].captured_at, { day: "numeric", month: "short" })}</text>
        <text x="456" y="116" textAnchor="end">{formatLocaleDate(chart.points[chart.points.length - 1].captured_at, { day: "numeric", month: "short" })}</text>
      </svg>
      <small>{t("The plotted line is the model midpoint; vertical marks show the model range.")}</small>
    </div>}
    {historyStatus === "ready" && history.length === 1 && <p className="peki-forecast-meta">{t("One genuine snapshot is saved; a trend chart appears after another forecast changes.")}</p>}
  </section>;
}
