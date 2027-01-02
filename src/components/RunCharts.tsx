import type { RunCharts as Charts, SeriesView } from "../../shared/domain/activity/runDetails.ts";
import { formatActivityPace, formatActivitySeconds } from "../features/activities/activityFormat";
import { formatMeasure, t, tFormat } from "../i18n/i18n";

const W = 320, H = 96, PAD = 4;
/**
 * One measured value over the run. Only for a recorded series: a gap of the recording stays a gap in the line, and nothing is
 * smoothed. Distance is the axis when every sample has one, otherwise time. `invert`: for a pace the faster value is on top.
 */
function Line({ title, view, tone, format, invert }: { title: string; view: SeriesView; tone: "mint" | "coral"; format: (value: number) => string; invert?: boolean }) {
  const byDistance = view.points.every((p) => p.meter !== null), at = (p: SeriesView["points"][number]) => byDistance ? p.meter! : p.second;
  const values = view.points.flatMap((p) => p.value ?? []), low = Math.min(...values), high = Math.max(...values), from = at(view.points[0]), to = at(view.points[view.points.length - 1]);
  const x = (v: number) => to > from ? ((v - from) / (to - from)) * W : 0, y = (v: number) => { const share = high > low ? (v - low) / (high - low) : 0.5; return PAD + (invert ? share : 1 - share) * (H - 2 * PAD); };
  let path = "", pen = false;
  for (const [i, p] of view.points.entries()) {
    if (p.value === null) { pen = false; continue; }
    const point = `${x(at(p)).toFixed(1)} ${y(p.value).toFixed(1)}`;
    // A single sample between two gaps is drawn as a dot (round line cap).
    path += pen ? `L${point}` : `M${point}${view.points[i + 1]?.value == null ? `L${point}` : ""}`;
    pen = true;
  }
  const end = (v: number) => byDistance ? `${formatMeasure(Math.round(v / 10) / 100)} km` : formatActivitySeconds(Math.round(v));
  return (
    <figure className="cp-detail-bars cp-detail-line" data-testid={`run-line-${tone}`}>
      <figcaption>{title}</figcaption>
      <div className="cp-detail-line-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={tFormat("{title}: from {low} to {high}", { title, low: format(invert ? high : low), high: format(invert ? low : high) })}>
          <path d={path} className={`is-${tone}`} vectorEffect="non-scaling-stroke" />
        </svg>
        <span><b>{format(invert ? low : high)}</b><b>{format(invert ? high : low)}</b></span>
      </div>
      <div className="cp-detail-line-axis" aria-hidden="true"><span>{end(from)}</span><span>{end(to)}</span></div>
    </figure>
  );
}

/** Whether there is more to show than the averages in the tiles. */
export const hasRunCharts = (c: Charts) => c.heartRate.kind === "series" || c.pace.kind === "series" || c.zones.kind !== "missing" || c.splits.kind !== "missing";

/** Order 83623: heart-rate and pace line, zones as bars, splits as a table. Averages stay in the tiles; what is missing is left out. */
export function RunCharts({ charts }: { charts: Charts }) {
  const { heartRate, pace, zones, splits } = charts;
  const rows = splits.kind === "splits" ? splits.rows : [], withHeart = rows.some((r) => r.averageHeartRateBpm !== undefined), kilometres = rows.every((r) => r.meters === undefined || r.meters === 1000);
  const timed = zones.kind === "zones" && zones.rows.every((z) => z.seconds !== undefined), most = zones.kind === "zones" ? Math.max(1, ...zones.rows.map((z) => (timed ? z.seconds! : z.sharePercent ?? 0))) : 1;
  return (
    <div data-testid="run-charts">
      {heartRate.kind === "series" && <Line title={t("Heart rate during the run")} view={heartRate} tone="coral" format={(v) => `${Math.round(v)} bpm`} />}
      {pace.kind === "series" && <Line title={t("Pace during the run")} view={pace} tone="mint" format={(v) => formatActivityPace(Math.round(v))} invert />}
      {zones.kind === "zones" && (
        <figure className="cp-detail-bars" data-testid="run-zones">
          <figcaption>{t("Heart-rate zones")}</figcaption>
          {zones.rows.map((z) => {
            const value = timed ? z.seconds! : z.sharePercent;
            return (
              <div className="cp-detail-bar" key={z.zone}>
                <span>{tFormat("Zone {number}", { number: z.zone })}{z.fromBpm !== undefined && z.toBpm !== undefined ? ` · ${z.fromBpm}–${z.toBpm} bpm` : ""}</span>
                <span className="cp-detail-bar-track" aria-hidden="true"><i className="is-coral" style={{ width: `${Math.round(((value ?? 0) / most) * 100)}%` }} /></span>
                <b>{z.seconds !== undefined ? formatActivitySeconds(z.seconds) : `${formatMeasure(z.sharePercent!)} %`}</b>
              </div>
            );
          })}
          {!zones.complete && <small className="cp-muted">{t("Not all of the run is assigned to a zone.")}</small>}
        </figure>
      )}
      {rows.length > 0 && (
        <figure className="cp-detail-bars" data-testid="run-splits">
          <figcaption>{kilometres ? t("Kilometre splits") : t("Splits")}</figcaption>
          <table className="cp-detail-splits">
            <thead><tr><th scope="col">{kilometres ? "km" : t("Split")}</th>{!kilometres && <th scope="col">{t("Distance")}</th>}<th scope="col">{t("Pace")}</th>{withHeart && <th scope="col">{t("Average HR")}</th>}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.index}><td>{r.index}</td>{!kilometres && <td>{r.meters === undefined ? "–" : `${formatMeasure(r.meters / 1000)} km`}</td>}
                <td>{r.paceSecondsPerKm === undefined ? "–" : formatActivityPace(r.paceSecondsPerKm)}</td>{withHeart && <td>{r.averageHeartRateBpm === undefined ? "–" : `${formatMeasure(r.averageHeartRateBpm)} bpm`}</td>}</tr>
            ))}</tbody>
          </table>
        </figure>
      )}
    </div>
  );
}
