import { useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import type { PekiTrainingAnalysis } from "./pekiAnalysis";
import type { PekiProfile } from "./pekiEngine";
import {
  buildPekiRaceForecastSnapshot,
  forecastPekiRace,
  type RaceForecast,
} from "./pekiRaceForecast";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "./i18n";
import { supabase } from "./supabase";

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
  session?: Session | null;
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
export function PekiRaceForecastPanel({ profile, analysis, session }: Props) {
  const forecast = useMemo(() => forecastPekiRace(profile, analysis), [profile, analysis]);
  const [history, setHistory] = useState<SnapshotRow[]>([]);
  const [historyStatus, setHistoryStatus] = useState<"loading" | "ready" | "error" | "unavailable">("unavailable");
  const [historyWarning, setHistoryWarning] = useState(false);
  const attempted = useRef(new Set<string>());
  const userId = session?.user.id ?? "";
  const snapshot = buildPekiRaceForecastSnapshot(forecast);
  const target = profile?.distanceKm ?? 5;

  useEffect(() => {
    let live = true;
    setHistory([]);
    setHistoryWarning(false);
    if (!supabase || !userId || !profile) {
      setHistoryStatus("unavailable");
      return () => { live = false; };
    }
    setHistoryStatus("loading");
    void (async () => {
      if (snapshot) {
        const attemptKey = userId + ":" + snapshot.forecast_key;
        if (!attempted.current.has(attemptKey)) {
          attempted.current.add(attemptKey);
          const { error } = await supabase.from("peki_race_forecast_snapshots").insert({ ...snapshot, user_id: userId });
          if (!live) return;
          if (error && error.code !== "23505") setHistoryWarning(true);
        }
      }
      const { data, error } = await supabase.from("peki_race_forecast_snapshots")
        .select("id,captured_at,target_distance_km,current_low_seconds,current_high_seconds,race_day_low_seconds,race_day_high_seconds,data_quality,model_keys")
        .eq("user_id", userId).eq("target_distance_km", target)
        .order("captured_at", { ascending: false }).limit(24);
      if (!live) return;
      if (error) {
        setHistoryStatus("error");
        return;
      }
      setHistory((data ?? []) as SnapshotRow[]);
      setHistoryStatus("ready");
    })();
    return () => { live = false; };
  }, [userId, snapshot?.forecast_key, target, Boolean(profile)]);

  const chart = history.length >= 2 ? historyChart(history) : null;
  return <section className="peki-forecast" data-testid="peki-race-forecast" aria-labelledby="peki-race-forecast-title">
    <div className="peki-builder-head">
      <div><div className="eyebrow">{t("RACE FORECAST")}</div><h3 id="peki-race-forecast-title">{t("PEKI race forecast")}</h3></div>
      <span className="peki-step-chip">{t(forecast.quality === "moderate" ? "Forecast quality: moderate" : forecast.status === "ready" ? "Forecast quality: limited" : "Forecast unavailable")}</span>
    </div>
    <p>{tSafe(reasonText(forecast))}</p>
    <div className="peki-forecast-grid">
      <article><span>{t("Current ability estimate")}</span>
        <strong>{forecast.currentAbility ? rangeText(forecast.currentAbility.lowSeconds, forecast.currentAbility.highSeconds) : t("No numeric estimate")}</strong>
        <small>{forecast.currentAbility ? t("Self-reported benchmark and model comparison") : t("Normal training runs are not treated as maximal efforts.")}</small>
      </article>
      <article><span>{t("Race-day reference")}</span>
        <strong>{forecast.raceDayReference ? rangeText(forecast.raceDayReference.lowSeconds, forecast.raceDayReference.highSeconds) : t("Not enough evidence")}</strong>
        <small>{forecast.raceDayReference ? t("Current form carried forward; no improvement is assumed.") : t("A future performance gain is not assumed or guaranteed.")}</small>
      </article>
      <article><span>{t("Your goal time")}</span>
        <strong>{forecast.goalTimeMinutes ? timeText(forecast.goalTimeMinutes * 60) : t("No goal time set")}</strong>
        <small>{t(forecast.goalComparison === "faster_than_range" ? "Goal is faster than the current model range" :
          forecast.goalComparison === "within_range" ? "Goal falls within the current model range" :
          forecast.goalComparison === "slower_than_range" ? "Goal is slower than the current model range" : "Goal time is separate from the estimate")}</small>
      </article>
    </div>
    {forecast.currentAbility && <p className="peki-forecast-meta">
      {tFormat("Target distance: {distance} km", { distance: formatLocaleNumber(forecast.targetDistanceKm, { maximumFractionDigits: 2 }) })} ·
      {tFormat("Benchmarks: {count}", { count: forecast.benchmarkCount })} ·
      {forecast.freshestBenchmarkAgeDays !== null && tFormat("Latest benchmark: {days} days ago", { days: forecast.freshestBenchmarkAgeDays })}
    </p>}
    <ul className="peki-forecast-notes">{forecast.warningKeys.map((key) => <li key={key}>{tSafe(key)}</li>)}</ul>
    <details>
      <summary>{t("Models, data and limitations")}</summary>
      <p>{t("The numeric range is the spread between supported model outputs, not a statistical confidence interval.")}</p>
      <p>{t("Riegel and Daniels-Gilbert VDOT can estimate 5K, 10K and half-marathon equivalents. A shorter result can inform a marathon model only with recent recorded preparation; a direct marathon result remains a self-reported benchmark.")}</p>
      <p>{t("Only dated self-reported race bests or explicit time trials anchor a forecast. Ordinary runs, heart rate, body measurements, VO₂max, sleep and HRV do not create a performance anchor.")}</p>
      <p>{t("Training history and feedback affect readiness and uncertainty only; PEKI does not turn a faster easy run into a maximal result.")}</p>
      <div className="peki-forecast-sources">
        <a href="https://pubmed.ncbi.nlm.nih.gov/7235349/" target="_blank" rel="noreferrer">{t("Riegel · Athletic records and human endurance (1981)")}</a>
        <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509/" target="_blank" rel="noreferrer">{t("Vickers & Vertosick · recreational race times (2016)")}</a>
        <a href="https://pubmed.ncbi.nlm.nih.gov/31575820/" target="_blank" rel="noreferrer">{t("Keogh et al. · marathon equations systematic review (2019)")}</a>
      </div>
      {forecast.modelNames.length > 0 && <p>{tFormat("Models used: {models}", { models: forecast.modelNames.map(modelLabel).join(", ") })}</p>}
    </details>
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
