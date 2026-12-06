import { PEKI_CLAIMS, PEKI_SOURCES, PEKI_KNOWLEDGE_VERSION, type KnowledgeTopic, type EvidenceClass } from "./pekiKnowledge";
import { t, tFormat, tSafe, type TranslationKey } from "./i18n";

type Props = { topics?: KnowledgeTopic[] };
const defaultTopics: KnowledgeTopic[] = ["periodization", "zones", "progression", "recovery_overtraining", "pace_prescription"];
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

export function PekiKnowledgePanel({ topics = defaultTopics }: Props) {
  const claims = PEKI_CLAIMS.filter((claim) => topics.includes(claim.topic)).slice(0, 3);
  return <details className="panel peki-knowledge" data-testid="peki-evidence-panel">
    <summary>
      <span className="eyebrow">{t("SCIENTIFIC FOUNDATIONS")}</span>
      <strong>{t("Scientific foundations of PEKI")}</strong>
    </summary>
    <div className="peki-knowledge-content">
      <p>{t("This register summarizes sourced evidence on training, load, and recovery. It does not yet directly change the training plan.")}</p>
      <p>{t("Only currently available and explicitly labelled data are considered. Missing, estimated, or stale values are never treated as measurements; Garmin and health data may be unavailable.")}</p>
      <ul>{claims.map((claim) => {
        const sources = PEKI_SOURCES.filter((source) => claim.sourceIds.includes(source.id));
        return <li key={claim.id}>
          <strong>{t(topicLabel[claim.topic])}</strong>
          <small>{tFormat("Evidence grade {grade} · {kind}", { grade: claim.grade, kind: t(evidenceLabel[claim.evidenceClass]) })}</small>
          <span>{tSafe(claim.statement)}</span>
          <small>{tFormat("Boundary: {boundary}", { boundary: tSafe(claim.boundary) })}</small>
          <div className="peki-knowledge-sources">{sources.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.authors} ({source.year}) ↗</a>)}</div>
        </li>;
      })}</ul>
      <small>{tFormat("Version {version} · {sourceCount} sources · {claimCount} statements", { version: PEKI_KNOWLEDGE_VERSION, sourceCount: PEKI_SOURCES.length, claimCount: PEKI_CLAIMS.length })} · {t("Individual training-pace prescriptions and race predictions are not implemented.")}</small>
    </div>
  </details>;
}
