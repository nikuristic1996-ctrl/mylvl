import { useState, type FormEvent } from "react";
import type { PekiPerformanceResult } from "../../../shared/domain/peki/pekiEngine.ts";
import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { formatLocaleDate, t, tSafe } from "../../i18n/i18n";
import { CpButton } from "../../components/cp/ui";
import { FORECAST_DISTANCES, formatDurationSeconds, parseRaceTime, profileWithBenchmark, type BenchmarkError } from "./pekiDisplay";

type Props = { state: SavedPekiState; onPersist: (next: SavedPekiState) => Promise<void>; today: string };
const errorText: Record<BenchmarkError, string> = {
  distance: "Choose one of the listed distances.",
  time: "Enter the time as h:mm:ss or mm:ss.",
  date: "Enter a valid date that is not in the future.",
  implausible: "This time is outside the supported range for the distance.",
};
const distanceLabel = (distanceKm: number) => distanceKm === 21.0975 ? t("Half marathon") : distanceKm === 42.195 ? t("Marathon") : distanceKm === 10 ? t("10 km") : t("5 km");

/**
 * Saves a self-reported race or test result to the existing plan's profile only. Workouts, weeks, completed
 * sessions and plan history are not changed; pace ranges and forecasts recalculate from the saved result.
 */
export function PekiBenchmarkForm({ state, onPersist, today }: Props) {
  const results = state.plan.profile.performanceResults ?? [];
  const [distanceKm, setDistanceKm] = useState<number>(5);
  const [time, setTime] = useState("");
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<PekiPerformanceResult["kind"]>("race_best");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const next = profileWithBenchmark(state.plan.profile, { distanceKm, timeMinutes: parseRaceTime(time), date, kind }, today);
    if (next.error) { setError(errorText[next.error]); return; }
    setError(""); setSaving(true);
    try {
      await onPersist({ ...state, plan: { ...state.plan, profile: next.profile } });
      setTime(""); setDate("");
    } catch { /* the page shows the save error */ } finally { setSaving(false); }
  }
  return <details className="peki-benchmark-form" id="peki-benchmark-form">
    <summary>{t("Add race or test result")}{results.length > 0 ? <span className="cp-pill">{results.length}</span> : null}</summary>
    {results.length > 0 && <ul className="peki-benchmark-list">{[...results].sort((a, b) => a.distanceKm - b.distanceKm).map((item) => <li key={item.distanceKm}>
      <strong>{distanceLabel(item.distanceKm)}</strong> {formatDurationSeconds(item.timeMinutes * 60)} · {item.date ? formatLocaleDate(item.date + "T12:00:00Z", { day: "numeric", month: "short", year: "numeric" }) : t("Undated")} · {t(item.kind === "training_test" ? "Training test" : "Race best")}
    </li>)}</ul>}
    <form onSubmit={(event) => void submit(event)}>
      <div className="peki-benchmark-fields">
        <label>{t("Distance")}<select value={distanceKm} onChange={(event) => setDistanceKm(Number(event.target.value))}>{FORECAST_DISTANCES.map((value) => <option key={value} value={value}>{distanceLabel(value)}</option>)}</select></label>
        <label>{t("Time (h:mm:ss)")}<input required placeholder={t("e.g. 27:30")} value={time} onChange={(event) => setTime(event.target.value)} /></label>
        <label>{t("Date")}<input required type="date" max={today} value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label>{t("Type")}<select value={kind} onChange={(event) => setKind(event.target.value as PekiPerformanceResult["kind"])}><option value="race_best">{t("Race best")}</option><option value="training_test">{t("Training test")}</option></select></label>
      </div>
      {error && <p className="peki-alert" role="alert">{tSafe(error)}</p>}
      <small className="peki-muted">{t("Only all-out efforts count: a race or an explicit time trial. Your plan's sessions are not changed.")}</small>
      <CpButton type="submit" variant="secondary" loading={saving}>{saving ? t("Saving…") : t("Save result")}</CpButton>
    </form>
  </details>;
}
