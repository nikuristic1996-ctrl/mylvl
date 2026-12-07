import { useMemo } from "react";
import type { Activity } from "./domain";
import type { PekiTrainingAnalysis } from "./pekiAnalysis";
import { previewPekiAdaptations, type AdaptationAction } from "./pekiAdaptation";
import { recommendPekiPaces } from "./pekiPace";
import { PEKI_CLAIMS, PEKI_SOURCES } from "./pekiKnowledge";
import type { PekiPlan } from "./pekiEngine";
import { formatLocaleDate, formatLocaleNumber, localizePekiWorkoutText, t, tFormat, tSafe } from "./i18n";
import { useLanguage } from "./i18nProvider";

type Props = {
  activities: Activity[];
  analysis: PekiTrainingAnalysis;
  plan?: PekiPlan | null;
};
const actionLabels: Record<AdaptationAction, string> = {
  hold_for_pain: "Hold intensity due to pain",
  rest_for_pain: "Suggest rest due to pain",
  reduce_effort: "Reduce next hard session",
  account_for_sport: "Account for recent football",
  redistribute_remaining: "Move a remaining easy session",
  progress_long_run: "Offer a small long-run progression",
  refresh_pace: "Refresh estimated pace guidance",
};
function pace(value: number) {
  const total = Math.round(value);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")} /km`;
}
function date(value: string) {
  return formatLocaleDate(value + "T12:00:00.000Z", { day: "numeric", month: "short", year: "numeric" });
}

export function PekiAdaptivePreview({ activities, analysis, plan }: Props) {
  const { locale: appLocale } = useLanguage();
  const locale = appLocale === "de-CH" ? "de" : "en";
  const paces = useMemo(
    () => recommendPekiPaces(plan?.profile, activities, plan, analysis.generatedAt),
    [activities, analysis.generatedAt, plan, profile],
  );
  const preview = useMemo(
    () => previewPekiAdaptations(activities, analysis, paces, plan, analysis.generatedAt),
    [activities, analysis, paces, plan],
  );
  const claimIds = new Set(preview.proposals.flatMap((item) => item.evidenceClaimIds));
  const claims = PEKI_CLAIMS.filter((claim) => claimIds.has(claim.id));
  return <section className="peki-adaptive panel" data-testid="peki-adaptive-preview" aria-labelledby="peki-adaptive-title">
    <div className="peki-builder-head">
      <div>
        <div className="eyebrow">{t("ADAPTIVE COACH")}</div>
        <h3 id="peki-adaptive-title">{t("Adaptive training review")}</h3>
      </div>
      <span className="peki-step-chip">{t("Preview only")}</span>
    </div>
    <p className="peki-adaptive-intro">{t("This deterministic preview reviews future sessions only. It never edits your saved plan.")}</p>
    <p className="peki-adaptive-status" role="status">
      {tSafe(preview.reasonKey)}
    </p>
    {preview.proposals.length > 0 ? <div className="peki-adaptive-list">
      {preview.proposals.map((item) => <article className="peki-adaptive-item" key={item.idempotencyKey} data-testid="peki-adaptive-proposal">
        <div className="peki-adaptive-item-head">
          <div>
            <strong>{tSafe(actionLabels[item.action])}</strong>
            <div>{localizePekiWorkoutText(item.workoutTitle, locale)}</div>
          </div>
          <span className="peki-step-chip">{t(item.confidence === "moderate" ? "Moderate confidence" : "Limited confidence")}</span>
        </div>
        <p>{tSafe(item.reasonKey)}</p>
        <div className="peki-adaptive-comparison">
          <div>
            <small>{t("Current plan")}</small>
            <strong>{date(item.before.date)} · {formatLocaleNumber(item.before.distanceKm, { maximumFractionDigits: 1 })} km</strong>
            <span>{t("Effort")}: {tSafe(localizePekiWorkoutText(item.before.effort, locale))}</span>
          </div>
          <div>
            <small>{t("Suggestion only")}</small>
            <strong>{date(item.after.date)} · {formatLocaleNumber(item.after.distanceKm, { maximumFractionDigits: 1 })} km</strong>
            <span>{t("Effort")}: {tSafe(item.after.effort)}</span>
            {item.after.paceSecondsPerKm ? <strong>{pace(item.after.paceSecondsPerKm.min)}–{pace(item.after.paceSecondsPerKm.max)}</strong> : null}
          </div>
        </div>
        <details>
          <summary>{t("Data, evidence and limits")}</summary>
          <h4>{t("Data used")}</h4>
          <ul>{item.dataBasisKeys.map((key) => <li key={key}>{tSafe(key)}</li>)}</ul>
          <h4>{t("Product heuristics")}</h4>
          <ul>{item.heuristicKeys.map((key) => <li key={key}>{tSafe(key)}</li>)}</ul>
          <h4>{t("Scientific context")}</h4>
          {claims.length ? <ul>{claims.map((claim) => <li key={claim.id}>
            <strong>{tSafe(claim.topic)} · {t("Evidence")} {claim.grade}</strong>
            <p>{tSafe(claim.statement)}</p>
            <small>{tFormat("Limit: {text}", { text: tSafe(claim.boundary) })}</small>
            <div>{claim.sourceIds.map((sourceId) => PEKI_SOURCES.find((source) => source.id === sourceId)).filter((source) => source !== undefined).map((source) =>
              <a key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.title} ({source.year}) ↗</a>)}</div>
          </li>)}</ul> : <p>{t("The recommendation reuses the separate PEKI pace model and its cited method.")}</p>}
        </details>
      </article>)}
    </div> : null}
    <p className="peki-adaptive-footnote">{t("Automatic application is disabled. Future application must recheck the current plan and use a server-side transaction.")}</p>
  </section>;
}
