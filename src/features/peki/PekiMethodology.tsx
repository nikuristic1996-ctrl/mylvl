import { PEKI_CLAIMS, PEKI_SOURCES, PEKI_KNOWLEDGE_VERSION, type KnowledgeTopic, type EvidenceClass } from "../../../shared/domain/peki/pekiKnowledge.ts";
import { PEKI_ENGINE_VERSION } from "../../../shared/domain/peki/pekiEngine.ts";
import type { PekiTrainingAnalysis } from "../../../shared/domain/peki/pekiAnalysis.ts";
import type { PekiPaceRecommendations } from "../../../shared/domain/peki/pekiPace.ts";
import { Link } from "react-router-dom";
import { t, tFormat, tSafe, type TranslationKey } from "../../i18n/i18n";
import { paceWarningLabels } from "./PekiTrainingPaces";

type Props = { analysis: PekiTrainingAnalysis; paces: PekiPaceRecommendations };
const topicLabel: Record<KnowledgeTopic, TranslationKey> = {
  periodization: "Periodization",
  zones: "Training zones",
  vo2max: "VO₂max",
  polarized_pyramidal: "Polarized and pyramidal training",
  "80_20": "80/20 principle",
  progression: "Load progression",
  long_run: "Long run",
  intervals_tempo: "Intervals and tempo",
  race_preparation: "Race preparation",
  recovery_overtraining: "Recovery and overtraining",
  injury_prevention: "Injury prevention",
  taper: "Tapering",
  nutrition_hydration: "Nutrition and hydration",
  adaptive_planning: "Adaptive planning",
  football: "Football and running",
  pace_prescription: "Training pace",
  lactate: "Lactate threshold",
};
const evidenceLabel: Record<EvidenceClass, TranslationKey> = {
  evidence: "Research evidence",
  consensus: "Expert consensus",
  practice: "Practical guidance",
  product_heuristic: "Product heuristic",
};
const forecastSources = [
  { href: "https://pubmed.ncbi.nlm.nih.gov/31704026/", key: "Doherty et al. · training determinants of marathon performance (2020)" as const },
  { href: "https://pubmed.ncbi.nlm.nih.gov/7235349/", key: "Riegel · Athletic records and human endurance (1981)" as const },
  { href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509/", key: "Vickers & Vertosick · recreational race times (2016)" as const },
  { href: "https://pubmed.ncbi.nlm.nih.gov/31575820/", key: "Keogh et al. · marathon equations systematic review (2019)" as const },
];

/**
 * Running Only (E-K1): the football claim and the sources used only by it stay in the register (stored proposals of
 * rule version ≤ 6.10.9.2 cite it), but the methodology no longer presents them as an active part of Coach Peki.
 */
const ACTIVE_CLAIMS = PEKI_CLAIMS.filter((claim) => claim.topic !== "football");
const activeSourceIds = new Set(ACTIVE_CLAIMS.flatMap((claim) => claim.sourceIds));
const retiredSourceIds = new Set(PEKI_CLAIMS.filter((claim) => claim.topic === "football").flatMap((claim) => claim.sourceIds)
  .filter((id) => !activeSourceIds.has(id)));
const ACTIVE_SOURCES = PEKI_SOURCES.filter((source) => !retiredSourceIds.has(source.id));

/**
 * Reference area for PEKI's scientific basis, models and limits. Everything that used to be spread across the
 * daily training panels lives here unchanged in substance, so the training view can stay short.
 */
export function PekiMethodology({ analysis, paces }: Props) {
  const quality = (value: string) => t(value === "trusted" ? "Trusted" : value === "context_only" ? "Context only" : "Unavailable");
  return <section className="panel peki-box peki-methodology" id="peki-methodology" data-testid="peki-evidence-panel" aria-labelledby="peki-methodology-title">
    <div className="eyebrow">{t("SCIENTIFIC FOUNDATIONS")}</div>
    <h2 id="peki-methodology-title">{t("Scientific foundations & methodology")}</h2>
    <p>{t("This register summarizes sourced evidence on training, load, and recovery. It does not yet directly change the training plan.")}</p>
    <p>{t("Only currently available and explicitly labelled data are considered. Missing, estimated, or stale values are never treated as measurements; Garmin and health data may be unavailable.")}</p>
    <p><Link to="/faq?cat=training" data-testid="peki-knowledge-link">{t("Explained step by step in the knowledge library")}</Link></p>

    <details open>
      <summary>{t("Plan calculation")}</summary>
      <p>{tFormat("PEKI is a deterministic, versioned training engine (version {version}), not generative AI.", { version: PEKI_ENGINE_VERSION })}</p>
      <p>{t("Planned running distances are shown rounded to the nearest 0.5 km (12.24 → 12 km, 12.25 → 12.5 km). Weekly totals add up the distances as shown.")}</p>
      <p>{t("The plan stores and calculates exact distances: progression, adaptive changes, load and safety checks never use the rounded display values. Race distances, recorded activities, imports, time-based sessions, analysis values and the calculated peak volume are shown unrounded.")}</p>
    </details>

    <details>
      <summary>{t("Training paces")}</summary>
      <p>{t("Sample-based model; use as a guide, not a guarantee.")} {t(paces.status === "estimated" ? "Estimated pace guidance" : "Effort-based guidance")}.</p>
      <p>{t(paces.method.name === "Daniels/Gilbert VDOT pace model (estimated)" ? "VDOT training-pace evaluation (2018)" : "Sample-based model; use as a guide, not a guarantee.")} · {tFormat("Evidence grade {grade}", { grade: paces.method.evidenceGrade })}</p>
      <a href={paces.method.sourceUrl} target="_blank" rel="noreferrer">{paces.method.sourceTitle} ↗</a>
      {paces.warnings.length > 0 && <ul>{paces.warnings.map((warning) => <li key={warning}>{tSafe(paceWarningLabels[warning] ?? "Sample-based model; use as a guide, not a guarantee.")}</li>)}</ul>}
      <p>{t("No individual lactate threshold or heart-rate zone is inferred. Missing sleep, HRV, resting heart rate or wearable VO₂max is not treated as a negative finding.")}</p>
      <p>{t("Three tiers: with little data PEKI guides by effort (RPE, talk test). With enough confirmed runs it shows observed pace ranges (middle half of your own easy and long runs over six weeks) as an orientation, not a target. Calculated target paces need a recent race or test result.")}</p>
      <p>{t("Observed ranges describe past runs only. Zone boundaries depend on the measurement method, so no tempo, threshold or interval pace is derived from them.")}</p>
    </details>

    <details>
      <summary>{t("Race forecast")}</summary>
      <p>{t("The numeric range is the spread between supported model outputs, not a statistical confidence interval.")}</p>
      <p>{t("Riegel and Daniels-Gilbert VDOT can estimate 5K, 10K and half-marathon equivalents. A shorter result can inform a marathon model only with recent recorded preparation; a direct marathon result remains a self-reported benchmark.")}</p>
      <p>{t("Only dated self-reported race bests or explicit time trials anchor a forecast. Ordinary runs, heart rate, body measurements, VO₂max, sleep and HRV do not create a performance anchor.")}</p>
      <p>{t("Training history and feedback affect readiness and uncertainty only; PEKI does not turn a faster easy run into a maximal result.")}</p>
      <p>{t("Forecast history is saved for your race distance only.")}</p>
      <p>{t("Marathon: the 25 km long-run requirement is a PEKI rule, not a published threshold. Studies link marathon times to training volume and long runs, and the Riegel formula tended to underestimate marathon times of recreational runners. PEKI therefore separates a provisional extrapolation (10 km or half-marathon result plus weekly volume) from the regular forecast, which needs recorded marathon preparation.")}</p>
      <div className="peki-forecast-sources">{forecastSources.map((source) => <a key={source.href} href={source.href} target="_blank" rel="noreferrer">{t(source.key)}</a>)}</div>
    </details>

    <details>
      <summary>{t("Training analysis")}</summary>
      <p>{tFormat("Weekly load data quality: {quality}", { quality: quality(analysis.dataQuality.weeklyLoad) })}</p>
      <p>{t("Computed summaries use only valid, non-duplicate run records with confirmed provenance for trend calculations. Context-only and unusable entries are not used as reliable measurements.")}</p>
      <p>{t("Weekly distance totals are calculated sums. Pace trends are calculated from saved duration and distance; heart-rate summaries use only complete Garmin measurements.")}</p>
      <ul>
        <li>{tFormat("Weekly volume trend data quality: {quality}", { quality: quality(analysis.weeklyVolumeTrend.quality) })}</li>
        <li>{tFormat("Comparable pace trend data quality: {quality}", { quality: quality(analysis.calculatedPaceTrend.quality) })}</li>
        <li>{tFormat("Long-run trend data quality: {quality}", { quality: quality(analysis.longRunTrend.quality) })}</li>
      </ul>
      <ul>{analysis.limitations.map((limitation, index) => <li key={index}>{tSafe(limitation)}</li>)}</ul>
    </details>

    <details>
      <summary>{t("Adaptive coach")}</summary>
      <p>{t("PEKI reviews future sessions and applies eligible changes only when both automation switches are on.")}</p>
      <p>{t("Only future planned sessions are eligible. Completed and missed sessions are preserved.")}</p>
      <p>{t("The server switch is controlled by the operator; your personal switch only takes effect once the server switch is on.")}</p>
    </details>

    <details>
      <summary>{tFormat("Evidence register · {claimCount} statements", { claimCount: ACTIVE_CLAIMS.length })}</summary>
      <ul className="peki-methodology-claims">{ACTIVE_CLAIMS.map((claim) => {
        const sources = PEKI_SOURCES.filter((source) => claim.sourceIds.includes(source.id));
        return <li key={claim.id}>
          <strong>{t(topicLabel[claim.topic])}</strong>
          <small>{tFormat("Evidence grade {grade} · {kind}", { grade: claim.grade, kind: t(evidenceLabel[claim.evidenceClass]) })}</small>
          <span>{tSafe(claim.statement)}</span>
          <small>{tFormat("Boundary: {boundary}", { boundary: tSafe(claim.boundary) })}</small>
          <div className="peki-knowledge-sources">{sources.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.authors} ({source.year}) ↗</a>)}</div>
        </li>;
      })}</ul>
    </details>

    <details>
      <summary>{tFormat("All sources · {sourceCount}", { sourceCount: ACTIVE_SOURCES.length })}</summary>
      <ol className="peki-methodology-sources">{ACTIVE_SOURCES.map((source) => <li key={source.id}>
        <a href={source.url} target="_blank" rel="noreferrer">{source.authors} ({source.year}). {source.title}. {source.journal}</a>
        <small>{tSafe(source.population)} · {tSafe(source.limits)}</small>
      </li>)}</ol>
    </details>

    <small>{tFormat("Version {version} · {sourceCount} sources · {claimCount} statements", { version: PEKI_KNOWLEDGE_VERSION, sourceCount: ACTIVE_SOURCES.length, claimCount: ACTIVE_CLAIMS.length })}</small>
    <p><strong>{t("Descriptive analysis does not diagnose fatigue or injury or estimate VO₂max. The race forecast uses dated results and is not a guarantee.")}</strong></p>
  </section>;
}
